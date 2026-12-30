@echo off
setlocal EnableExtensions
chcp 65001 >nul
title AHMED AI MAX V41 NEON GENESIS DEPLOY
cd /d "%~dp0"
echo.
echo ================================================
echo   AHMED AI MAX V41 - NEON GENESIS
echo ================================================
echo.
where node >nul 2>nul
if errorlevel 1 (echo [ERROR] Node.js is not installed. & goto :fail)
set "NODE_MAJOR="
set "NODE_MINOR="
for /f "tokens=1,2 delims=v." %%a in ('node -v') do (
  set "NODE_MAJOR=%%a"
  set "NODE_MINOR=%%b"
)
if not defined NODE_MAJOR (echo [ERROR] Cannot read Node.js version. & goto :fail)
if %NODE_MAJOR% LSS 22 (echo [ERROR] Node.js 22.19 or newer is required. & goto :fail)
if %NODE_MAJOR% EQU 22 if %NODE_MINOR% LSS 19 (echo [ERROR] Node.js 22.19 or newer is required. & goto :fail)
echo [1/4] Installing locked dependencies...
call npm ci
if errorlevel 1 goto :fail
echo.
echo [2/4] Running full regression and V41 acceptance tests...
call npm test
if errorlevel 1 goto :fail
echo.
echo [3/4] Checking Cloudflare authentication...
call npx wrangler whoami
if errorlevel 1 (echo [INFO] Sign in to Cloudflare now. & call npx wrangler login)
if errorlevel 1 goto :fail
echo.
echo [4/4] Deploying V41...
call npx wrangler deploy
if errorlevel 1 goto :fail
echo.
echo [SUCCESS] V41 deployment command completed. Verify the live site and required secrets.
echo.
pause
exit /b 0
:fail
echo.
echo [FAILED] Deployment stopped. Read the error above; this window will remain open.
echo Check Node version, npm install, tests, Wrangler login, D1 binding and secrets.
echo.
pause
exit /b 1
