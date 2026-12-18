# Local prediction engine

Quillstep's UI and its C++ engine communicate in process. The command-line client and shared library can be used separately in another application. Neither interface reads the editor's drafts, personal vocabulary or learning state.

## Command-line client

Keep `Quillstep.Cli.exe`, `QuillstepCore.dll` and `English.qsmodel` together. Start the CLI once, send a prefix per line on standard input, and read one JSON array per line on standard output. Close stdin to exit. Prompts contain the context before the word you want to predict. The CLI predicts **next words**. The editor additionally filters by a partially typed word. Empty input returns an empty list and resets the cache.

```python
import json
import subprocess

with subprocess.Popen(["Quillstep.Cli.exe"], stdin=subprocess.PIPE,
                      stdout=subprocess.PIPE, text=True) as engine:
    print("meet you at the train", file=engine.stdin, flush=True)
    print(json.loads(engine.stdout.readline()))
    engine.stdin.close()
```

## Library

See [engine.h](https://github.com/SamG-Coder/Quillstep/blob/main/native/engine.h). Use a trusted, checksum-verified model. The desktop host checks SHA-256 before opening the file. Integrators must check the model and AVX2 support before calling the DLL.

- `qs_open` accepts an absolute UTF-16 model path. A null result indicates loading failed.
- `qs_predict` accepts an engine and a NUL-terminated string. It returns up to 512 space-delimited lowercase English candidates in rank order. Check for a null result before reading. Send an empty string to reset the context.
- `qs_words` returns the model's space-delimited English vocabulary in token ID order.
- `qs_close` releases worker threads and model buffers. Serialize calls per handle and copy returned strings before reusing or closing it. Each engine owns a copy of the weights.

The engine normalizes ASCII letters and apostrophes and uses the English subset of Qwen BPE. It retains at most 64 tokens from the last 1,024 bytes. After overflow it drops old tokens in blocks of 32. Per-layer keys and values and the spike state are reused only for an identical leading token sequence. The model's 24 layers use int8 matrices, dynamically quantized activations and FP32 attention, normalization and readout operations. The spiking head adjusts scores among the top 16 tokens before ranking vocabulary words. The full vocabulary logits contribute to its confidence feature.

## Personalization

The editor computes a separate, bounded signal for each previous word and completion. Each update retains 85% of the pair's accumulated value, adds 1.2 for acceptance, 0.62 for a typed pair or −0.30 for passing over a competing suggestion. At magnitude one the pair fires, changes its priority by one and resets its charge. Priority is clamped between zero and eight. There is no model fine-tuning, background training or feedback upload. This personal weighting is experimental. Its effect on writing speed has not been established.

## Rebuild the model

The model is already bundled in the release. To convert again, use the verified outputs from the [SpikingRenderer 32B dynamic run](https://github.com/SamG-Coder/SpikingRenderer/blob/809d85d3542de08c92de7e14494d4daf14556eb1/DYNAMIC.md). The converter requires Python 3.11+, NumPy, PyTorch and safetensors. The model consumes no Python dependencies at runtime.

```powershell
New-Item -ItemType Directory -Force build,dist
$ref = '74790861f652b15e4ac49015a90074ad62a27690'
Invoke-WebRequest "https://raw.githubusercontent.com/cmusphinx/cmudict/$ref/cmudict.dict" -OutFile build/cmudict.dict
$cache = Join-Path $env:LOCALAPPDATA 'SpikingRenderer/donors'
python tools/convert.py "$cache/debug/spike_32.safetensors" "$cache/dynamic/32/reject.safetensors" ../SpikingRenderer/models/tokenizer.json dist/English.qsmodel
```

The converter pins all four input hashes. The v1.0 model is 496,820,216 bytes and its SHA-256 is `2940f5dbf6c778ce73adbc5038c1e54bcef527224492ee5979abe6b8e1ec4e1b`. The format starts with `QSTP0100`, followed by a vocabulary and merge table, tied embeddings, transformer blocks, final normalization and the learned readout. After building and running the tests, use `.\tools\package.ps1` to produce a portable archive and checksum.
