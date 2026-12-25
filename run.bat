@echo off
setlocal
title DEADLOCK - Mastermind with teeth
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js was not found on your PATH.
  echo   Install the current LTS build from https://nodejs.org and run this file again.
  echo.
  pause
  exit /b 1
)

if not exist ".venv\Scripts\phonon.exe" (
  echo.
  echo   First-time setup: installing the local speech recognizer for voice input.
  echo   This can take a few minutes. You can still type if it is unavailable.
  echo.
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1"
  if errorlevel 1 (
    echo.
    echo   Voice input setup did not finish. DEADLOCK will still start; type to Vex.
    echo.
    timeout /t 2 /nobreak >nul
  )
)

if not exist ".env" (
  echo.
  echo   No .env file found. Copy .env.example to .env and add POE_API_KEY.
  echo   Get one at https://poe.com/api/keys
  echo.
  pause
  exit /b 1
)

echo.
echo   Starting DEADLOCK. Your browser will open when the table is ready.
echo   Keep this window open while you play. Press Ctrl+C to stop.
echo.

node server.mjs --open
set EXITCODE=%ERRORLEVEL%

echo.
if not "%EXITCODE%"=="0" (
  echo   DEADLOCK stopped with exit code %EXITCODE%. See the message above.
) else (
  echo   DEADLOCK stopped.
)
echo.
pause
exit /b %EXITCODE%
