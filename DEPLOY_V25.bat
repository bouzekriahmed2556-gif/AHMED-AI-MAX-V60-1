@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title AHMED AI MAX V25.0 - DEPLOYMENT

echo =====================================================
echo       AHMED AI MAX V25.0 - INFINITY ORIGIN
echo =====================================================
echo.
echo This deploys the existing Worker and website assets only.
echo No D1 migration, database recreation, secret change, or Runner redeploy is performed.
echo V25 uses the existing V23.1 display-name migration (0007_user_profiles).
echo.
where node >nul 2>nul
if errorlevel 1 (echo [ERROR] Install Node.js 22.19 or newer first.& pause & exit /b 1)
where npm >nul 2>nul
if errorlevel 1 (echo [ERROR] npm is missing. Reinstall Node.js.& pause & exit /b 1)
for /f "tokens=1,2,3 delims=." %%a in ('node -p "process.versions.node"') do (
  if %%a LSS 22 (echo [ERROR] Node.js 22.19 or newer is required. Current: %%a.%%b.%%c.& pause & exit /b 1)
  if %%a EQU 22 if %%b LSS 19 (echo [ERROR] Node.js 22.19 or newer is required. Current: %%a.%%b.%%c.& pause & exit /b 1)
)
if not exist "wrangler.toml" (echo [ERROR] wrangler.toml is missing.& pause & exit /b 1)
if not exist "public\index.html" (echo [ERROR] Website files are missing.& pause & exit /b 1)
if not exist "src\index.js" (echo [ERROR] Worker source is missing.& pause & exit /b 1)

echo [1/5] Installing locked dependencies...
call npm ci --no-audit --no-fund
if errorlevel 1 (echo [ERROR] Dependency installation failed. Nothing was deployed.& pause & exit /b 1)

echo [2/5] Checking source syntax...
node --check src\index.js
if errorlevel 1 (echo [ERROR] Worker syntax check failed.& pause & exit /b 1)
node --check public\app.js
if errorlevel 1 (echo [ERROR] App syntax check failed.& pause & exit /b 1)
node --check public\avatar-3d.js
if errorlevel 1 (echo [ERROR] Avatar module syntax check failed.& pause & exit /b 1)
node --check public\update-manager.js
if errorlevel 1 (echo [ERROR] Update manager syntax check failed.& pause & exit /b 1)

echo [3/5] Running all nine regression and V25 verification test groups...
call npm test
if errorlevel 1 (echo [ERROR] Tests failed. Deployment cancelled.& pause & exit /b 1)

echo [4/5] Checking Cloudflare account...
call npx wrangler whoami
if errorlevel 1 (
  echo Sign in to the SAME Cloudflare account that owns Worker ahmed-ai and D1 ahmed-ai-db.
  call npx wrangler login
  if errorlevel 1 (echo [ERROR] Cloudflare login failed.& pause & exit /b 1)
  call npx wrangler whoami
  if errorlevel 1 (echo [ERROR] Cloudflare authentication is unavailable.& pause & exit /b 1)
)

echo.
echo Deployment target: existing Worker ahmed-ai and existing website assets.
echo D1 is not migrated. Confirm V23.1 migration 0007_user_profiles was applied previously.
echo Render Runner, production secrets and existing account data are not modified by this script.
echo.
set "APPROVE_DEPLOY="
set /p APPROVE_DEPLOY=Type Y to deploy V25 to the existing Worker: 
if /I not "%APPROVE_DEPLOY%"=="Y" (echo [CANCELLED] No deployment was performed.& pause & exit /b 0)

echo [5/5] Deploying Worker and website assets...
call npx wrangler deploy
if errorlevel 1 (echo [ERROR] Deployment failed. Review Wrangler output above.& pause & exit /b 1)
echo.
echo [SUCCESS] Wrangler accepted the V25 deploy command.
echo IMPORTANT: This is not proof that live provider responses, device audio autoplay, or iPhone layout work.
echo Voice uses the device browser/OS speech engine; no paid TTS service is configured. iPhone requires a first user gesture; desktop and Android attempt automatic speech when permitted. Test on physical devices before public launch.
pause
endlocal
