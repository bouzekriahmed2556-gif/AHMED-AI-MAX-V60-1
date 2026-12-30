# استكمال OWNER HQ وD1

النسخة الحالية من التطبيق تتوقع الجداول الإضافية التي تنشئها migrations `0002` إلى `0006`. نشر Worker وحده لا ينشئ تلك الجداول.

يستخدم `REPAIR_AND_DEPLOY_V22_1.bat` الترتيب التالي:
1. فحوص Node.js والـJavaScript والاختبارات المحلية.
2. `wrangler d1 export ahmed-ai-db --remote` لحفظ نسخة SQL محلية.
3. بعد موافقتك الصريحة بكتابة `YES`، يطبق الملفات:
   - `0002_max_workspace.sql`
   - `0003_max_orchestra.sql`
   - `0004_owner_hq.sql`
   - `0005_feature_rollouts.sql`
   - `0006_final_expansion.sql`
4. ينشر Worker `ahmed-ai` الحالي.

لا يشغّل `0001_initial.sql`، ولا يحذف أو يعدّل سجلات المستخدمين الحالية. الترحيلات الإضافية تستخدم `CREATE TABLE IF NOT EXISTS` و`CREATE INDEX IF NOT EXISTS` و`INSERT OR IGNORE` حتى يمكن تكرارها.

## عناصر أخرى لا تُصلحها ترحيلات D1 وحدها

### Render Runner
يحتاج Worker:
- `RUNNER_URL` (رابط خدمة Render الأساسي مع HTTPS)
- `RUNNER_SHARED_SECRET` (سر مشترك لا يقل عن 32 حرفاً)

ويحتاج Render:
- `RUNNER_SHARED_SECRET` مطابقاً تماماً لسر Worker
- `E2B_API_KEY`

صفحة صحة النظام تطلب `GET /health` من Render وتعرض `reachable` و`ready` وحقول الفحص المنطقية فقط. إذا كانت النسخة المجانية نائمة فقد يفشل الفحص الأول؛ انتظر استيقاظ Render ثم أعد الفحص.

### النسخ السحابي
يحتاج:
- R2 bucket binding باسم `BACKUP_BUCKET`
- `CF_D1_EXPORT_TOKEN` مع صلاحية D1 Export
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_D1_DATABASE_ID`

هذه الإعدادات اختيارية إذا لم تكن تريد النسخ السحابي الآن. لن ينشئها سكربت الترقية تلقائياً.
