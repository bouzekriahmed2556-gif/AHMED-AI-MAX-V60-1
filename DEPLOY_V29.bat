@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title AHMED AI MAX V29 - AHMED LIVE INTELLIGENCE
echo =====================================================
echo     AHMED AI MAX V29 - AHMED LIVE INTELLIGENCE
echo =====================================================
echo.
echo This release preserves existing providers, D1 data, secrets and Runner.
echo No database migration is required.
where node >nul 2>nul
if errorlevel 1 (echo [ERROR] Install Node.js 22.19 or newer.& pause & exit /b 1)
where npm >nul 2>nul
if errorlevel 1 (echo [ERROR] npm is missing.& pause & exit /b 1)
for /f "tokens=1,2,3 delims=." %%a in ('node -p "process.versions.node"') do (
 if %%a LSS 22 (echo [ERROR] Node.js 22.19 or newer required.& pause & exit /b 1)
 if %%a EQU 22 if %%b LSS 19 (echo [ERROR] Node.js 22.19 or newer required.& pause & exit /b 1)
)
if not exist wrangler.toml (echo [ERROR] wrangler.toml missing.& pause & exit /b 1)
echo [1/4] Install locked dependencies...
call npm ci --no-audit --no-fund
if errorlevel 1 goto :fail
echo [2/4] Syntax checks...
node --check src\index.js
if errorlevel 1 goto :fail
node --check public\app.js
if errorlevel 1 goto :fail
node --check public\sw.js
if errorlevel 1 goto :fail
echo [3/4] Regression tests...
call npm test
if errorlevel 1 goto :fail
echo [4/4] Verify Cloudflare account...
call npx wrangler whoami
if errorlevel 1 (
  call npx wrangler login
  if errorlevel 1 goto :fail
  call npx wrangler whoami
  if errorlevel 1 goto :fail
)
echo.
echo Existing Worker and D1 are retained. No migration or secret deletion occurs.
echo Confirm GEMINI_API_KEY is already configured in the existing Worker.
echo Google Search Grounding uses the existing Gemini key; no new key is required.
set "APPROVE_DEPLOY="
set /p APPROVE_DEPLOY=Type Y to deploy V29 to the existing Worker:
if /I not "%APPROVE_DEPLOY%"=="Y" (echo [CANCELLED] No deployment was performed.& pause & exit /b 0)
call npx wrangler deploy
if errorlevel 1 goto :fail
echo.
echo [DEPLOY COMMAND ACCEPTED] Test AHMED AI selection with factual, current and arithmetic questions.
echo This is not proof of live Google Grounding until tested with the production Gemini key.
pause
exit /b 0
:fail
echo.
echo [ERROR] A check failed. Deployment was not completed.
pause
exit /b 1
