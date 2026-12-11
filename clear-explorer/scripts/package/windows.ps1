# Builds ClearExplorer.exe: one self-contained file, no .NET needed on the target machine.
# MSBuild reads environment variables as properties: set $env:WarningsNotAsErrors="NU1900" first on a machine with an unreachable feed.
param([string]$Runtime = "win-x64", [string]$Out = "$PSScriptRoot/../../artifacts")
$ErrorActionPreference = "Stop"
$project = "$PSScriptRoot/../../src/ClearExplorer.Desktop"
$dir = Join-Path $Out $Runtime
Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue

dotnet publish $project -c Release -r $Runtime --self-contained `
  -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:IncludeAllContentForSelfExtract=true `
  -p:EnableCompressionInSingleFile=true -p:DebugType=none -o $dir
if ($LASTEXITCODE -ne 0) { throw "publish failed" }

Move-Item (Join-Path $dir "ClearExplorer.Desktop.exe") (Join-Path $dir "ClearExplorer.exe") -Force
$version = ([xml](Get-Content "$project/ClearExplorer.Desktop.csproj")).Project.PropertyGroup.Version | Select-Object -First 1
$zip = Join-Path $Out "ClearExplorer-$version-$Runtime.zip"
Compress-Archive -Path (Join-Path $dir "ClearExplorer.exe") -DestinationPath $zip -Force
Write-Host "Built $zip"
