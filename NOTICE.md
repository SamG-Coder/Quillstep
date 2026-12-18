# Distribution notices

**Quillstep** copyright 2026 SamG-Coder. Source code and original interface artwork are distributed under the [MIT license](LICENSE). The application is an independent project. Third-party components retain their own terms.

## English.qsmodel

Modified derivative of [Qwen2.5-0.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct/tree/7ae557604adf67be50417f59c2c2f167def9a775) and its tokenizer. Copyright 2024 Alibaba Cloud. The Qwen material is licensed under [Apache License 2.0](licenses/Qwen-Apache-2.0.txt).

SamG-Coder modified the child through spiking compression and distillation using outputs of [Qwen2.5-32B-Instruct](https://huggingface.co/Qwen/Qwen2.5-32B-Instruct/tree/5ede1c97bbab6ce5cda5812749b4c0bdf79b18dd), then added a learned spatial readout. Quillstep converts those weights to row-scaled signed 8-bit matrices, retains the spike parameters and extracts a subset of English tokenization rules. The included model is a modified checkpoint. The 32B donor itself is absent.

The [SpikingRenderer experiment](https://github.com/SamG-Coder/SpikingRenderer/tree/809d85d3542de08c92de7e14494d4daf14556eb1) used [WikiText-2](https://huggingface.co/datasets/Salesforce/wikitext) based on Wikipedia articles by Wikipedia contributors. The application does not bundle that corpus, customer records or the automotive pilot data.

The English word filter uses headwords from [CMUdict](https://github.com/cmusphinx/cmudict/tree/74790861f652b15e4ac49015a90074ad62a27690), copyright 1993–2015 Carnegie Mellon University. The [CMUdict terms](licenses/CMUdict.txt) accompany the model.

## WebView2

The Windows package includes the Core and WinForms managed wrappers and x64 loader from Microsoft.Web.WebView2 version 1.0.3595.46. Copyright Microsoft Corporation. See `licenses/WebView2.txt` and `licenses/WebView2-Notices.txt` in the binary distribution. The WebView2 Runtime is a separate system prerequisite.
