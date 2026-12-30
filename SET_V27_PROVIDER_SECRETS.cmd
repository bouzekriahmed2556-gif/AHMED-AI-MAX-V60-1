@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title AHMED AI MAX - Provider Secrets Setup
echo =====================================================
echo AHMED AI MAX - SECURE PROVIDER SECRET SETUP
echo =====================================================
echo.
echo This will ask Wrangler to securely enter each API key.
echo Keys are NOT written to wrangler.toml or this script.
echo Skip any provider you do not have a key for.
echo GEMINI_API_KEY is used for Google Search Grounding only in V52; NVIDIA generates user-facing answers.
echo.
call :put GEMINI_API_KEY
if errorlevel 1 goto :fail
call :put NVIDIA_API_KEY
if errorlevel 1 goto :fail
call :put SAMBANOVA_API_KEY
if errorlevel 1 goto :fail
call :put OPENROUTER_API_KEY
if errorlevel 1 goto :fail
echo.
echo [DONE] Requested secrets have been submitted to the existing Worker environment.
echo Verify them with: npx wrangler secret list
echo Then deploy the Worker if it is not already deployed.
pause
exit /b 0
:put
echo.
echo Add %~1 ?
set "ADD_SECRET="
set /p ADD_SECRET=Type Y to add, or press Enter to skip: 
if /I not "%ADD_SECRET%"=="Y" exit /b 0
call npx wrangler secret put %~1
if errorlevel 1 exit /b 1
exit /b 0
:fail
echo [ERROR] Wrangler could not store a secret. Check your Cloudflare login and try again.
pause
exit /b 1
