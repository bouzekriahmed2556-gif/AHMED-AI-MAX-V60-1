# تقرير إصلاح V57.0.3 — OWNER HQ / Local Engine Bridge

التاريخ: 30 ديسمبر 2026

## التشخيص المستند إلى السجلات والكود

- `/api/owner/overview` أعاد HTTP 200، بينما `/api/owner/engines` أعاد HTTP 403.
- كلا المسارين يقعان خلف فحص OWNER نفسه؛ لذلك نجاح overview يثبت أن فحص OWNER العام مرّ لهذا الطلب.
- بعد فحص الهوية، مسار engines يتصل بعنوان `LOCAL_ENGINE_URL` عبر `callLocalEngine`.
- Local Runner الموجود في هذه الحزمة يعيد HTTP 401 عند فشل Bearer secret، ولا يعرّف HTTP 403 لمسار `/v1/engines`. لذلك HTTP 403 المسجل لا يطابق رفض المصادقة داخل Runner نفسه، ويرجّح رفضاً من Tunnel/Access أو وسيط أمامه أو عنوان وجهة مختلف.
- لا يمكن الجزم باسم الطبقة الوسيطة من سجل Worker وحده؛ فحص Tunnel المباشر مطلوب لتحديدها.

## التعديلات

1. فصل رد upstream غير الناجح عن صلاحية OWNER. أصبحت الاستجابة تعرض `upstreamStatus` ورمزاً آمناً: 401 لعدم تطابق السر، 403 لرفض Tunnel/Access، و404 لوجهة غير صحيحة.
2. أداة `SET_V57_BRIDGE_SECRETS.cmd` تفحص `/health` وتتحقق من هوية Local Runner ثم تفحص `/v1/engines` بالمفتاح المحلي قبل تغيير أسرار Worker.
3. عند رفض 401/403 أو عدم تطابق الوجهة، تتوقف الأداة ولا ترفع أي سر ولا تطبع قيمته.
4. بقيت مسارات OWNER محمية؛ لا يسمح للمدير أو المستخدم العادي بتشغيل محركات الجهاز.
5. لم تتغير D1 أو migrations أو مفاتيح المزودات أو ترتيب NVIDIA/Google Search.

## التحقق

- `node --check` لملفات Worker والواجهة والجسر والاختبارات: PASS.
- `node tests-owner-hq.mjs`: PASS.
- `node tests-v57-local-engine.mjs`: PASS.
- `node tests-v57-bridge-compat.mjs`: PASS.
- `npm test` (مجموعة V21–V57 كاملة): PASS.

## ملاحظات النشر

- لم يتم الاتصال بحساب Cloudflare أو نشر Worker من بيئة البناء.
- بيئة البناء كانت Node.js 22.16.0؛ ملف النشر يشترط Node.js 22.19.0 أو أحدث.
- لا توجد migration جديدة ولا حاجة لإعادة إنشاء D1.
- بعد نسخ النسخة إلى Windows، شغّل Runner وTunnel ثم `SET_V57_BRIDGE_SECRETS.cmd`. إذا اجتاز الفحص، نفّذ `npx wrangler deploy`.
