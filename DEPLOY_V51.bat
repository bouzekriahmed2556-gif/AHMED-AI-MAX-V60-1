@echo off
setlocal EnableExtensions
title AHMED AI MAX V51.1 OMEGA FORGE RECOVERY - DEPLOY
cd /d "%~dp0"
if errorlevel 1 goto fail

echo.
echo ========================================================
echo AHMED AI MAX V51.1 OMEGA FORGE RECOVERY - DEPLOY
echo ========================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js is not installed or is not in PATH.
  goto fail
)

for /f "tokens=1,2 delims=." %%a in ('node -p "process.versions.node"') do (
  set "NODE_MAJOR=%%a"
  set "NODE_MINOR=%%b"
)
if not defined NODE_MAJOR (
  echo ERROR: Unable to read the Node.js version.
  node -v
  goto fail
)
if %NODE_MAJOR% LSS 22 (
  echo ERROR: Node.js 22.19.0 or newer is required.
  node -v
  goto fail
)
if %NODE_MAJOR% EQU 22 if %NODE_MINOR% LSS 19 (
  echo ERROR: Node.js 22.19.0 or newer is required.
  node -v
  goto fail
)

echo [1/5] Checking JavaScript syntax...
call node --check "public\app.js"
if errorlevel 1 goto fail
call node --check "src\index.js"
if errorlevel 1 goto fail
call node --check "runner-service\server.mjs"
if errorlevel 1 goto fail

echo.
echo [2/5] Installing locked dependencies...
call npm ci
if errorlevel 1 goto fail

echo.
echo [3/5] Running V21-V51.1 regression and acceptance tests...
call npm test
if errorlevel 1 goto fail

echo.
echo [4/5] Checking Cloudflare authentication...
call npx wrangler whoami
if errorlevel 1 (
  echo Cloudflare login is required. Opening login...
  call npx wrangler login
  if errorlevel 1 goto fail
)

echo.
echo [5/5] Deploying Worker and public assets...
call npx wrangler deploy
if errorlevel 1 goto fail

echo.
echo SUCCESS: Wrangler deploy command completed.
echo Verify /api/health and the main chat before sharing the website.
echo Python Lab runner-service is deployed separately and is not rebuilt by this script.
echo V51.1 adds no D1 migration; do not recreate or reset your existing database.
echo Native Godot/Unity/Android builds are not included in this Worker deployment.
echo.
pause
exit /b 0

:fail
echo.
echo DEPLOY FAILED. The error is shown above.
echo Check Node.js 22.19+, npm access, tests, Wrangler login and Cloudflare configuration.
echo This window will remain open.
echo.
pause
exit /b 1
