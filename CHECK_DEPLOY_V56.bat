@echo off
setlocal EnableExtensions
cd /d "%~dp0"
if errorlevel 1 exit /b 1
where node >nul 2>nul || (echo Node.js missing.& exit /b 1)
call node --check public\app.js || exit /b 1
call node --check public\media-engine.js || exit /b 1
call node --check public\media-studio.js || exit /b 1
call node --check tools\verify-generated-project.mjs || exit /b 1
call node --check src\index.js || exit /b 1
call npm test
if errorlevel 1 exit /b 1
echo V56 local checks passed. Browser/native production tools may still require separate testing.
