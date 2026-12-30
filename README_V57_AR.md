# AHMED AI MAX V57.0.5 — OMEGA INFINITY CONNECTOR

**V57 مبني مباشرة فوق V56 داخل مجلد المشروع نفسه.** لم يُنشأ مشروع بديل، ولم تُحذف اختبارات V21–V56، ولم تُضف Migration إلى D1، ولم تتغير أولوية NVIDIA أو مسار Google Search.

## ما أضافه V57

- **MAX LOCAL RUNNER:** خدمة تعمل على جهاز Windows وتستقبل مهاماً محددة بدلاً من تنفيذ أوامر نظام عامة.
- **MAX VIDEO ENGINE:** فحص الوسائط وتحويل/قص الفيديو والصوت عبر FFmpeg presets ثابتة.
- **MAX 3D / FILM ENGINE:** Render صورة PNG أو Animation إلى MP4 من ملفات Blender `.blend` ذات كاميرا نشطة، مع تعطيل auto-execution داخل ملف Blend.
- **MAX GAME ENGINE:** فحص/استيراد مشروع Godot وتصديره عند وجود Export Preset وقوالب التصدير المطلوبة.
- **MAX CAD ENGINE:** ترجمة OpenSCAD إلى STL/3MF وتصدير ملفات FreeCAD FCStd إلى STEP/STL/OBJ.
- **MAX WEB TEST ENGINE:** فحص موقع محلي عبر Playwright، ولقطة شاشة، واكتشاف أخطاء الصفحة والـConsole.
- **MAX BUILD & TEST:** تشغيل `npm run build` أو `npm test` من `package.json` بعد موافقة المالك.
- **CLOUDFLARE BRIDGE:** Worker يمرر الطلبات الموثقة إلى Local Runner عبر HTTPS Tunnel. لا تصل قيمة السر إلى المتصفح.
- **OWNER HQ:** صفحة MAX ENGINE CONTROL لعرض حالة المحركات وإرسال المهام ومتابعتها.

## 1. متطلبات الجهاز

- Node.js **22.19.0 أو أحدث**. Node 26 مناسب.
- npm.
- البرامج المحلية: FFmpeg وBlender وGodot وOpenSCAD وFreeCAD وcloudflared.
- Playwright Chromium لفحص المواقع.
- اتصال Cloudflare Tunnel أثناء استخدام المحركات من الموقع.

المسارات الافتراضية المعروفة في إعداد V57:

| المحرك | المسار الافتراضي |
|---|---|
| FFmpeg | `C:\Users\bouze\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.1-full_build\bin\ffmpeg.exe` |
| Blender | `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe` |
| Godot | `C:\Users\bouze\AppData\Local\Microsoft\WinGet\Packages\GodotEngine.GodotEngine_Microsoft.Winget.Source_8wekyb3d8bbwe\Godot_v4.8-stable_win64_console.exe` |
| OpenSCAD | `C:\Program Files\OpenSCAD\openscad.exe` |
| FreeCAD | `C:\Users\bouze\AppData\Local\Programs\FreeCAD 26.3\bin\freecadcmd.exe` |
| cloudflared | `C:\Program Files (x86)\cloudflared\cloudflared.exe` |

إذا تغيّر المسار، عيّن متغير البيئة المناسب قبل تشغيل Runner: `AHMED_FFMPEG_PATH`, `AHMED_BLENDER_PATH`, `AHMED_GODOT_PATH`, `AHMED_OPENSCAD_PATH`, `AHMED_FREECAD_PATH`, `AHMED_CLOUDFLARED_PATH`.

## 2. تثبيت V57 ونشر Worker

افتح CMD داخل مجلد `AHMED_AI_MAX_V57_OMEGA_INFINITY_CONNECTOR` (اسم مجلد المصدر داخل ملف ZIP):

```cmd
node -v
npm ci
npm test
npx wrangler deploy
```

أو استخدم `DEPLOY_V57.cmd` بعد تسجيل الدخول إلى Cloudflare. لا تنفذ أي Migration جديدة لقاعدة D1 بسبب V57.

لتثبيت Chromium لاختبار المواقع:

```cmd
npx playwright install chromium
```

أو شغّل `INSTALL_V57_PLAYWRIGHT.cmd`.

## إصلاح توافق Cloudflare Bridge (V57.0.1)

- تمت إضافة `fetch_redirect_error` إلى `compatibility_flags` لأن Worker يستخدم `redirect: "error"` لحماية ترويسة Bearer من التحويلات.
- احتفظ بوضع `redirect: "error"` ولا تحوله إلى `follow`. بعد تحديث الحزمة أعد نشر Worker باستخدام `npx wrangler deploy`.

## 3. تشغيل Local Runner وTunnel

1. افتح نافذة CMD وشغّل `START_V57_LOCAL_ENGINE.cmd` واتركها مفتوحة. ينشئ Runner مجلد العمل:
   `%USERPROFILE%\AHMED_AI_MAX_WORKSPACES`
2. افتح نافذة CMD ثانية وشغّل `START_V57_TUNNEL.cmd` واتركها مفتوحة. سيعرض Cloudflare رابط HTTPS مؤقتاً مثل `https://random-name.trycloudflare.com`.
3. شغّل `SET_V57_BRIDGE_SECRETS.cmd` والصق رابط HTTPS الذي ظهر في نافذة Tunnel.
4. تتحقق الأداة أولاً من أن `/health` و`/v1/engines` يصلان فعلياً إلى Local Runner وأن السر مقبول، ثم تحفظ السرّين داخل Cloudflare Worker: `LOCAL_ENGINE_URL` و`LOCAL_ENGINE_SECRET`. لا تطبع الأداة قيمة السر ولا تحدّث إعدادات Worker إذا ظهر رفض 401/403 أو كان الرابط يشير إلى خدمة أخرى.
5. انشر Worker:

```cmd
npx wrangler deploy
```

6. افتح AHMED AI MAX بحساب OWNER، ثم OWNER HQ ثم MAX ENGINE CONTROL، واضغط إعادة فحص المحركات.

**مهم:** روابط Quick Tunnel مؤقتة وتتغير عند إعادة تشغيل النفق. عند تغير الرابط أعد تشغيل `SET_V57_BRIDGE_SECRETS.cmd` ثم أعد النشر. إذا ظهر HTTP 403 في `/v1/engines` فافحص أن الرابط هو رابط النفق الحالي المباشر وأن Cloudflare Access/WAF أو أي وسيط لا يمنع المسار؛ إذا ظهر 401 فراجع تطابق السر بين Runner وWorker عبر أداة الإعداد دون كشفه. للحصول على رابط ثابت لاحقاً استخدم Named Tunnel مع hostname ثابت.

## 4. مكان المشاريع

ضع المشروع تحت:

```text
%USERPROFILE%\AHMED_AI_MAX_WORKSPACES\my-project
```

ثم اكتب `my-project` في خانة مجلد المشروع داخل MAX ENGINE CONTROL. تستطيع استخدام مجلدات فرعية مثل `games\my-game` أو `films\my-film`.

Runner يرفض المسارات المطلقة والخروج من مجلد العمل والروابط الرمزية. لا يمكنه العمل على أي ملف خارج مساحة العمل المحددة.

## 5. العمليات المدعومة حالياً

| العملية | المدخل | الناتج/الشرط |
|---|---|---|
| FFmpeg Probe | ملف فيديو أو صوت | معلومات JSON عن المسارات والترميز والمدة |
| FFmpeg Transcode/Trim | فيديو/صوت | MP4 أو WebM أو GIF أو WAV أو MP3 أو M4A؛ بداية القص من 0 إلى 86400 ثانية والمدة حتى 21600 ثانية |
| Blender Still Render | ملف `.blend` | PNG؛ يتطلب كاميرا نشطة ومشهد Render صالحاً |
| Blender Animation Render | ملف `.blend` | MP4/H.264؛ يرندر إطارات Timeline إلى فيديو؛ يتطلب كاميرا نشطة ووقتاً/موارد كافية |
| Godot Validate | `project.godot` | فحص Editor/Import Headless؛ لا يثبت جودة اللعب |
| Godot Export | مشروع + `export_presets.cfg` | APK/AAB/EXE وغيرها؛ يتطلب Export Templates وSDKs عند الحاجة |
| OpenSCAD Export | `.scad` | STL/3MF/OFF/AMF/DXF/CSG |
| FreeCAD Export | `.FCStd` | STEP/STP/STL/OBJ حسب الأجسام القابلة للتصدير |
| Playwright Check | عنوان localhost | تقرير HTTP وأخطاء الصفحة وصورة PNG |
| npm Build/Test | `package.json` | تشغيل `build` أو `test` المعرفة في scripts |

Playwright يسمح افتراضياً بـ `localhost` و`127.0.0.1` فقط، ويحجب طلبات الصفحات إلى نطاقات أخرى. لإضافة نطاق موثوق، اضبط `AHMED_PLAYWRIGHT_ALLOWED_HOSTS` بقائمة مفصولة بفواصل قبل تشغيل Runner.

## 6. الأمان

- Local Runner يستمع افتراضياً على `127.0.0.1:8877` فقط.
- Cloudflare Worker يسمح بمسارات Engine لحساب OWNER فقط.
- الاتصال بين Worker وRunner يستخدم `LOCAL_ENGINE_SECRET` في ترويسة Bearer؛ السر لا يُرسل إلى كود الواجهة.
- لا توجد واجهة `shell.exec` أو تنفيذ أوامر عشوائية. توجد قائمة عمليات مغلقة ومحددة.
- جميع ملفات المشروع والمدخلات/المخرجات مقيدة داخل `AHMED_AI_MAX_WORKSPACES`.
- مهام Godot وPlaywright وnpm وFreeCAD تتطلب علامة موافقة صريحة بعد مراجعة المشروع؛ تشغيلها قد ينفذ كوداً أو إضافات كتبتها أطراف أخرى.
- العمليات محدودة بمهلة 10 دقائق وبقائمة انتظار محدودة، ولا يتم تمرير مفاتيح API أو أسرار Runner إلى البرامج الخارجية.
- لا تضع مفاتيح API أو ملفات `.env` داخل مجلدات المشروع التي تشغلها. أوقف Runner وTunnel عند الانتهاء من العمل.
- لإيقاف الجسر: أغلق نافذة Runner ونافذة Tunnel، أو أزل `LOCAL_ENGINE_URL` و`LOCAL_ENGINE_SECRET` من Worker.

## 7. حدود يجب معرفتها

- الموقع المستضاف لا يستطيع تشغيل Blender/Godot/FFmpeg على جهازك من تلقاء نفسه؛ يجب أن يكون الكمبيوتر قيد التشغيل مع Runner وTunnel.
- وجود البرنامج لا يعني نجاح كل عملية. حالة المحرك تعرض نتيجة اكتشاف النسخة، أما الوظيفة فلا تُعلن نجاحاً إلا بعد خروج العملية بكود نجاح.
- Godot APK قد يحتاج Android SDK/JDK وExport Templates وKeystore وPreset صالحاً؛ V57 لا ينشئ هذه المتطلبات تلقائياً ولا يوقع APK باسمك. Unity غير مربوط بمحرك محلي في V57 لأن مسار Unity لم يكن ضمن محركات الجهاز المعتمدة.
- Blender Render يشغّل ملف Blend جاهزاً؛ يمكن رندر صورة PNG أو Animation MP4/H.264 من Timeline بدقة 1080p. لا ينشئ فيلماً سينمائياً كاملاً تلقائياً من وصف نصي.
- FFmpeg يتعامل مع ملفات الوسائط الموجودة ولا يولد ممثلين أو مشاهد حية؛ إنتاج فيلم كامل يحتاج أصولاً ومشاهد ومونتاجاً.
- OpenSCAD/FreeCAD exports لا تجعل النموذج صالحاً صناعياً تلقائياً. يلزم فحص هندسي للسماكات والأبعاد والمواد وقيود التصنيع.
- Playwright فحص متصفح آلي أولي؛ ليس ضماناً للتوافق مع جميع الأجهزة أو خلو التطبيق من كل الأخطاء.
- Windows Engine binaries وTunnel لم يتم تشغيلها من بيئة البناء الحالية؛ يجب تنفيذ اختبارها على جهاز Windows.

## 8. ملفات V57 الجديدة

- `local-engine/server.mjs` — Windows Local Engine Runner.
- `tools/set-v57-bridge-secrets.mjs` — ربط أسرار Worker دون طباعتها.
- `START_V57_LOCAL_ENGINE.cmd` / `START_V57_TUNNEL.cmd` — تشغيل الجهاز والنفق.
- `SET_V57_BRIDGE_SECRETS.cmd` — ربط النفق بحساب Cloudflare.
- `INSTALL_V57_PLAYWRIGHT.cmd` — تثبيت Chromium.
- `CHECK_V57_LOCAL_ENGINE.cmd` — فحص Health محلي.
- `tests-v57-local-engine.mjs` — اختبارات حواجز المسارات وقواعد المهام.

**V57 لا يضيف أي D1 migration ولا يمس ترتيب NVIDIA/Google Search أو مفاتيح مزودات الذكاء الموجودة.**

## إصلاح سريع لمشكلة Bridge setup failed / ENOENT

في تحديث V57.0.1 تتحقق أداة الربط أولاً من أن Local Runner يعمل على `127.0.0.1:8877`، ثم تقرأ السر الذي أنشأه Runner. إذا ظهر أن الملف غير موجود، فالمعنى أن Runner لم يبدأ بنجاح بعد؛ لا تنشئ السر يدوياً.

1. اترك نافذة Tunnel مفتوحة كما هي.
2. افتح نافذة CMD أخرى داخل مجلد المشروع وشغّل `START_V57_LOCAL_ENGINE.cmd`.
3. انتظر ظهور `AHMED AI MAX V57 local engine listening on http://127.0.0.1:8877`.
4. تحقق من أن `%APPDATA%\\AHMED AI MAX\\local-engine.secret` ظهر تلقائياً.
5. أعد تشغيل `SET_V57_BRIDGE_SECRETS.cmd` والصق رابط Tunnel نفسه.

إذا لم تظهر رسالة `listening`، اقرأ رسالة الخطأ في نافذة Runner أولاً. الأسباب الشائعة: لم يتم تشغيل `npm ci`، أو أن Node.js أقل من 22.19.0، أو أن المنفذ 8877 مستخدم من عملية أخرى.

كما أصلح V57.0.1 متغير المؤقت في فحص إصدارات المحركات، الذي كان يمنع فحص قائمة المحركات من الاكتمال في بعض الحالات.


## تحسين تشخيص الجسر في V57.0.5

أصبحت أداة إعداد الجسر تميّز الآن أخطاء DNS (`ENOTFOUND`)، ومشكلات الاتصال (`ECONNREFUSED`)، والمهلة (`ETIMEDOUT`)، ومشكلات TLS، وتحويلات HTTP (3xx). لا تتبع الأداة التحويلات تلقائياً ولا تطبع مسار التحويل أو Query String. كما تتحقق من أن المنفذ المحلي يشغّل خدمة V57 الصحيحة قبل قراءة السر. عند فشل الفحص لا تتغير أسرار Worker ولا تُطلب عملية Deploy.


## فحص الجسر دون اتصال (V57.0.5)

يمكنك تشغيل `CHECK_V57_BRIDGE.cmd` لفحص منطق Local Runner والجسر محلياً دون الاتصال بـ Cloudflare ودون تغيير أي Secret. أما اختبار Tunnel الحي فيتم عبر `SET_V57_BRIDGE_SECRETS.cmd`؛ إذا فشل سيظهر رمز النقل مثل `ENOTFOUND` أو `ETIMEDOUT` أو حالة HTTP/Redirect، ولن تُحفظ أسرار Worker.


## V57.0.5 — استعادة Quick Tunnel

- إذا رأيت Cloudflare `HTTP 530 / Error 1033` فهذا يعني أن DNS قد يكون موجوداً لكن جلسة Tunnel النشطة غير موجودة لهذا الاسم؛ شغّل `START_V57_TUNNEL.cmd` وانسخ hostname الجديد من نافذته.
- عنوان Quick Tunnel مؤقت وقد يتغير عند إعادة التشغيل. بعد كل عنوان جديد نفّذ `SET_V57_BRIDGE_SECRETS.cmd` واترك النافذة مفتوحة.
- `GET /` على Local Engine ليس اختبار صحة وقد يعيد `401 Unauthorized` عمداً. استخدم `CHECK_V57_LOCAL_ENGINE.cmd` أو المسار `/health`.
- لفحص تشخيصي لا يغيّر أي إعداد، شغّل `DIAGNOSE_V57_CONNECTOR.cmd`.
- راجع `V57_0_5_REPAIR_REPORT_AR.md` للتغييرات وحدود الاختبار.
