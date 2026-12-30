@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title AHMED AI MAX V60 - OMEGA GENESIS ONE CLICK DEPLOY
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js 22.19.0 or newer is required.
  pause
  exit /b 1
)
echo.
echo ================================================================
echo AHMED AI MAX V60 - OMEGA GENESIS ONE CLICK DEPLOY
echo ================================================================
echo Preserves existing D1 data, provider secrets, accounts and V59 Local Agent.
echo No Quick Tunnel, manual Bridge or destructive database reset.
echo.
node tools\deploy-v60.mjs
set "DEPLOY_EXIT=%ERRORLEVEL%"
echo.
if "%DEPLOY_EXIT%"=="0" (
  echo V60 DEPLOY FINISHED. Review the final health and Local Agent checks above.
) else (
  echo V60 DEPLOY STOPPED SAFELY. Read the diagnostic above.
)
echo.
pause
exit /b %DEPLOY_EXIT%
