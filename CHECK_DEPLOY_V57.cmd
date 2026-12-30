@echo off
setlocal EnableExtensions
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js missing.& exit /b 1)
call node --check src\index.js || goto fail
call node --check public\app.js || goto fail
call node --check local-engine\server.mjs || goto fail
call node --check tools\set-v57-bridge-secrets.mjs || goto fail
call node --check tools\verify-generated-project.mjs || goto fail
call npm test
if errorlevel 1 goto fail
echo V57 project tests passed. Windows engine binaries and Cloudflare Tunnel must be verified on the target PC.
pause
exit /b 0
:fail
echo V57 checks failed. Read the error above.
pause
exit /b 1
