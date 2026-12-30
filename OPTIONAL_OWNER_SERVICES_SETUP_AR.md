# متطلبات الخدمات الاختيارية داخل OWNER HQ

## Render Runner (MAX CODE LAB وMAX MISSION)

لوحة Render المفتوحة للمشروع تعرض الخدمة:
`https://ahmed-ai-max-runner-21-0-0.onrender.com`

في Cloudflare Worker يجب أن يكون `RUNNER_URL` هو رابط الخدمة الأساسي أعلاه (لا تضف `/run` أو `/health`)، ويجب أن يكون `RUNNER_SHARED_SECRET` بطول 32 حرفاً على الأقل. في Render Environment يجب أن يوجد:
- `RUNNER_SHARED_SECRET`: نفس قيمة Worker بالضبط.
- `E2B_API_KEY`: مفتاح E2B فعال.

بعد حفظ الإعدادات أعد نشر/Restart خدمة Render عند تغيير متغيرات Render، ثم أعد فحص OWNER HQ → صحة النظام. لا تضع السر في ملف ZIP أو الدردشة.

## النسخ السحابي (R2)

النسخ لا يعمل بمجرد وجود جدول `backup_runs`. يحتاج إلى bucket وربط وسر D1 Export:
1. أنشئ bucket خاصاً عبر `npx wrangler r2 bucket create ahmed-ai-max-backups` أو من Cloudflare R2 Dashboard.
2. أضف في `wrangler.toml`:
   ```
   [[r2_buckets]]
   binding = "BACKUP_BUCKET"
   bucket_name = "ahmed-ai-max-backups"
   ```
3. أنشئ Cloudflare API token بصلاحية Account → D1 → Edit (لعملية تصدير D1).
4. من مجلد المشروع شغّل `npx wrangler secret put CF_D1_EXPORT_TOKEN` وأدخل الرمز في الطرفية؛ لا تحفظه في ملف.
5. تأكد أن `CLOUDFLARE_ACCOUNT_ID` و`CLOUDFLARE_D1_DATABASE_ID` صحيحان، ثم انشر Worker مجدداً.
6. من OWNER HQ → النسخ والاسترجاع شغّل نسخة يدوية تجريبية وتأكد من ظهور `success`.

هذه إعدادات اختيارية؛ لا يشغّل سكربت V22.1 إنشاء R2 أو تغيير سر Runner تلقائياً.
