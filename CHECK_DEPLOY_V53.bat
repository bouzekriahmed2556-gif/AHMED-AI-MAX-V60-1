@echo off
title AHMED AI MAX V53 - ENVIRONMENT CHECK
cd /d "%~dp0"
echo Project folder: %CD%
echo.
where node
node -v
where npm
npm -v
echo.
if exist package.json (echo package.json: OK) else (echo ERROR: package.json missing)
if exist package-lock.json (echo package-lock.json: OK) else (echo ERROR: package-lock.json missing)
if exist wrangler.toml (echo wrangler.toml: OK) else (echo ERROR: wrangler.toml missing)
if exist public\app.js (echo main application: OK) else (echo ERROR: public\app.js missing)
if exist src\index.js (echo Worker API: OK) else (echo ERROR: src\index.js missing)
if exist tests-v51-omega-evolution.mjs (echo V51-to-V53 evolution acceptance tests: OK) else (echo ERROR: V53 tests missing)
if exist tests-v51-1-forge-stream-recovery.mjs (echo V51.1 Forge recovery tests: OK) else (echo ERROR: V51.1 Forge recovery tests missing)
if exist README_V53_AR.md (echo V53 guide: OK) else (echo ERROR: V53 guide missing)
if exist tests-v52-chat-transport-diagnostics.mjs (echo V52 transport regression test: OK) else (echo ERROR: V52 transport regression test missing)
if exist tests-v53-creative-universe.mjs (echo V53 Creative Universe acceptance test: OK) else (echo ERROR: V53 Creative Universe acceptance test missing)
echo.
echo Required deployment runtime: Node.js 22.19.0 or newer.
echo This script does not test provider secrets or deploy the Worker.
echo.
pause
