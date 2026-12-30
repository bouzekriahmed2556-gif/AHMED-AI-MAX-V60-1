@echo off
setlocal EnableExtensions
title AHMED AI MAX V57 OMEGA INFINITY CONNECTOR - DEPLOY
cd /d "%~dp0"
if errorlevel 1 goto fail
where node >nul 2>nul
if errorlevel 1 (echo Node.js is not installed or not in PATH.& goto fail)
for /f "tokens=1,2 delims=." %%a in ('node -p "process.versions.node"') do (set "NODE_MAJOR=%%a"&set "NODE_MINOR=%%b")
if not defined NODE_MAJOR (echo Cannot read Node.js version.& node -v& goto fail)
if %NODE_MAJOR% LSS 22 (echo Node.js 22.19.0 or newer is required.& node -v& goto fail)
if %NODE_MAJOR% EQU 22 if %NODE_MINOR% LSS 19 (echo Node.js 22.19.0 or newer is required.& node -v& goto fail)
echo [1/5] Checking JavaScript syntax...
call node --check src\index.js || goto fail
call node --check public\app.js || goto fail
call node --check local-engine\server.mjs || goto fail
call node --check tools\set-v57-bridge-secrets.mjs || goto fail
echo [2/5] Installing locked dependencies...
call npm ci || goto fail
echo [3/5] Running V21-V57 regression and acceptance tests...
call npm test || goto fail
echo [4/5] Checking Cloudflare authentication...
call npx wrangler whoami
if errorlevel 1 (echo Cloudflare login is required. Opening login...& call npx wrangler login || goto fail)
echo [5/5] Deploying Worker and public assets...
call npx wrangler deploy || goto fail
echo.
echo V57 Worker deploy command completed.
echo No D1 migration was added. Do NOT recreate or reset ahmed-ai-db.
echo Local Windows engines run separately: START_V57_LOCAL_ENGINE.cmd and START_V57_TUNNEL.cmd.
echo Configure LOCAL_ENGINE_URL and LOCAL_ENGINE_SECRET with SET_V57_BRIDGE_SECRETS.cmd before using OWNER HQ Engine Control.
echo Native export success depends on project files, codecs, export templates, SDKs and device-side tool versions.
echo.
pause
exit /b 0
:fail
echo.
echo DEPLOY FAILED. No database reset or automatic retry was performed.
echo Check Node.js 22.19+, npm, tests, Wrangler login and Cloudflare configuration.
echo.
pause
exit /b 1
