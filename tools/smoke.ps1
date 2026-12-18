$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
if (!(Test-Path dist/English.qsmodel)) {throw 'Place English.qsmodel in dist first'}
.\build.ps1 -OnlyUI -Smoke
$proc=Start-Process -FilePath "$PWD\dist\Smoke.exe" -WorkingDirectory "$PWD\build" -WindowStyle Hidden -PassThru
if (!$proc.WaitForExit(45000)) {throw "Smoke timed out, process $($proc.Id)"}
Get-Content build/smoke.log
if ($proc.ExitCode -or (Get-Content -Raw build/smoke.log) -ne 'PASS') {throw 'Desktop test failed'}
