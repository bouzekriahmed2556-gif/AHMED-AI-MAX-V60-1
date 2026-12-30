@echo off
setlocal
cd /d "%~dp0"
node --check public\app.js || exit /b 1
node --check src\index.js || exit /b 1
call npm test
