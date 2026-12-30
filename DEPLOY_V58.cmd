@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title AHMED AI MAX V58 - ONE CLICK DEPLOY
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js is missing from PATH.
  pause
  exit /b 1
)
node tools\deploy-v58.mjs
set "DEPLOY_EXIT=%ERRORLEVEL%"
echo.
if "%DEPLOY_EXIT%"=="0" (
  echo V58 session ended normally.
) else (
  echo V58 stopped with an error. Read the diagnostic above.
)
pause
exit /b %DEPLOY_EXIT%
