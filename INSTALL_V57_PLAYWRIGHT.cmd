@echo off
setlocal EnableExtensions
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is missing.& pause& exit /b 1)
call npx playwright install chromium
if errorlevel 1 (echo Chromium install failed.& pause& exit /b 1)
echo Playwright Chromium installed.
pause
