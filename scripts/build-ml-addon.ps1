# Builds release\MoleculeStudio-KI-Reaktionsmodelle-Setup-<version>.exe from runtime\ (FlowER + ONNX models).
# Uses the NSIS that electron-builder keeps in its cache. Run from the project folder:
#   powershell -ExecutionPolicy Bypass -File scripts\build-ml-addon.ps1
$ErrorActionPreference = 'Stop'
$project = Split-Path $PSScriptRoot -Parent
$version = (Get-Content (Join-Path $project 'package.json') -Raw | ConvertFrom-Json).version
$stage = Join-Path $project 'build\.ml-stage'
$release = Join-Path $project 'release'
$out = Join-Path $release "MoleculeStudio-KI-Reaktionsmodelle-Setup-$version-x64.exe"

$makensis = Get-ChildItem "$env:LOCALAPPDATA\electron-builder\Cache" -Recurse -Filter makensis.exe -ErrorAction SilentlyContinue |
  Where-Object { $_.DirectoryName -notmatch '\\Bin$' } | Select-Object -First 1
if (-not $makensis) { throw 'NSIS (makensis.exe) fehlt. Zuerst einmal das Haupt-Setup mit electron-builder bauen.' }

if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force (Join-Path $stage 'runtime'), $release | Out-Null

# The same exclusions as the former extraResources filter in package.json.
foreach ($dir in 'prediction', 'prediction-model', 'reaction-models', 'reaction-deps') {
  $from = Join-Path $project "runtime\$dir"
  if (-not (Test-Path $from)) { throw "Laufzeitordner fehlt: $from" }
  $to = Join-Path $stage "runtime\$dir"
  $skipDirs = @('__pycache__', 'tests') + $(if ($dir -eq 'prediction') { @('bin') } else { @() })
  robocopy $from $to /E /NFL /NDL /NJH /NJS /NP /XD @skipDirs /XF 'model.*.pt' '*.lib' '*.pdb' | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Kopieren fehlgeschlagen: $dir" }
}
# torch/share/cmake and torch/include are not needed at run time.
Remove-Item (Join-Path $stage 'runtime\prediction\torch\include'), (Join-Path $stage 'runtime\prediction\torch\share\cmake') -Recurse -Force -ErrorAction SilentlyContinue

$licenses = @(
  'Lizenzen der KI-Reaktionsmodelle in Molecule Studio', '',
  (Get-Content (Join-Path $project 'licenses\REACTION-MODELS-4.3.md') -Raw), '',
  '--- FlowER (MIT) ---', (Get-Content (Join-Path $project 'licenses\FlowER-MIT.txt') -Raw)
) -join "`r`n"
Set-Content -Path (Join-Path $stage 'LIZENZEN.txt') -Value $licenses -Encoding Unicode
Copy-Item (Join-Path $project 'build\icon.ico') (Join-Path $stage 'icon.ico')

# File list with checksums, so that the program can update the add-on piece by piece (desktop/components.cjs).
& (Join-Path $PSScriptRoot "node.cmd") (Join-Path $PSScriptRoot "ml-inventory.cjs") $stage
if ($LASTEXITCODE -ne 0) { throw "Dateiverzeichnis der KI-Modelle fehlgeschlagen" }

$sizeKB = [int]((Get-ChildItem (Join-Path $stage 'runtime') -Recurse -File | Measure-Object Length -Sum).Sum / 1KB)
& $makensis.FullName -V2 "-DSTAGE=$stage" "-DOUT=$out" "-DVERSION=$version" "-DSIZE_KB=$sizeKB" (Join-Path $project 'build\ml-addon\ki-reaktionsmodelle.nsi')
if ($LASTEXITCODE -ne 0) { throw "makensis meldet Fehler $LASTEXITCODE" }
# The staging folder stays: scripts/release-manifest.cjs packs the update components from it.
Write-Output ("Zusatz-Setup: {0} ({1} MB)" -f $out, [int]((Get-Item $out).Length / 1MB))
