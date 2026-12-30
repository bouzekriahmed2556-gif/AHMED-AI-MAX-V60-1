@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title AHMED AI MAX V30 - GOOGLE LIVE BRAIN DEPLOY

echo =====================================================
echo    AHMED AI MAX V30 - GOOGLE LIVE BRAIN
echo =====================================================
echo.
echo This deploy updates the existing Worker and static assets only.
echo It does NOT run D1 migrations, rotate secrets, or delete providers.
echo.
where node >nul 2>nul
if errorlevel 1 (echo [ERROR] Install Node.js 22.19 or newer.& pause & exit /b 1)
where npm >nul 2>nul
if errorlevel 1 (echo [ERROR] npm is missing.& pause & exit /b 1)
if not exist wrangler.toml (echo [ERROR] wrangler.toml missing.& pause & exit /b 1)
if not exist README_V30_AR.md (echo [ERROR] V30 files missing.& pause & exit /b 1)

echo [1/4] Install locked dependencies...
call npm ci --no-audit --no-fund
if errorlevel 1 goto :fail

echo [2/4] Syntax and regression tests...
node --check src\index.js
if errorlevel 1 goto :fail
node --check public\app.js
if errorlevel 1 goto :fail
call npm test
if errorlevel 1 goto :fail

echo [3/4] Verify Cloudflare account...
call npx wrangler whoami
if errorlevel 1 (
  call npx wrangler login
  if errorlevel 1 goto :fail
  call npx wrangler whoami
  if errorlevel 1 goto :fail
)

echo.
echo Target: existing Worker ahmed-ai and existing D1 database configuration.
echo Existing Cloudflare Secrets are preserved. Ensure GEMINI_API_KEY is configured.
set "APPROVE_DEPLOY="
set /p APPROVE_DEPLOY=Type Y to deploy V30 to the existing Worker:
if /I not "%APPROVE_DEPLOY%"=="Y" (echo [CANCELLED] No deployment was performed.& pause & exit /b 0)

echo [4/4] Deploy V30...
call npx wrangler deploy
if errorlevel 1 goto :fail

echo.
echo [DEPLOY COMMAND ACCEPTED] Test the Google Live Brain after deployment.
echo Verify the first answer displays Google source cards.
echo This is not proof of live API success until tested with your configured GEMINI_API_KEY.
pause
exit /b 0

:fail
echo.
echo [ERROR] Deployment checks failed. Review the output above.
pause
exit /b 1
