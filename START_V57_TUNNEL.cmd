@echo off
setlocal EnableExtensions
title AHMED AI MAX V57 - CLOUDFLARE QUICK TUNNEL
cd /d "%~dp0"
set "ENGINE_PORT=%AHMED_ENGINE_PORT%"
if not defined ENGINE_PORT set "ENGINE_PORT=8877"
set "CLOUDFLARED="

echo.
echo [1/3] Checking AHMED AI MAX Local Engine on 127.0.0.1:%ENGINE_PORT% ...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; try { $h=Invoke-RestMethod -Uri ('http://127.0.0.1:' + $env:ENGINE_PORT + '/health') -TimeoutSec 5; if ($h.service -ne 'ahmed-ai-max-v57-local-engine' -or -not $h.ready) { exit 2 }; Write-Host ('Local Engine READY - Node ' + $h.nodeVersion); exit 0 } catch { Write-Host 'Local Engine is not ready.'; exit 1 }"
if errorlevel 1 (
  echo ERROR: Local Engine did not pass /health.
  echo Run START_V57_LOCAL_ENGINE.cmd first and keep its window open.
  pause
  exit /b 1
)

echo.
echo [2/3] Locating cloudflared ...
if defined AHMED_CLOUDFLARED_PATH if exist "%AHMED_CLOUDFLARED_PATH%" set "CLOUDFLARED=%AHMED_CLOUDFLARED_PATH%"
if not defined CLOUDFLARED if exist "C:\Program Files (x86)\cloudflared\cloudflared.exe" set "CLOUDFLARED=C:\Program Files (x86)\cloudflared\cloudflared.exe"
if not defined CLOUDFLARED (
  for /f "delims=" %%I in ('where cloudflared 2^>nul') do if not defined CLOUDFLARED set "CLOUDFLARED=%%I"
)
if not defined CLOUDFLARED (
  echo ERROR: cloudflared.exe was not found.
  echo Install cloudflared or set AHMED_CLOUDFLARED_PATH to its full path.
  pause
  exit /b 1
)
"%CLOUDFLARED%" --version
if errorlevel 1 (
  echo ERROR: cloudflared was found but could not run.
  pause
  exit /b 1
)

echo.
echo [3/3] Starting Quick Tunnel to http://127.0.0.1:%ENGINE_PORT% ...
echo.
echo IMPORTANT:
echo - Copy the NEW https://....trycloudflare.com URL printed below.
echo - Keep this window open while OWNER HQ uses local engines.
echo - Every Quick Tunnel restart can generate a DIFFERENT URL.
echo - After each new URL, run SET_V57_BRIDGE_SECRETS.cmd and verify it before deploying.
echo - A saved old URL can return Cloudflare Error 1033 even while DNS still resolves.
echo.
"%CLOUDFLARED%" tunnel --url "http://127.0.0.1:%ENGINE_PORT%"
set "TUNNEL_EXIT=%ERRORLEVEL%"
echo.
echo Tunnel process ended with code %TUNNEL_EXIT%.
echo The previous Quick Tunnel URL must not be assumed active. Start a new tunnel and save its new URL.
pause
exit /b %TUNNEL_EXIT%
