@echo off
setlocal EnableExtensions
title AHMED AI MAX V57 - CONNECTOR DIAGNOSTICS
cd /d "%~dp0"
set "ENGINE_PORT=%AHMED_ENGINE_PORT%"
if not defined ENGINE_PORT set "ENGINE_PORT=8877"
echo.
echo === AHMED AI MAX V57 CONNECTOR DIAGNOSTICS ===
echo This check is read-only. It does not deploy, restart or change secrets.
echo.
echo [1] Node.js runtime:
node -v 2>nul
if errorlevel 1 echo Node.js was not found in PATH.
echo.
echo [2] Local Engine health:
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; try { $h=Invoke-RestMethod -Uri ('http://127.0.0.1:' + $env:ENGINE_PORT + '/health') -TimeoutSec 5; Write-Host ('Service: ' + $h.service); Write-Host ('Ready: ' + $h.ready); Write-Host ('Node: ' + $h.nodeVersion); if ($h.service -ne 'ahmed-ai-max-v57-local-engine' -or -not $h.ready) { exit 2 } } catch { Write-Host ('Local Engine not reachable: ' + $_.Exception.Message); exit 1 }"
if errorlevel 1 echo ACTION: start START_V57_LOCAL_ENGINE.cmd and keep it open.
echo.
echo [3] cloudflared processes:
tasklist /fi "imagename eq cloudflared.exe" 2>nul | findstr /i cloudflared
if errorlevel 1 echo No cloudflared.exe process found.
echo.
echo [4] cloudflared command:
where cloudflared 2>nul
if errorlevel 1 if not exist "C:\Program Files (x86)\cloudflared\cloudflared.exe" echo cloudflared not found in PATH or default install folder.
if exist "C:\Program Files (x86)\cloudflared\cloudflared.exe" "C:\Program Files (x86)\cloudflared\cloudflared.exe" --version
 echo.
echo Read-only diagnosis complete. Do not use a previous trycloudflare URL unless its current tunnel window is still running.
pause
