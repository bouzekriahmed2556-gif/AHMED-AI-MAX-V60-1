@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ===============================================
echo AHMED AI MAX V28 - LOCAL NEURAL CORE
echo ===============================================
where ollama >nul 2>nul
if errorlevel 1 (
 echo Ollama is not installed. Install it from https://ollama.com/download/windows
 pause
 exit /b 1
)
ollama --version
 echo.
echo Checking model. First run may download about 2.5 GB...
ollama pull qwen3:4b
if errorlevel 1 (echo Model download failed.&pause&exit /b 1)
echo.
echo Creating AHMED AI MAX customized local model...
ollama create ahmed-ai-max:qwen3-4b -f Modelfile
if errorlevel 1 (echo Could not create custom model.&pause&exit /b 1)
echo.
echo Starting local bridge...
node server.mjs
pause
