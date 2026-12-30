# AHMED AI MAX V60.1 — Render Cloud Runner (Starter)

## ما الذي تضيفه هذه الحزمة فعلياً؟
- Render Blueprint لخدمة Docker الموجودة في `runner-service`.
- الخدمة الحالية تنفذ Python داخل E2B Sandbox جديدة لكل طلب، مع تعطيل الشبكة الصادرة داخل الـSandbox، وحدود حجم/وقت/تزامن ومصادقة Bearer.
- مسار `/health` يوضح جاهزية إعداد E2B والسر، ومسار `/run` يتطلب السر المشترك.
- لا يُكشف `E2B_API_KEY` أو `RUNNER_SHARED_SECRET` في ملفات المشروع أو واجهة المتصفح.

## حدود الخطة المجانية — مهمة جداً
- Render Free Web Service لديها 512MB RAM و750 ساعة خدمة مجانية مشتركة لكل Workspace شهرياً.
- تدخل الخدمة في sleep بعد 15 دقيقة بلا حركة، وقد يستغرق الاستيقاظ نحو دقيقة.
- لا يوجد persistent disk على الخطة المجانية، ونظام الملفات مؤقت.
- Background Workers وCron Jobs والأقراص الدائمة تتطلب compute مدفوعاً.
- E2B ليس مورداً مجانياً مضموناً ضمن Render؛ يلزم حساب E2B ومفتاح صالح، وقد يخضع لاستهلاك/فوترة مستقلة.
- لذلك هذه الخطة تصلح لاختبار API / Python Sandbox محدود، ولا تصلح لوعد المستخدمين بتصيير Blender أو تشغيل Godot/FreeCAD/FFmpeg بكميات إنتاجية.

## نشر Render الأول مرة
1. ارفع مجلد المشروع إلى مستودع Git خاص بك؛ لا ترفع `.env` أو أي مفاتيح.
2. في Render اختر New > Blueprint، واربط المستودع الذي يحتوي `render.yaml`.
3. راجع الخدمة `ahmed-ai-max-cloud-runner` واختر Free للتجربة.
4. أدخل `RUNNER_SHARED_SECRET` (عشوائي قوي 48+ حرفاً) و`E2B_API_KEY` في حقول الأسرار. لا تضعهما في Git.
5. نفّذ أول Deploy وانتظر نجاح `/health` وظهور `ready: true`.
6. انسخ عنوان `https://...onrender.com`.

## ربط Cloudflare Worker
في إعدادات Worker secrets أضف:
- `RUNNER_URL` = عنوان Render HTTPS دون `/run`.
- `RUNNER_SHARED_SECRET` = نفس السر الذي أدخلته في Render.

ثم أعد نشر Worker. لا تستخدم `wrangler secret bulk` بملف يحتوي مفاتيح أخرى؛ حدّث هذين السرّين فقط.

## الاختبار الحقيقي
- افتح `https://YOUR-SERVICE.onrender.com/health` وتحقق من `ok:true` و`ready:true`.
- من MAX Python Lab نفّذ `print(1 + 1)` وتأكد من ظهور `2`.
- نفّذ اختبار timeout محدوداً وتأكد من انتهاء المهمة بأمان.
- راجع Owner diagnostics للتأكد من `runnerHealth.ready:true`.

## لماذا لا ينشر زر DEPLOY المحلي خدمة Render وحده؟
Render يحتاج أن يكون المشروع في Git provider مربوطاً بحساب Render وأن تُنشأ خدمة Blueprint مرة أولى. الحزمة لا تملك صلاحية دخول حساب Render أو Git الخاص بك، ولا يجوز اختلاق service ID أو API token. بعد إنشاء الخدمة وربط المستودع يمكن تفعيل Auto-Deploy من Git، أما تحديث أسرار Render وCloudflare فيتطلب صلاحيات حسابك.

## ما الذي لم يُنفّذ بعد؟
هذه ليست بعد منصة Cloud Execution لكل محركات الاستوديو. الـRunner الحالي Python/E2B فقط. Blender وGodot وFreeCAD وOpenSCAD وFFmpeg وPlaywright ما زالت تحتاج صور Docker متخصصة، عزل لكل مهمة، تخزين ملفات دائم، طابور وظائف، حصص لكل مستخدم، وفحوص محرك فعلية. لا تعرضها كخدمات سحابية متاحة قبل بناء هذه الطبقة واختبارها. تشغيل هذه المحركات على Render Free غير مضمون وغير مناسب بسبب قيود الذاكرة والنوم والتخزين.
