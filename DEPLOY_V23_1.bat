@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title AHMED AI MAX V23.1 - Personal MAX Experience

echo =====================================================
echo       AHMED AI MAX V23.1 - PERSONAL MAX EXPERIENCE
echo =====================================================
echo.
echo This updates the existing ahmed-ai Worker and website assets.
echo It applies ONLY the additive 0007_user_profiles D1 migration for user display names.
echo It does NOT recreate D1, deploy Render Runner, or print/change secrets.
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

echo [1/5] Installing the exact locked deployment dependencies...
call npm ci --no-audit --no-fund
if errorlevel 1 (echo [ERROR] Dependency installation failed. Nothing was deployed.& pause & exit /b 1)

echo [2/5] Checking JavaScript syntax...
node --check src\index.js
if errorlevel 1 (echo [ERROR] Worker syntax check failed.& pause & exit /b 1)
node --check public\app.js
if errorlevel 1 (echo [ERROR] App syntax check failed.& pause & exit /b 1)
node --check public\update-manager.js
if errorlevel 1 (echo [ERROR] Update manager syntax check failed.& pause & exit /b 1)

echo [3/5] Running all regression and V23.1 UI/provider tests...
call npm test
if errorlevel 1 (echo [ERROR] Tests failed. Deployment cancelled.& pause & exit /b 1)

echo [4/5] Checking Cloudflare account...
call npx wrangler whoami
if errorlevel 1 (
  echo Please sign in to the SAME Cloudflare account that owns Worker ahmed-ai and its existing D1 database.
  call npx wrangler login
  if errorlevel 1 (echo [ERROR] Cloudflare login failed.& pause & exit /b 1)
  call npx wrangler whoami
  if errorlevel 1 (echo [ERROR] Cloudflare authentication is unavailable.& pause & exit /b 1)
)

echo.
echo Deployment target: existing Worker ahmed-ai and existing D1 database ahmed-ai-db.
echo The database change is additive: it creates only user_profiles for ordinary users' display names.
echo Existing users, passwords, subscriptions, quota rows and OWNER settings are not altered.
echo Render Runner and its secrets are NOT deployed or changed.
echo Cloudflare secrets are retained; this script does not display them.
echo.
set "APPROVE_MIGRATION="
set /p APPROVE_MIGRATION=Type Y to apply the additive D1 migration and deploy V23.1: 
if /I not "%APPROVE_MIGRATION%"=="Y" (echo [CANCELLED] No database migration or deployment was performed.& pause & exit /b 0)

echo [5/5] Applying the V23.1 profile migration...
call npm run db:migrate:profile:remote
if errorlevel 1 (echo [ERROR] D1 migration failed. Worker deployment cancelled.& pause & exit /b 1)

echo.
echo Deploying the Worker and website assets...
call npx wrangler deploy
if errorlevel 1 (echo [ERROR] Deployment failed. Review the Wrangler output above.& pause & exit /b 1)
echo.
echo [SUCCESS] AHMED AI MAX V23.1 Worker and website assets deployed.
echo Open your existing production website or the Worker route configured in Cloudflare.
echo Then sign in, set a display name, and test chat, microphone and image generation.
pause
endlocal
