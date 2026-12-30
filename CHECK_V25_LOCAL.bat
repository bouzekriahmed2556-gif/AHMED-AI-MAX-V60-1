@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title AHMED AI MAX V25 - LOCAL VERIFICATION

echo =====================================================
echo AHMED AI MAX V25 - LOCAL VERIFICATION
echo This script NEVER deploys to Cloudflare and does not edit D1.
echo =====================================================
echo.
where node >nul 2>nul
if errorlevel 1 (echo [ERROR] Install Node.js 22.19 or newer.& pause & exit /b 1)
for /f "tokens=1,2,3 delims=." %%a in ('node -p "process.versions.node"') do (
  if %%a LSS 22 (echo [ERROR] Node.js 22.19 or newer is required. Current: %%a.%%b.%%c.& pause & exit /b 1)
  if %%a EQU 22 if %%b LSS 19 (echo [ERROR] Node.js 22.19 or newer is required. Current: %%a.%%b.%%c.& pause & exit /b 1)
)
echo [1/5] Worker syntax...
node --check src\index.js || goto :failed
echo [2/5] Application syntax...
node --check public\app.js || goto :failed
echo [3/5] 3D avatar module syntax...
node --check public\avatar-3d.js || goto :failed
echo [4/5] Update manager syntax...
node --check public\update-manager.js || goto :failed
echo [5/5] All regression tests...
call npm test || goto :failed

echo.
echo [PASS] Local verification completed.
echo No Cloudflare deployment, D1 migration, or Runner change was performed.
echo This does not verify production AI keys or real iPhone/Android autoplay.
pause
exit /b 0
:failed
echo.
echo [FAIL] Verification stopped. Do not deploy this candidate.
pause
exit /b 1
