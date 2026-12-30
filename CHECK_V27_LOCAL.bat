@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title AHMED AI MAX V27 - LOCAL CHECK
echo ================================================
echo       AHMED AI MAX V27 - NOVA CHECK
echo ================================================
where node >nul 2>nul
if errorlevel 1 (echo [ERROR] Install Node.js 22.19 or newer first.& pause & exit /b 1)
for /f "tokens=1,2 delims=." %%a in ('node -p "process.versions.node"') do (
  if %%a LSS 22 (echo [ERROR] Node.js 22.19 or newer is required.& pause & exit /b 1)
  if %%a EQU 22 if %%b LSS 19 (echo [ERROR] Node.js 22.19 or newer is required.& pause & exit /b 1)
)
node --check src\index.js || goto :fail
node --check public\app.js || goto :fail
node --check public\avatar-2d.js || goto :fail
node --check public\update-manager.js || goto :fail
call npm test
if errorlevel 1 goto :fail
echo.
echo [PASS] V27 checks completed. This does not replace production/device testing.
pause
exit /b 0
:fail
echo.
echo [FAIL] Check failed. No deployment was performed.
pause
exit /b 1
