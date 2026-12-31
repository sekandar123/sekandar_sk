<#
  MYRA AI - Windows 10 Desktop Integration & Clap-to-Wake Installer
  - Safe, user-scoped installation (%LOCALAPPDATA%\MYRA-Desktop) — no Admin rights required.
  - Does NOT modify or overwrite your web app, agents, voices, memories, or Firebase data.
#>
param(
  [switch]$NoStartup,
  [switch]$NoPrompts
)

$ErrorActionPreference = "Stop"
$SourceDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$InstallDir = Join-Path $env:LOCALAPPDATA "MYRA-Desktop"
$VenvDir = Join-Path $InstallDir ".venv"
$DesktopDir = [Environment]::GetFolderPath("Desktop")
$StartupDir = [Environment]::GetFolderPath("Startup")

Write-Host ""
Write-Host "=== MYRA AI - Windows 10 Desktop Integration Installer ===" -ForegroundColor Cyan
Write-Host "Install folder: $InstallDir"
Write-Host ""

# 1. Verify Python 3.10+
$PythonCmd = $null
foreach ($cand in @("py -3", "python", "python3")) {
  try {
    $parts = $cand.Split(" ")
    $exe = $parts[0]
    $args = if ($parts.Length -gt 1) { $parts[1..($parts.Length-1)] } else { @() }
    $ver = & $exe @args -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')" 2>$null
    if ($LASTEXITCODE -eq 0 -and $ver) {
      $major, $minor = $ver.Split(".") | ForEach-Object { [int]$_ }
      if ($major -ge 3 -and $minor -ge 10) {
        $PythonCmd = @{ Exe = $exe; Args = $args; Version = $ver }
        break
      }
    }
  } catch {}
}

if (-not $PythonCmd) {
  Write-Host "[ERROR] Python 3.10 or newer was not found." -ForegroundColor Red
  Write-Host "Install it cleanly on Windows 10 with:"
  Write-Host "  winget install Python.Python.3.12" -ForegroundColor Yellow
  Write-Host "or download from https://www.python.org/downloads/windows/ (check 'Add Python to PATH')."
  exit 1
}
Write-Host "[OK] Found Python $($PythonCmd.Version)" -ForegroundColor Green

# 2. Copy files to user-local directory (preserve user myra_config.json if already customized)
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
foreach ($file in @("myra_launcher.py", "myra_clap_wake.py", "myra.ico", "requirements.txt", "README.md", "uninstall.ps1", "Uninstall-MYRA.bat")) {
  $src = Join-Path $SourceDir $file
  if (Test-Path $src) {
    Copy-Item -Force -Path $src -Destination (Join-Path $InstallDir $file)
  }
}
$ConfigDest = Join-Path $InstallDir "myra_config.json"
if (-not (Test-Path $ConfigDest)) {
  Copy-Item -Path (Join-Path $SourceDir "myra_config.json") -Destination $ConfigDest
  Write-Host "[OK] Created default config: $ConfigDest" -ForegroundColor Green
} else {
  Write-Host "[OK] Preserved your existing config: $ConfigDest" -ForegroundColor Yellow
}

# 3. Create isolated lightweight virtualenv & install minimal packages
if (-not (Test-Path (Join-Path $VenvDir "Scripts\pythonw.exe"))) {
  Write-Host "[..] Creating isolated Python environment (.venv)..." -ForegroundColor Cyan
  & $PythonCmd.Exe @($PythonCmd.Args) -m venv $VenvDir
}
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"
$VenvPythonW = Join-Path $VenvDir "Scripts\pythonw.exe"

Write-Host "[..] Installing lightweight audio/tray dependencies (sounddevice, numpy, pystray, Pillow)..." -ForegroundColor Cyan
& $VenvPython -m pip install --upgrade pip --quiet
& $VenvPython -m pip install -r (Join-Path $InstallDir "requirements.txt") --quiet
Write-Host "[OK] Dependencies installed." -ForegroundColor Green

# 4. Create Desktop Shortcuts using WScript.Shell
$WshShell = New-Object -ComObject WScript.Shell
$IconPath = Join-Path $InstallDir "myra.ico"

function New-MyraShortcut {
  param([string]$LinkPath, [string]$TargetExe, [string]$Arguments, [string]$Description)
  $sc = $WshShell.CreateShortcut($LinkPath)
  $sc.TargetPath = $TargetExe
  $sc.Arguments = $Arguments
  $sc.WorkingDirectory = $InstallDir
  $sc.Description = $Description
  if (Test-Path $IconPath) {
    $sc.IconLocation = "$IconPath,0"
  }
  $sc.Save()
}

$DesktopLauncher = Join-Path $DesktopDir "MYRA AI.lnk"
New-MyraShortcut -LinkPath $DesktopLauncher -TargetExe $VenvPythonW -Arguments "`"$(Join-Path $InstallDir 'myra_launcher.py')`"" -Description "Launch MYRA AI Command Centre (Single Instance)"
Write-Host "[OK] Created Desktop shortcut: MYRA AI" -ForegroundColor Green

$DesktopClap = Join-Path $DesktopDir "MYRA Clap-to-Wake.lnk"
New-MyraShortcut -LinkPath $DesktopClap -TargetExe $VenvPythonW -Arguments "`"$(Join-Path $InstallDir 'myra_clap_wake.py')`"" -Description "Start MYRA Clap-to-Wake background listener (system tray)"
Write-Host "[OK] Created Desktop shortcut: MYRA Clap-to-Wake" -ForegroundColor Green

# 5. Optional Windows Startup registration (user-scoped Startup folder)
$EnableStartup = $false
if (-not $NoStartup) {
  if ($NoPrompts) {
    $EnableStartup = $true
  } else {
    $ans = Read-Host "Start MYRA Clap-to-Wake automatically when Windows starts? (Y/n)"
    $EnableStartup = ($ans -eq "" -or $ans -match "^[Yy]")
  }
}

$StartupLink = Join-Path $StartupDir "MYRA Clap-to-Wake.lnk"
if ($EnableStartup) {
  New-MyraShortcut -LinkPath $StartupLink -TargetExe $VenvPythonW -Arguments "`"$(Join-Path $InstallDir 'myra_clap_wake.py')`"" -Description "MYRA Clap-to-Wake background listener"
  Write-Host "[OK] Added MYRA Clap-to-Wake to Windows Startup." -ForegroundColor Green
} else {
  if (Test-Path $StartupLink) { Remove-Item -Force $StartupLink }
  Write-Host "[OK] Skipped Windows Startup entry (you can launch via the Desktop shortcut anytime)." -ForegroundColor Yellow
}

# 6. Read-only Windows Microphone Privacy check
& $VenvPython (Join-Path $InstallDir "myra_clap_wake.py") --check-mic
if ($LASTEXITCODE -ne 0) {
  Write-Host ""
  Write-Host "[ACTION NEEDED] Please allow desktop apps to access your microphone in:" -ForegroundColor Yellow
  Write-Host "  Windows Settings -> Privacy -> Microphone -> Allow desktop apps" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Installation complete!" -ForegroundColor Green
Write-Host "  - Double-click 'MYRA AI' on your Desktop to open the command centre."
Write-Host "  - Double-click 'MYRA Clap-to-Wake' to run the local tray listener (Green dot = Mic Active, Amber = Paused)."
Write-Host "  - To uninstall anytime, run Uninstall-MYRA.bat from $InstallDir."
Write-Host ""
