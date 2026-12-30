# خدمة AHMED AI MAX Runner — دليل V42

هذه الخدمة منفصلة عن Cloudflare Worker. لا تشغّل كود المستخدم داخل خادم التطبيق. كل طلب ينشئ E2B Sandbox مؤقتة ويوقف الاتصال الصادر بالإنترنت.

## المتطلبات
- Docker Engine أو مضيف Node.js متوافق مع إصدار الحزمة.
- حساب E2B ومفتاح `E2B_API_KEY`.
- سر عشوائي قوي باسم `RUNNER_SHARED_SECRET` بطول 32 حرفاً على الأقل.
- عنوان HTTPS عام لخدمة Runner. استخدم reverse proxy/TLS أو خدمة استضافة توفر HTTPS.

## النشر

من مجلد `runner-service`:

```bash
docker build -t ahmed-ai-max-runner:42.0.0 .
docker run -d --restart unless-stopped --name ahmed-ai-max-runner \
  -p 127.0.0.1:8788:8788 \
  -e PORT=8788 \
  -e E2B_API_KEY='YOUR_E2B_KEY' \
  -e RUNNER_SHARED_SECRET='YOUR_LONG_RANDOM_SECRET' \
  ahmed-ai-max-runner:42.0.0
```

استخدم مدير أسرار المضيف بدلاً من وضع الأسرار في shell history عند الإمكان. لا تضع `RUNNER_URL` في المتصفح.

## Cloudflare Worker Secrets

أضف:
- `RUNNER_URL` = عنوان HTTPS لخدمة Runner.
- `RUNNER_SHARED_SECRET` = نفس السر الموجود في بيئة Runner.

وفي بيئة Runner:
- `E2B_API_KEY`.
- `RUNNER_SHARED_SECRET` نفسه.
- `PORT` إذا لزم.

## نقاط الخدمة والحدود
- `GET /health`: يبين وجود المفتاح والسر وطول السر؛ لا يثبت أن E2B API key صالح حتى يتم تنفيذ عملية فعلية.
- `POST /run`: يتطلب `Authorization: Bearer <RUNNER_SHARED_SECRET>` ويدعم Python فقط.
- جسم الطلب: حتى 512KB.
- كود Python: حتى 48KB.
- مهلة التنفيذ: 1–60 ثانية، مع مهلة Sandbox خارجية 80 ثانية.
- أربع عمليات متزامنة لكل نسخة Runner.
- عشرة طلبات في الدقيقة لكل IP لكل نسخة.
- حتى ستة مخرجات PNG/JPEG/PDF، 4MB لكل مخرج و8MB إجمالاً.
- Sandbox جديدة ومؤقتة لكل طلب؛ الاتصال الصادر بالإنترنت معطل، وتُقتل بعد انتهاء الطلب.

حدود معدل الطلبات والعمليات النشطة في الذاكرة محلية لكل نسخة. عند تشغيل عدة نسخ، استخدم محدد معدل مشتركاً أو بوابة API مركزية.

## اختبار ما بعد النشر
1. افتح `/health` وتأكد من `ready: true`، مع العلم أنه فحص إعداد أولي فقط.
2. جرّب من MAX Python Lab الكود `print(1 + 1)`.
3. جرّب كوداً يتجاوز المهلة للتأكد من انتهاء آمن.
4. جرّب مخرجات صورة أو PDF صغيرة.
5. راقب سجلات المضيف وE2B والحدود المالية قبل فتح الخدمة على نطاق واسع.

لا يوجد وصول إلى ملفات المستخدم المحلية أو جهازه. لا تعتمد على حفظ الملفات داخل Sandbox بعد انتهاء الطلب؛ فقط المخرجات المحددة تعاد ضمن حدود الحجم. لا ترسل الأسرار أو الشيفرات التي لا تملك حق تشغيلها.
