param(
    [string]$OutputDirectory = (Join-Path $PSScriptRoot ('qa-output\native-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff')))
)
$ErrorActionPreference = 'Stop'
$out = [IO.Path]::GetFullPath($OutputDirectory)
if (Test-Path -LiteralPath $out) { throw 'Native tests require a new output directory.' }
if (!(Get-Command dotnet -ErrorAction SilentlyContinue)) { throw 'Missing .NET 10 SDK (see docs/DEVELOPMENT.md).' }
New-Item -ItemType Directory -Path $out | Out-Null
$bin = Join-Path $out 'bin'
& dotnet publish (Join-Path $PSScriptRoot 'projects\NativeTests\TPlan.NativeTests.csproj') -c Release -o $bin --nologo
if ($LASTEXITCODE -ne 0) { throw 'Native test compilation failed.' }
& (Join-Path $bin 'NativeTests.exe') $out
if ($LASTEXITCODE -ne 0) { throw 'Native tests failed.' }
& dotnet run --project (Join-Path $PSScriptRoot 'projects\JsonTests\TPlan.JsonTests.csproj') -c Release
if ($LASTEXITCODE -ne 0) { throw 'JSON tests failed.' }
Write-Output "Native tests passed: $out"
