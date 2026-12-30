@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title AHMED AI MAX V57 - LOCAL ENGINE
where node >nul 2>nul || (echo Node.js is missing from PATH.& pause& exit /b 1)
for /f "tokens=1,2 delims=." %%a in ('node -p "process.versions.node"') do (set "NODE_MAJOR=%%a"&set "NODE_MINOR=%%b")
if not defined NODE_MAJOR (echo Could not detect Node.js version.& pause& exit /b 1)
if %NODE_MAJOR% LSS 22 (echo Node.js 22.19.0 or later is required.& node -v& pause& exit /b 1)
if %NODE_MAJOR% EQU 22 if %NODE_MINOR% LSS 19 (echo Node.js 22.19.0 or later is required.& node -v& pause& exit /b 1)
if not exist node_modules (echo Dependencies missing. Run npm ci first.& pause& exit /b 1)
echo Starting secure Local Engine on 127.0.0.1:8877...
node local-engine\server.mjs
if errorlevel 1 echo Local Engine stopped with an error.
pause
