@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"
title AHMED AI MAX V36 - COMPANY EDITION FIXED

echo ===============================================
echo AHMED AI MAX V36 - COMPANY EDITION
echo ===============================================

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed.
  pause
  exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm is missing. Reinstall Node.js.
  pause
  exit /b 1
)

rem Avoid node -e with parentheses: CMD mis-parses that expression in batch files.
for /f "tokens=1,2 delims=." %%A in ('node -p "process.versions.node"') do (
  if %%A LSS 22 (
    echo [ERROR] Node.js 22.19 or newer is required.
    pause
    exit /b 1
  )
  if %%A EQU 22 if %%B LSS 19 (
    echo [ERROR] Node.js 22.19 or newer is required.
    pause
    exit /b 1
  )
)

if not exist "wrangler.toml" (
  echo [ERROR] wrangler.toml is missing. Run this file from the project root.
  pause
  exit /b 1
)
if not exist "migrations\0009_company_studio.sql" (
  echo [ERROR] V35 migration is missing. V36 depends on the V35 Company Studio table.
  pause
  exit /b 1
)
if not exist "migrations\0010_v36_company_indexes.sql" (
  echo [ERROR] V36 migration file is missing.
  pause
  exit /b 1
)

echo [1/4] Installing dependencies...
call npm install
if errorlevel 1 goto :fail

echo [2/4] Running project tests...
call npm test
if errorlevel 1 goto :fail

echo [3/4] Confirm the existing Cloudflare account...
call npx wrangler whoami
if errorlevel 1 (
  echo Cloudflare login is required.
  call npx wrangler login
  if errorlevel 1 goto :fail
  call npx wrangler whoami
  if errorlevel 1 goto :fail
)

echo.
echo V36 adds indexes to the V35 Company Studio table.
echo If V35 has not already been migrated remotely, cancel and run DEPLOY_V35_FIXED.bat first.
echo Confirm wrangler.toml points to the intended existing database.
set "MIGRATE="
set /p MIGRATE=Apply V36 migration to the remote D1 database? (Y/N):
if /I not "%MIGRATE%"=="Y" (
  echo [CANCELLED] No migration or deployment was performed.
  pause
  exit /b 0
)

echo [4/4] Applying V36 migration...
call npx wrangler d1 execute ahmed-ai-db --remote --file=./migrations/0010_v36_company_indexes.sql
if errorlevel 1 goto :fail

echo Deploying Worker and website assets...
call npx wrangler deploy
if errorlevel 1 goto :fail

echo [SUCCESS] V36 deploy command completed successfully.
pause
exit /b 0

:fail
echo.
echo [ERROR] A step failed. Review the error above. Deployment may not have completed.
pause
exit /b 1
