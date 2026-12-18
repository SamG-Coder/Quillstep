# Quillstep

**An offline writing assistant for Windows.** Start typing in a draft to get three next-word suggestions, or type the first letters of a word to complete it. Add names and terminology to your vocabulary. Turn on optional learning to favour the word pairs you use.

[Download Quillstep for Windows x64](https://github.com/SamG-Coder/Quillstep/releases/latest/download/Quillstep-Windows-x64.zip) · [Releases and checksums](https://github.com/SamG-Coder/Quillstep/releases) · [Native integration](docs/ENGINE.md) · [MIT license](LICENSE)

![Quillstep suggesting station, stop and stand while writing a weekend invitation](docs/editor.png)

## Run it

1. Download **Quillstep-Windows-x64.zip** from Releases. The archive includes the English model. The source archives omit the model.
2. Extract the entire folder to a location you can read. Leave the DLLs and `English.qsmodel` alongside the executable.
3. Open **Quillstep.exe**. Wait for the green **Predictions on** indicator. Press **Tab** to complete the sample sentence or **Ctrl + N** to start a new draft.

The app runs on a 64-bit Windows 10 or 11 PC with AVX2, .NET Framework 4.8 and the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Allow about 500 MB for the extracted app and at least 1 GB of free memory. The release is unsigned. The model runs on the CPU. No Python, GPU, server, account or model download is required once extracted.

## Use it

| Action | Shortcut |
|---|---|
| Accept the first suggestion | Tab |
| Pick one of the three words | Alt + 1, 2 or 3 |
| Dismiss until you type again | Esc |
| New draft | Ctrl + N |
| Find a draft by title or text | Ctrl + K |
| Show or hide the sidebar | Ctrl + B |
| Import a UTF-8 text file | Ctrl + O |
| Save the workspace now | Ctrl + S |
| Export the current body as plain text | Ctrl + Shift + S |
| Settings | Ctrl + , |

Use **Copy** to take both the title and text to another app. The draft menu lets you duplicate or delete a draft and show or hide the cover. The two starter drafts are editable. Text files up to 500 KB and drafts up to 500,000 characters are supported.

**Vocabulary** stores words you add explicitly. Type the first few letters to surface terms such as product names. **Settings → Learn from typing** is off by default. With learning on, accepting a suggestion or typing a pair repeatedly increases its priority in the same context. Ignoring a suggestion can reduce its influence. The personal layer retains up to 1,500 pairs. Review and forget them under **Vocabulary → Learned pairs**. Turning off learning pauses both use and collection of pairs. Manually added words remain available.

![Reviewing learned pairs in dark mode](docs/vocabulary.png)

## Where your writing goes

The app predicts inside its own editor. It has no system-wide keyboard hook, account, telemetry client or prediction service. It never trains the shared weights on your writing. The app sends only completed English context to the native library in the same process.

Drafts and preferences autosave to `%LOCALAPPDATA%\Quillstep\workspace.dat`, protected with Windows DPAPI for the current user. A temporary encrypted file is used during replacement. WebView2 maintains its own runtime profile in the same directory. Copy, export and any clipboard history you enable can create plaintext copies. Export important drafts before moving accounts or removing the application. Close the app before deleting its data folder to reset everything.

Quillstep supports English word prediction. Its vocabulary and context are limited. Suggestions can be wrong. Review them before accepting. The app does not change text automatically.

## Developers

Pipe one English prefix per line to the native predictor. Each output line is a JSON array.

```powershell
'meet you at the train', 'the quick brown' | .\Quillstep.Cli.exe
```

```json
["station","or","stop"]
["fox","dog","rabbit"]
```

The [integration guide](docs/ENGINE.md) covers cache behaviour, the C ABI and conversion from the research checkpoint. The standalone CLI uses the shared model only. It has no access to the editor’s private vocabulary or settings.

### Build from source

Use Windows x64, PowerShell 7, Visual Studio C++ x64 build tools with a Windows SDK, and .NET Framework 4.8. The build downloads a pinned WebView2 SDK from NuGet if needed and checks its SHA-256. No elevation is required.

```powershell
.\build.ps1
# Copy English.qsmodel from the extracted Windows release to dist\
.\dist\Quillstep.exe
```

To run the checks, install Node.js 22+ and Python 3.11+. The first test exercises the prediction controls. The second uses the real native executable. The third builds a separate desktop test executable, uses a temporary Windows profile folder and saves previews in `build`.

```powershell
node --test tests/typing.test.js
python tests/engine.py
.\tools\smoke.ps1
```

## Credits

Quillstep grew out of [SpikingRenderer](https://github.com/SamG-Coder/SpikingRenderer). Its compressed Qwen child uses a context-dependent spiking readout. The desktop model was converted again for native CPU execution. Research accuracy numbers do not transfer directly to this product.

Quillstep source is MIT licensed. The model, vocabulary sources and runtime components have separate terms. See [NOTICE.md](NOTICE.md).
