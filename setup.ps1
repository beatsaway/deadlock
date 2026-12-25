#requires -Version 5.1
<#
  One-time setup for DEADLOCK's local speech recognizer (Phonon).

  This copies the tested recipe from the Alba project: find Python 3.10+,
  create an app-local .venv, install CPU PyTorch and fermion-research.
  Piper voices need no installer: they are in public/voice and run in the
  browser. The optional Poe key goes into .env, not here.
#>
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

function Find-Python {
  $candidates = @()
  $cmd = Get-Command python.exe -ErrorAction SilentlyContinue
  if ($cmd) { $candidates += $cmd.Source }
  $local = $env:LOCALAPPDATA
  if ($local) {
    $candidates += @(
      (Join-Path $local 'Programs\Python\Python312\python.exe'),
      (Join-Path $local 'Programs\Python\Python313\python.exe'),
      (Join-Path $local 'Programs\Python\Python311\python.exe'),
      (Join-Path $local 'Programs\Python\Python310\python.exe')
    )
  }
  foreach ($candidate in $candidates) {
    if (-not (Test-Path -LiteralPath $candidate)) { continue }
    try {
      $version = & $candidate -c "import sys; print(sys.version_info.major, sys.version_info.minor)" 2>$null
      if ($LASTEXITCODE -eq 0 -and $version) {
        $parts = "$version".Trim().Split(' ')
        if ([int]$parts[0] -eq 3 -and [int]$parts[1] -ge 10) { return $candidate }
      }
    } catch {
      # Try the next candidate.
    }
  }
  return $null
}

$python = Find-Python
if (-not $python) {
  Write-Host ''
  Write-Host '  Python 3.10+ was not found. Installing Python 3.12 for your user with winget...'
  Write-Host ''
  $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
  if (-not $winget) {
    throw 'Python is required for the microphone input. Install Python 3.12 from https://www.python.org/downloads/ and run run.bat again.'
  }
  & winget install --id Python.Python.3.12 --exact --scope user --silent --accept-package-agreements --accept-source-agreements --disable-interactivity
  if ($LASTEXITCODE -ne 0) { throw 'winget could not install Python 3.12. Install it from python.org, then run run.bat again.' }
  $python = Find-Python
  if (-not $python) { throw 'Python was installed but could not be found. Close this window and run run.bat again.' }
}

Write-Host ''
Write-Host "  Using Python: $python"
$venvPython = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $venvPython)) {
  Write-Host '  Creating the app-local Python environment...'
  & $python -m venv .venv
  if ($LASTEXITCODE -ne 0) { throw 'Could not create .venv.' }
}

$pip = @('-m', 'pip', 'install', '--disable-pip-version-check', '--progress-bar', 'off', '--timeout', '30', '--retries', '3', '--only-binary=:all:')
Write-Host '  Installing CPU-only PyTorch (about 130 MB download)...'
& $venvPython @pip 'torch' '--index-url' 'https://download.pytorch.org/whl/cpu'
if ($LASTEXITCODE -ne 0) { throw 'PyTorch installation failed.' }

Write-Host '  Installing Phonon (fermion-research)...'
& $venvPython @pip 'fermion-research'
if ($LASTEXITCODE -ne 0) { throw 'Phonon installation failed.' }

Write-Host ''
Write-Host '  Setup complete. The Phonon-2.5 English weights download on first start.'
Write-Host '  Double-click run.bat to open DEADLOCK. You can still type if the mic is unavailable.'
Write-Host ''
