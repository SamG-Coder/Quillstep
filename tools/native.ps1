$ErrorActionPreference="Stop"
$root = Split-Path $PSScriptRoot
if (!(Get-Command cl.exe -ErrorAction SilentlyContinue)) {
    $finder = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
    $vs = & $finder -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if (!$vs) { throw "Install Visual Studio C++ x64 build tools" }
    & "$vs\Common7\Tools\Launch-VsDevShell.ps1" -Arch amd64 -HostArch amd64 -SkipAutomaticLocation
}
Set-Location $root
New-Item -ItemType Directory -Force -Path dist,build | Out-Null
cl.exe /utf-8 /nologo /std:c++17 /EHsc /O2 /MT /W3 /arch:AVX2 /fp:fast /LD native\engine.cpp /Fobuild\engine.obj /Fedist\QuillstepCore.dll /link /IMPLIB:build\QuillstepCore.lib
if ($LASTEXITCODE) { throw 'Engine build failed' }
cl.exe /utf-8 /nologo /std:c++17 /EHsc /O2 /MT /W3 native\cli.cpp build\QuillstepCore.lib /Fobuild\cli.obj /Fedist\Quillstep.Cli.exe
if ($LASTEXITCODE) { throw 'CLI build failed' }
