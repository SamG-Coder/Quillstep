"""Convert the verified 32B-supervised SpikingRenderer child to the Quillstep runtime layout."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import struct

import numpy as np
from safetensors.torch import load_file
import torch

EXPECTED = (
    "a6571fbb859eba43c15f710304d3cc45102079e9905f139e2e9ade55ffb6b88c",
    "767edd3f5c790911ea92a21c78961351a77c325d280911439d9540cdbec3e580",
    "c0382117ea329cdf097041132f6d735924b697924d6f6fc3945713e96ce87539",
)


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def tokenizer(out, path, cmu):
    spec = json.loads(path.read_text(encoding="utf-8"))["model"]
    vocab = spec["vocab"]
    if sha(cmu) != "81917843c7f44ce2b094ac63873c2c7a4cf802040792c455ba3ca406891c3d22":
        raise ValueError("Unexpected CMUdict revision")
    english = {line.split()[0] for line in cmu.read_text(encoding="utf8").splitlines() if line.strip()}
    words = []
    for token, i in sorted(vocab.items(), key=lambda pair: pair[1]):
        if (re.fullmatch("Ġ[a-z]{1,45}", token) and token[1:] in english
                and (len(token) > 2 or token[1:] in ("i", "a"))):
            words.append((i, token[1:].encode("ascii")))
    out.write(struct.pack("<I", len(words)))
    for i, word in words:
        out.write(struct.pack("<IB", i, len(word))+word)
    alphabet = "Ġ'abcdefghijklmnopqrstuvwxyz"
    out.write(struct.pack("<28I", *(vocab[ch] for ch in alphabet)))
    pairs = []
    for merge in spec["merges"]:
        a, b = merge.split(" ")
        if all(ch in alphabet for ch in a+b):
            pairs.append((vocab[a], vocab[b], vocab[a+b]))
    out.write(struct.pack("<I", len(pairs)))
    np.asarray(pairs, dtype="<u4").tofile(out)


def tensor(out, t):
    if t.ndim == 1:
        t.float().numpy().astype("<f4").tofile(out)
        return
    # One FP32 scale per output row. Keep the matrix in int8 while running.
    scales = t.float().abs().amax(1).clamp_min(1e-16)/127
    scales.numpy().astype("<f4").tofile(out)
    for x, s in zip(t.split(4096), scales.split(4096), strict=True):
        (x.float()/s[:, None]).round().clamp_(-127, 127).to(torch.int8).numpy().tofile(out)


def convert(args):
    for file, expected in zip((args.child, args.readout, args.tokenizer), EXPECTED, strict=True):
        if sha(file) != expected:
            raise ValueError(f"Unexpected input {file.name}")
    base = load_file(args.child)
    readout = load_file(args.readout)
    args.output.parent.mkdir(exist_ok=True, parents=True)
    tmp = args.output.with_suffix(".tmp")
    with tmp.open("wb") as out:
        out.write(b"QSTP0100")
        tokenizer(out, args.tokenizer, args.cmu)
        tensor(out, base["model.embed_tokens.weight"])
        for i in range(24):
            for key in ("input_layernorm.weight", "self_attn.q_proj.weight", "self_attn.q_proj.bias",
                        "self_attn.k_proj.weight", "self_attn.k_proj.bias", "self_attn.v_proj.weight",
                        "self_attn.v_proj.bias", "self_attn.o_proj.weight", "post_attention_layernorm.weight",
                        "mlp.gate_proj.weight", "mlp.up_proj.weight", "mlp.down_proj.weight"):
                tensor(out, base[f"model.layers.{i}.{key}"])
        tensor(out, base["model.norm.weight"])
        for name in ("cell", "links", "mean", "std", "scale", "weights", "strength"):
            dtype = "<i4" if name in ("cell", "links") else "<f4"
            readout[name].numpy().astype(dtype).tofile(out)
    tmp.replace(args.output)
    print(args.output, args.output.stat().st_size, sha(args.output))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("child", "readout", "tokenizer", "output"):
        p.add_argument(name, type=Path)
    p.add_argument("--cmu", type=Path, default=Path("build/cmudict.dict"))
    torch.set_num_threads(6)
    convert(p.parse_args())
