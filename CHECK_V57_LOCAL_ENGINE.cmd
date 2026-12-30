@echo off
setlocal EnableExtensions
title AHMED AI MAX V57 - LOCAL ENGINE CHECK
cd /d "%~dp0"
set "ENGINE_PORT=%AHMED_ENGINE_PORT%"
if not defined ENGINE_PORT set "ENGINE_PORT=8877"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; try { $h=Invoke-RestMethod -Uri ('http://127.0.0.1:' + $env:ENGINE_PORT + '/health') -TimeoutSec 5; if ($h.service -ne 'ahmed-ai-max-v57-local-engine') { Write-Host 'FAIL: Port is occupied by another service.'; exit 2 }; if (-not $h.ready) { Write-Host ('FAIL: Local Engine is not ready. Node=' + $h.nodeVersion); exit 3 }; Write-Host 'PASS: AHMED AI MAX V57 Local Engine is healthy.'; Write-Host ('Node: ' + $h.nodeVersion); Write-Host ('Port: ' + $env:ENGINE_PORT); exit 0 } catch { Write-Host ('FAIL: Local Engine health check failed: ' + $_.Exception.Message); exit 1 }"
if errorlevel 1 (
  echo.
  echo Start the service with START_V57_LOCAL_ENGINE.cmd and keep that window open.
  pause
  exit /b 1
)
echo.
echo Note: GET / returns Unauthorized by design. Use /health for the public health check.
pause
exit /b 0
