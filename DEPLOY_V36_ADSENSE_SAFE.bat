@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"
title AHMED AI MAX V36 - SAFE WORKER DEPLOY

echo ===============================================
echo AHMED AI MAX V36 - SAFE WORKER + WEBSITE DEPLOY
echo ===============================================
echo This deploys the V36 Worker and ./public assets to Worker: ahmed-ai
echo It DOES NOT run any D1 migration or modify Adsterra placements.
echo It DOES NOT deploy or change the separate Runner service.
echo.

if not exist "wrangler.toml" (
  echo [ERROR] wrangler.toml missing. Run from V36\V27BOSS.
  pause
  exit /b 1
)
if not exist "public\index.html" (
  echo [ERROR] public\index.html missing.
  pause
  exit /b 1
)
if not exist "src\index.js" (
  echo [ERROR] src\index.js missing.
  pause
  exit /b 1
)

echo [1/4] Confirming configured Worker...
findstr /i /c:"name = \"ahmed-ai\"" wrangler.toml >nul
if errorlevel 1 (
  echo [ERROR] Expected Worker name ahmed-ai not found. Deployment cancelled.
  pause
  exit /b 1
)

echo [2/4] Checking Google AdSense tags...
findstr /s /i /c:"google-adsense-account" public\*.html
findstr /s /i /c:"adsbygoogle.js?client=ca-pub-7922852402689058" public\*.html

echo [3/4] Checking Adsterra remains in the main page...
findstr /i /c:"Adsterra" public\index.html
if errorlevel 1 (
  echo [WARNING] Adsterra label not found. Review public\index.html before deploy.
  pause
  exit /b 1
)

echo.
echo No database migration will be run.
echo Existing D1 data and secrets are not intentionally changed by this script.
echo Wrangler will deploy the Worker code and static assets configured in wrangler.toml.
set "OK="
set /p OK=Type DEPLOY to continue with V36 deployment:
if /I not "%OK%"=="DEPLOY" (
  echo [CANCELLED] Nothing was deployed.
  pause
  exit /b 0
)

echo [4/4] Checking Cloudflare login...
call npx wrangler whoami
if errorlevel 1 (
  call npx wrangler login
  if errorlevel 1 goto :fail
  call npx wrangler whoami
  if errorlevel 1 goto :fail
)

echo Deploying V36 Worker and website assets...
call npx wrangler deploy
if errorlevel 1 goto :fail

echo.
echo [SUCCESS] Wrangler reported deployment success.
echo Now verify the live page source for google-adsense-account.
pause
exit /b 0

:fail
echo.
echo [ERROR] Deployment failed. Review Wrangler output.
pause
exit /b 1
