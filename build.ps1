param([switch]$OnlyUI, [switch]$Smoke)
$ErrorActionPreference="Stop"
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force -Path dist,build,dist/licenses | Out-Null
if (!$OnlyUI) { & .\tools\native.ps1 }
$version='1.0.3595.46'
$sdk="microsoft.web.webview2.$version"
$package="$HOME\.nuget\packages\microsoft.web.webview2\$version\$sdk.nupkg"
if (!(Test-Path -LiteralPath $package)) {
    $package="build\$sdk.zip"
    if (!(Test-Path -LiteralPath $package)) {
        Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/$sdk.nupkg" -OutFile $package
    }
}
if ((Get-FileHash $package).Hash -ne 'F448C20859199ECD846A7D693710D143A8CD019AD1DCDC4CD6332D842D871054') {
    throw 'WebView2 package checksum failed'
}
$deps="build\$sdk"
if (!(Test-Path "$deps\LICENSE.txt")) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory((Resolve-Path $package).Path,"$PSScriptRoot\$deps")
}
Copy-Item "$deps\lib\net462\*.dll" -Destination dist -Exclude '*Wpf*'
Copy-Item "$deps\runtimes\win-x64\native\WebView2Loader.dll" -Destination dist
Copy-Item "$deps\LICENSE.txt" -Destination dist/licenses/WebView2.txt
Copy-Item "$deps\NOTICE.txt" -Destination dist/licenses/WebView2-Notices.txt
Copy-Item licenses/*.txt -Destination dist/licenses
Copy-Item LICENSE -Destination dist/LICENSE.txt
if (Test-Path NOTICE.md) {Copy-Item NOTICE.md -Destination dist}
if (Test-Path README.md) {Copy-Item README.md -Destination dist}
$framework="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$argsForBuild=@('/nologo','/platform:x64','/optimize+','/target:winexe','/win32icon:assets\Quillstep.ico',
 '/win32manifest:app\Quillstep.manifest','/r:System.Security.dll','/r:System.Web.Extensions.dll',
 '/r:dist\Microsoft.Web.WebView2.Core.dll','/r:dist\Microsoft.Web.WebView2.WinForms.dll',
 '/resource:assets\mark.svg,mark.svg')
foreach($name in @('index.html','editor.js','style.css','logic.js','landscape.js')){
    $argsForBuild+="/resource:app\$name,$name"
}
if($Smoke) {
    $argsForBuild+=@('/define:SMOKE','/out:dist\Smoke.exe','tests\Smoke.cs')
} else {
    $argsForBuild+='/out:dist\Quillstep.exe'
}
& "$framework\csc.exe" @argsForBuild app\Program.cs
if ($LASTEXITCODE) { throw 'Desktop build failed' }
if (!(Test-Path 'dist/English.qsmodel')) {Write-Warning 'Copy English.qsmodel from the release into dist to enable suggestions.'}
