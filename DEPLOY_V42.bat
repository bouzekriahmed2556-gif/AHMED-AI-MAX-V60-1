@echo off
setlocal EnableExtensions
title AHMED AI MAX V50 - DEPLOY
cd /d "%~dp0"
if errorlevel 1 goto fail

echo.
echo ================================================
echo AHMED AI MAX V50 - BEAST MODE DEPLOY
echo ================================================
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

echo [1/5] Checking JavaScript files...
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
echo [3/5] Running regression and V50 tests...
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
echo [5/5] Deploying Worker...
call npx wrangler deploy
if errorlevel 1 goto fail

echo.
echo SUCCESS: Wrangler deploy command completed.
echo IMPORTANT: Deploy runner-service separately if you use Python Lab.
echo No V50 D1 migration is included.
echo.
pause
exit /b 0

:fail
echo.
echo DEPLOY FAILED. The error is shown above.
echo Check Node.js, npm network access, tests, Wrangler login and Cloudflare config.
echo This window will remain open.
echo.
pause
exit /b 1
