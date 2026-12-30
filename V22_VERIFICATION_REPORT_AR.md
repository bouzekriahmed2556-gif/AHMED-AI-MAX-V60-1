# تقرير التحقق — AHMED AI MAX V22

## الفحوصات التي أُجريت على نسخة الملفات

- `node --check src/index.js` — PASS
- `node --check public/app.js` — PASS
- `node --check public/sw.js` — PASS
- `node --check runner-service/server.mjs` — PASS
- `npm test` — PASS:
  - `tests-smoke.mjs`
  - `tests-owner-hq.mjs`
  - `tests-v21.mjs`
  - `tests-v22.mjs`

الاختبارات تغطي مسارات الرجوع بين المزودات، طلب Gemini المتوافق، صور SambaNova، المصادقة، حماية D1، تشخيص HTTP، تنظيف المفاتيح من رسائل الأخطاء، وإعادة ترتيب المزود بعد اختبار ناجح.

## ما لم يتم اختباره من داخل بيئة البناء

لم تُستخدم مفاتيح API الحقيقية الموجودة في حساب Cloudflare الخاص بك، لذلك لم يتم إرسال استدعاءات حقيقية إلى Gemini أو NVIDIA أو SambaNova أو OpenRouter. اختبار الاتصال الحقيقي سيكون من OWNER HQ بعد النشر، وسيعرض سبب الخطأ من مزود الخدمة دون كشف السر.

تم تشغيل مجموعة الاختبارات هنا باستخدام Node.js 22.16.0، بينما أداة النشر تشترط Node.js 22.19 أو أحدث كما في الحزمة الأصلية.

## ما لم يتم تغييره

- لا توجد ملفات SQL جديدة ولا migrations.
- معرّف D1 الحالي محفوظ.
- خدمة Render Runner أُرفقت كمرجع دون تعديل أو نشر، وأُزيل ملف `.env` الإنتاجي من الحزمة.
- بوابة Netlify الحالية لا تحتاج إلى إعادة نشر لهذه الترقية.
- لا توجد مفاتيح API حقيقية داخل الحزمة.

- تمت إضافة اختبار لصيغة طلب NVIDIA (temperature/top_p/reasoning) وعنوان SambaNova الافتراضي وقابلية تجاوز العناوين.

- أعيد تشغيل مجموعة الاختبارات بعد آخر تعديل: `npm test` — PASS (smoke + OWNER HQ + V21 + V22).
- اجتازت ملفات JavaScript الأساسية فحص الصياغة `node --check`.
