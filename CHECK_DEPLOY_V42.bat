@echo off
title AHMED AI MAX V50 - ENVIRONMENT CHECK
cd /d "%~dp0"
echo Project folder: %CD%
echo.
where node
node -v
where npm
npm -v
echo.
if exist package-lock.json (echo package-lock.json: OK) else (echo ERROR: package-lock.json missing)
if exist wrangler.toml (echo wrangler.toml: OK) else (echo ERROR: wrangler.toml missing)
echo.
pause
