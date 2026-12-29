@echo off
cd /d "%~dp0"
node --version
if errorlevel 1 (
  echo Node.js 22.13 or newer is required. Install it from https://nodejs.org/
  pause
  exit /b 1
)
node local/server.mjs
pause
