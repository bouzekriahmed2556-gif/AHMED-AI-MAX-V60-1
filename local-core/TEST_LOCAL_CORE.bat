@echo off
chcp 65001 >nul
curl -s http://127.0.0.1:11435/health
echo.
pause
