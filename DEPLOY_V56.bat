@echo off
setlocal EnableExtensions
 title AHMED AI MAX V56 OMEGA FACTORY - DEPLOY
cd /d "%~dp0"
if errorlevel 1 goto fail

echo.
echo ========================================================
echo AHMED AI MAX V56 OMEGA FACTORY - DEPLOY
echo ========================================================
echo.
where node >nul 2>nul
if errorlevel 1 (echo ERROR: Node.js is not installed or not in PATH.& goto fail)
for /f "tokens=1,2 delims=." %%a in ('node -p "process.versions.node"') do (set "NODE_MAJOR=%%a"&set "NODE_MINOR=%%b")
if not defined NODE_MAJOR (echo ERROR: Cannot read Node.js version.& node -v& goto fail)
if %NODE_MAJOR% LSS 22 (echo ERROR: Node.js 22.19.0 or newer is required.& node -v& goto fail)
if %NODE_MAJOR% EQU 22 if %NODE_MINOR% LSS 19 (echo ERROR: Node.js 22.19.0 or newer is required.& node -v& goto fail)

echo [1/5] Checking syntax and quality tools...
call node --check public\app.js || goto fail
call node --check public\media-engine.js || goto fail
call node --check public\media-studio.js || goto fail
call node --check tools\verify-generated-project.mjs || goto fail
call node --check src\index.js || goto fail
call node --check runner-service\server.mjs || goto fail

echo.
echo [2/5] Installing locked dependencies...
call npm ci || goto fail

echo.
echo [3/5] Running V21-V56 regression and acceptance tests...
call npm test || goto fail

echo.
echo [4/5] Checking Cloudflare authentication...
call npx wrangler whoami
if errorlevel 1 (echo Cloudflare login is required. Opening login...& call npx wrangler login || goto fail)

echo.
echo [5/5] Deploying Worker and public assets...
call npx wrangler deploy || goto fail

echo.
echo SUCCESS: Wrangler deploy command completed.
echo Verify /api/health, MAX MEDIA PRODUCTION, main chat and project generation.
echo Python Lab runner-service is deployed separately and is not rebuilt by this script.
echo V56 adds no D1 migration; do not recreate or reset your existing database.
echo Media render requires a supported browser and an open tab during export.
echo V56 adds optional OpenSCAD compilation tests when OpenSCAD is installed.
echo Native Unity/Godot builds are not included in the Worker deploy; use MAX project quality checks on the build machine.
echo.
pause
exit /b 0

:fail
echo.
echo DEPLOY FAILED. Read the error above. No automatic retries were made.
echo Check Node.js 22.19+, npm, tests, Wrangler login and Cloudflare configuration.
echo This window will remain open.
echo.
pause
exit /b 1
