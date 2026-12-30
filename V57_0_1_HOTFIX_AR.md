# AHMED AI MAX V57.0.1 — Bridge Hotfix

## معالجة الخطأ المبلغ عنه
- فحص حالة Local Runner عبر `/health` قبل بدء رفع أسرار Worker.
- عند عدم تشغيل Runner تظهر تعليمات محددة بدلاً من خطأ ENOENT خام.
- قراءة ملف السر بعد التحقق من أنه ملف عادي وليس رابطاً رمزياً.
- لا تنشئ أداة الإعداد سراً جديداً؛ Local Runner يبقى المصدر الوحيد للسر المشترك.
- دعم `AHMED_ENGINE_PORT` عند تغيير منفذ Runner.

## إصلاح إضافي
- تعريف مؤقت فحص المحركات محلياً داخل `probeExecutable` حتى لا يتسبب strict-mode في رفض فحص المحركات.

## الاختبارات
- اختبار Runner offline.
- اختبار Runner not-ready.
- اختبار secret file missing برسالة واضحة.
- اختبار قراءة سر صحيح.
- اختبار version probe فعلي باستخدام `process.execPath --version`.

لم يتم تعديل D1 أو مفاتيح مزودي الذكاء الاصطناعي أو إعدادات Cloudflare الحالية.
