$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
if ((Get-FileHash dist/English.qsmodel).Hash -ne '2940F5DBF6C778CE73ADBC5038C1E54BCEF527224492EE5979ABE6B8E1EC4E1B') {
    throw 'Wrong release model'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$release = 'Quillstep-Windows-x64.zip'
$path = Join-Path $PWD "build/$release"
$files = @(
    'dist/Quillstep.exe','dist/QuillstepCore.dll','dist/Quillstep.Cli.exe',
    'dist/Microsoft.Web.WebView2.Core.dll','dist/Microsoft.Web.WebView2.WinForms.dll',
    'dist/WebView2Loader.dll','dist/English.qsmodel','LICENSE','README.md','NOTICE.md',
    'dist/licenses/WebView2.txt','dist/licenses/WebView2-Notices.txt',
    'licenses/CMUdict.txt','licenses/Qwen-Apache-2.0.txt','docs/editor.png','docs/vocabulary.png','docs/ENGINE.md'
)
$stream = [IO.File]::Create($path)
try {
    $zip = [IO.Compression.ZipArchive]::new($stream,[IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($name in $files) {
            $entry = 'Quillstep/' + ($name -replace '^dist/','')
            $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Resolve-Path $name).Path,$entry,
                [IO.Compression.CompressionLevel]::Fastest)
        }
    } finally { $zip.Dispose() }
} finally { $stream.Dispose() }
$hash = (Get-FileHash $path).Hash.ToLowerInvariant()
"$hash  $release" | Set-Content -LiteralPath "$path.sha256" -Encoding ascii
Get-Item -LiteralPath $path | Select-Object Name,Length
Get-Content "$path.sha256"
