<#
  MYRA AI - Windows 10 Desktop Integration & Clap-to-Wake Uninstaller
  Cleanly removes background daemon, shortcuts, startup entry, and %LOCALAPPDATA%\MYRA-Desktop.
  Does NOT affect your MYRA web app, agents, voices, memories, or Firebase data.
#>
$ErrorActionPreference = "SilentlyContinue"
$InstallDir = Join-Path $env:LOCALAPPDATA "MYRA-Desktop"
$DesktopDir = [Environment]::GetFolderPath("Desktop")
$StartupDir = [Environment]::GetFolderPath("Startup")

Write-Host ""
Write-Host "=== MYRA AI - Windows 10 Desktop Uninstaller ===" -ForegroundColor Cyan

# 1. Stop any running MYRA Clap-to-Wake background process
Get-CimInstance Win32_Process | Where-Object {
  $_.CommandLine -and ($_.CommandLine -match "myra_clap_wake\.py" -or $_.CommandLine -match "myra_launcher\.py")
} | ForEach-Object {
  Write-Host "[..] Stopping process PID $($_.ProcessId)..."
  Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}

# 2. Remove Desktop & Startup shortcuts
foreach ($lnk in @(
  (Join-Path $DesktopDir "MYRA AI.lnk"),
  (Join-Path $DesktopDir "MYRA Clap-to-Wake.lnk"),
  (Join-Path $StartupDir "MYRA Clap-to-Wake.lnk")
)) {
  if (Test-Path $lnk) {
    Remove-Item -Force $lnk
    Write-Host "[OK] Removed shortcut: $lnk" -ForegroundColor Green
  }
}

# 3. Remove install folder
Start-Sleep -Milliseconds 400
if (Test-Path $InstallDir) {
  Remove-Item -Recurse -Force $InstallDir
  Write-Host "[OK] Removed folder: $InstallDir" -ForegroundColor Green
}

Write-Host ""
Write-Host "MYRA Windows 10 Desktop Integration has been uninstalled cleanly." -ForegroundColor Green
Write-Host ""
