@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title AHMED AI MAX V59 - ONE CLICK DEPLOY
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js 22.19.0 or newer is required.
  pause
  exit /b 1
)
echo.
echo ================================================================
echo AHMED AI MAX V59 - ONE CLICK CLOUD + LOCAL AGENT DEPLOY
echo ================================================================
echo This replaces Quick Tunnel and manual Bridge with outbound HTTPS.
echo Existing D1 user/chat/subscription data is preserved.
echo Keep this extracted project folder in the same location after deployment.
echo.
node tools\deploy-v59.mjs
set "DEPLOY_EXIT=%ERRORLEVEL%"
echo.
if "%DEPLOY_EXIT%"=="0" (
  echo V59 deployment finished. Check the Local Agent log if the device is not online.
) else (
  echo V59 deployment stopped safely. Read the diagnostic above.
)
echo.
pause
exit /b %DEPLOY_EXIT%
