# تقرير إصلاح AHMED AI MAX V57.0.5 — Quick Tunnel Recovery

## سبب المشكلة الذي أثبتته السجلات

- DNS العام كان يحل اسم `dock-feel-waters-camcorder.trycloudflare.com` إلى عناوين Cloudflare.
- اتصال HTTPS وصل إلى Cloudflare بنجاح، لكنه أعاد `HTTP 530` وصفحة `Cloudflare Tunnel error` مع `Error 1033`.
- هذا ليس خطأ من قاعدة D1 أو صلاحية OWNER أو Local Engine؛ معناه أن Cloudflare لم يجد جلسة Tunnel نشطة مرتبطة باسم النطاق المختبَر. وجود سجل DNS وحده لا يثبت استمرار جلسة Quick Tunnel.
- طلب `GET /` إلى Local Engine أعاد `401 Unauthorized` لأن المسار الجذري ليس health endpoint وهو خاضع للمصادقة؛ الفحص العام الصحيح هو `/health`، أما `/v1/engines` فيتطلب Bearer secret.

## تغييرات V57.0.5

1. أداة إعداد الجسر تتعرف الآن على صفحة Cloudflare `HTTP 530 / Error 1033` وتعرض إصلاحاً محدداً: تشغيل Tunnel الحالي، نسخ عنوان Quick Tunnel الجديد، وترك نافذته مفتوحة. لا تطبع صفحة HTML أو أي بيانات غير موثوقة.
2. `START_V57_TUNNEL.cmd` يتحقق أولاً من أن `/health` يعود من خدمة V57 نفسها وأنها جاهزة، ثم يبحث عن cloudflared عبر متغير `AHMED_CLOUDFLARED_PATH` أو المسار الافتراضي أو PATH.
3. أضيف تنبيه صريح بأن Quick Tunnel قد ينشئ hostname مختلفاً عند كل تشغيل، وأن الأسرار يجب تحديثها بعد كل عنوان جديد عبر أداة التحقق.
4. `CHECK_V57_LOCAL_ENGINE.cmd` أصبح يتحقق من هوية الخدمة وحالة الجاهزية بدلاً من قبول أي استجابة HTTP.
5. أضيف `DIAGNOSE_V57_CONNECTOR.cmd` كفحص قراءة فقط لنسخة Node وصحة Local Engine وعمليات cloudflared؛ لا يغيّر الأسرار أو قاعدة البيانات أو عمليات التشغيل.
6. أضيفت اختبارات تغطي Error 1033 وCloudflare 530 غير المصنف.

## ما لم يتغير

- لا تغييرات على D1 أو migrations أو بيانات المستخدمين.
- لا تغييرات على Owner identity guard أو صلاحيات المستخدمين.
- لا تغييرات على API keys أو ترتيب مزودات الذكاء أو Google Search/NVIDIA routing.
- لا Deploy تلقائي ولا تدوير للأسرار ولا إيقاف للعمليات.
- لا حذف للميزات أو اختبارات V21–V57.

## التحقق في بيئة البناء

- `node --check` لملفات Worker وLocal Engine وأدوات الجسر: يجب أن ينجح.
- اختبارات V57 Local Engine وBridge compatibility: تم تشغيلها منفردة.
- بيئة البناء الحالية Node.js 22.16.0، وهي أقل من حد تشغيل Local Engine المعلن في المشروع (22.19.0). لا يمكن من هنا اختبار cloudflared على Windows أو جلسة Tunnel الخاصة بالجهاز أو نشر Worker الحقيقي.
- التشغيل المحلي الكامل لـ `npm test` لم ينته خلال مهلة البيئة؛ لذلك لا أصف مجموعة الانحدار الكاملة بأنها ناجحة في هذه الجولة.

## تسلسل التشغيل المصحح على Windows

1. استخرج الحزمة الجديدة في مجلد مستقل.
2. شغّل `START_V57_LOCAL_ENGINE.cmd` واتركه مفتوحاً.
3. شغّل `CHECK_V57_LOCAL_ENGINE.cmd` وتأكد من `PASS`. لا تختبر `/`؛ ظهور `Unauthorized` على `/` متوقع.
4. شغّل `START_V57_TUNNEL.cmd` واتركه مفتوحاً، وانسخ عنوان `trycloudflare.com` الذي يظهر في نفس النافذة.
5. شغّل `SET_V57_BRIDGE_SECRETS.cmd` وأدخل الرابط الجديد. الأداة تختبر `/health` و`/v1/engines` قبل أي تعديل للأسرار؛ إذا ظهر خطأ تتوقف ولا تغيّر الأسرار.
6. بعد نجاح التحقق وحفظ الأسرار، انشر Worker مرة واحدة عند الحاجة عبر `npx wrangler deploy`. لا تعِد إنشاء D1 ولا تشغّل migrations.
7. في كل مرة تغلق فيها Quick Tunnel وتفتحه من جديد، استخدم الرابط الجديد وأعد إعداد `LOCAL_ENGINE_URL`؛ لا تعتمد على رابط جلسة قديمة.
