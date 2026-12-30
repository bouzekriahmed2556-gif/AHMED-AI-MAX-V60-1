@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title AHMED AI MAX V27 - DEPLOYMENT
echo =====================================================
echo       AHMED AI MAX V27 - NOVA COMMAND CENTER
echo =====================================================
echo.
echo Builds on the existing ahmed-ai Worker and D1 database.
echo Uses the existing D1 database. One additive migration sets Gemini-first provider priority.
where node >nul 2>nul
if errorlevel 1 (echo [ERROR] Install Node.js 22.19 or newer.& pause & exit /b 1)
where npm >nul 2>nul
if errorlevel 1 (echo [ERROR] npm is missing. Reinstall Node.js.& pause & exit /b 1)
for /f "tokens=1,2,3 delims=." %%a in ('node -p "process.versions.node"') do (
 if %%a LSS 22 (echo [ERROR] Node.js 22.19 or newer required. Current %%a.%%b.%%c.& pause & exit /b 1)
 if %%a EQU 22 if %%b LSS 19 (echo [ERROR] Node.js 22.19 or newer required. Current %%a.%%b.%%c.& pause & exit /b 1)
)
if not exist wrangler.toml (echo [ERROR] wrangler.toml missing.& pause & exit /b 1)
if not exist public\styles-v27.css (echo [ERROR] V27 assets missing.& pause & exit /b 1)
if not exist migrations\0008_v27_gemini_first.sql (echo [ERROR] V27 provider migration missing.& pause & exit /b 1)
echo [1/5] Install locked dependencies...
call npm ci --no-audit --no-fund
if errorlevel 1 goto :fail
echo [2/5] Syntax checks...
node --check src\index.js
if errorlevel 1 goto :fail
node --check public\app.js
if errorlevel 1 goto :fail
node --check public\avatar-2d.js
if errorlevel 1 goto :fail
node --check public\update-manager.js
if errorlevel 1 goto :fail
echo [3/5] Regression tests...
call npm test
if errorlevel 1 goto :fail
echo [4/5] Cloudflare account verification...
call npx wrangler whoami
if errorlevel 1 (
  echo Sign in to the SAME Cloudflare account that owns Worker ahmed-ai and D1 ahmed-ai-db.
  call npx wrangler login
  if errorlevel 1 goto :fail
  call npx wrangler whoami
  if errorlevel 1 goto :fail
)
echo.
echo Target: existing Worker ahmed-ai and existing D1 ahmed-ai-db.
echo Existing secrets and Runner are not changed. One additive provider-priority migration is applied; no tables or user data are deleted.
set "APPROVE_DEPLOY="
set /p APPROVE_DEPLOY=Type Y to deploy V27 to the existing Worker:
if /I not "%APPROVE_DEPLOY%"=="Y" (echo [CANCELLED] No deployment was performed.& pause & exit /b 0)
echo [5/5] Apply additive Gemini-first provider priority migration to the EXISTING D1 database...
call npx wrangler d1 execute ahmed-ai-db --remote --file=./migrations/0008_v27_gemini_first.sql
if errorlevel 1 goto :fail
echo Provider priority updated. Existing provider enable/disable choices are preserved.
call npx wrangler deploy
if errorlevel 1 goto :fail
echo.
echo [DEPLOY COMMAND ACCEPTED] Now test login, research, image, mic, speech, code runner, and iPhone layout.
echo This message is not proof of end-to-end production validation.
pause
exit /b 0
:fail
echo.
echo [ERROR] Check failed. Deployment was not completed.
pause
exit /b 1
