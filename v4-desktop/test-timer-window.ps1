param([string]$OutputDirectory = (Join-Path $PSScriptRoot ('qa-output\timer-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))))
$ErrorActionPreference = 'Stop'
if (Test-Path -LiteralPath $OutputDirectory) { throw 'Use a new test directory.' }
if (!(Get-Command dotnet -ErrorAction SilentlyContinue)) { throw 'Missing .NET 10 SDK (see docs/DEVELOPMENT.md).' }
New-Item -ItemType Directory -Path $OutputDirectory | Out-Null
$bin = Join-Path $OutputDirectory 'bin'
& dotnet publish (Join-Path $PSScriptRoot 'projects\TimerWindowTests\TPlan.TimerWindowTests.csproj') -c Release -o $bin --nologo
if ($LASTEXITCODE -ne 0) { throw 'Timer tests did not compile.' }
& (Join-Path $bin 'TimerWindowTests.exe') | Tee-Object -FilePath (Join-Path $OutputDirectory 'result.txt')
if ($LASTEXITCODE -ne 0) { throw 'Timer tests failed.' }
