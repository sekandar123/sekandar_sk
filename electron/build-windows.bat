@echo off
setlocal
echo ======================================================
echo   MYRA AI — Windows 10 (64-bit) Desktop Installer Build
echo ======================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed. Install Node.js 20+ LTS from https://nodejs.org/ and retry.
  pause
  exit /b 1
)

cd /d "%~dp0"

if not exist "assets" mkdir "assets"
if exist "..\windows-desktop\myra.ico" (
  copy /Y "..\windows-desktop\myra.ico" "assets\myra.ico" >nul
)

echo [1/3] Installing Electron build dependencies...
call npm install
if errorlevel 1 (
  echo [ERROR] npm install failed.
  pause
  exit /b 1
)

echo [2/3] Verifying desktop main and preload scripts...
call npm run verify
if errorlevel 1 (
  echo [ERROR] Verification failed.
  pause
  exit /b 1
)

echo [3/3] Building MYRA AI Windows 10 64-bit NSIS installer (.exe)...
call npm run dist:win
if errorlevel 1 (
  echo [ERROR] Installer build failed.
  pause
  exit /b 1
)

echo.
echo ======================================================
echo   SUCCESS! Installer generated in:
echo   %~dp0dist-installer\
echo ======================================================
dir /B "%~dp0dist-installer\*.exe"
echo.
pause
