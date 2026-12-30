@echo off
setlocal EnableExtensions
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is missing from PATH.& pause& exit /b 1)
echo Running offline V57 bridge regression tests...
node --check local-engine\server.mjs || goto fail
node --check src\index.js || goto fail
node --check tools\v57-bridge-config.mjs || goto fail
node --check tools\set-v57-bridge-secrets.mjs || goto fail
node tests-v57-local-engine.mjs || goto fail
node tests-v57-bridge-compat.mjs || goto fail
echo.
echo PASS: V57 bridge checks completed. No Cloudflare secrets were changed.
pause
exit /b 0
:fail
echo.
echo FAIL: Read the test error above. No Cloudflare secrets were changed.
pause
exit /b 1
