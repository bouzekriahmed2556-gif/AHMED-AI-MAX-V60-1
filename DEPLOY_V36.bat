@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
echo ===============================================
echo AHMED AI MAX V36 - COMPANY EDITION
echo ===============================================
where node >nul 2>nul || (echo Node.js غير مثبت.& pause & exit /b 1)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=19)?0:1)"
if errorlevel 1 (echo يتطلب المشروع Node.js 22.19 أو أحدث.& pause & exit /b 1)
call npm install
if errorlevel 1 (echo فشل تثبيت الحزم.& pause & exit /b 1)
echo.
echo [1/3] تشغيل جميع اختبارات المشروع...
call npm test
if errorlevel 1 (echo فشلت الاختبارات. تم إيقاف النشر.& pause & exit /b 1)
echo.
echo [2/3] يجب تطبيق ترحيل قاعدة البيانات V36 مرة واحدة.
echo تأكد أن قاعدة D1 الصحيحة مربوطة في wrangler.toml.
set /p MIGRATE=تطبيق ترحيل V36 على قاعدة D1 البعيدة؟ (Y/N):
if /I not "%MIGRATE%"=="Y" (echo تم إيقاف النشر دون تغيير قاعدة البيانات.& pause & exit /b 1)
call npx wrangler d1 execute ahmed-ai-db --remote --file=./migrations/0010_v36_company_indexes.sql
if errorlevel 1 (echo فشل ترحيل D1. لم يتم النشر.& pause & exit /b 1)
echo.
echo [3/3] نشر Worker والواجهة...
call npx wrangler deploy
if errorlevel 1 (echo فشل النشر. راجع رسالة Wrangler.& pause & exit /b 1)
echo.
echo تم نشر V36 بنجاح حسب نتيجة Wrangler.
pause
