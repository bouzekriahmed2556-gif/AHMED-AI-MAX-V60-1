@echo off
setlocal EnableExtensions
cd /d "%~dp0"

echo ==================================================
echo AHMED AI MAX V40 INFINITY - SAFE VERIFY AND DEPLOY
echo ==================================================
echo.

where node >nul 2>&1
if errorlevel 1 goto missing_node

for /f "tokens=1,2 delims=v." %%A in ('node --version') do (
  set "NODE_MAJOR=%%A"
  set "NODE_MINOR=%%B"
)
if not defined NODE_MAJOR goto unsupported_node
if %NODE_MAJOR% LSS 22 goto unsupported_node
if %NODE_MAJOR% EQU 22 if %NODE_MINOR% LSS 19 goto unsupported_node

where npm >nul 2>&1
if errorlevel 1 goto missing_npm
if not exist "package-lock.json" goto missing_lock
if not exist "wrangler.toml" goto missing_wrangler_config

if not exist "node_modules" (
  echo [1/3] Installing dependencies...
  call npm ci
  if errorlevel 1 goto dependency_error
) else (
  echo [1/3] Dependencies already installed; skipping npm ci.
)

echo.
echo [2/3] Running the complete regression suite, including V40...
call npm test
if errorlevel 1 goto test_error

echo.
echo [3/3] Deploying to the Cloudflare Worker configured in wrangler.toml...
echo Make sure Wrangler is logged into the correct Cloudflare account.
call npx wrangler deploy
if errorlevel 1 goto deploy_error

echo.
echo SUCCESS: Wrangler completed the V40 deployment command.
echo Verify production sign-in, chat, uploads, and document exports.
echo.
pause
endlocal
exit /b 0

:missing_node
echo ERROR: Node.js is not installed or is not available in PATH.
goto failed

:unsupported_node
echo ERROR: V40 requires Node.js 22.19.0 or newer.
echo Current version:
node --version
goto failed

:missing_npm
echo ERROR: npm is not available in PATH. Reinstall Node.js with npm included.
goto failed

:missing_lock
echo ERROR: package-lock.json is missing. Extract the complete V40 ZIP again.
goto failed

:missing_wrangler_config
echo ERROR: wrangler.toml is missing. Extract the complete V40 ZIP again.
goto failed

:dependency_error
echo ERROR: npm ci failed. Read the npm error above; deployment was cancelled.
goto failed

:test_error
echo ERROR: The regression tests failed. Deployment was cancelled.
goto failed

:deploy_error
echo ERROR: Wrangler deployment failed. Read the error above.
goto failed

:failed
echo.
echo The script stopped safely. This window will remain open.
echo.
pause
endlocal
exit /b 1
