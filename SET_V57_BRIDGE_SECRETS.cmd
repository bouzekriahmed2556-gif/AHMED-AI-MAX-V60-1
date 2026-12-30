@echo off
setlocal EnableExtensions
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is missing.& pause& exit /b 1)
for /f "tokens=1,2 delims=." %%a in ('node -p "process.versions.node"') do (set "NODE_MAJOR=%%a"&set "NODE_MINOR=%%b")
if not defined NODE_MAJOR (echo Could not detect Node.js version.& pause& exit /b 1)
if %NODE_MAJOR% LSS 22 (echo Node.js 22.19.0 or later is required.& node -v& pause& exit /b 1)
if %NODE_MAJOR% EQU 22 if %NODE_MINOR% LSS 19 (echo Node.js 22.19.0 or later is required.& node -v& pause& exit /b 1)
node tools\set-v57-bridge-secrets.mjs
if errorlevel 1 (echo Bridge secrets were not saved.& pause& exit /b 1)
echo.
echo Next: npx wrangler deploy
pause
