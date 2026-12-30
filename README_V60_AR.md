# AHMED AI MAX V60 — OMEGA GENESIS

## ما يتضمنه هذا الإصدار
- تحديث بصري متجاوب بألوان كحلية/تركوازية وأزرار وبطاقات أخف.
- توسيع MAX Atelier بعناصر تجميل إضافية قابلة للتجهيز محلياً.
- إخفاء بطاقات المصادر المرئية في المحادثة مع بقاء الاسترجاع الداخلي كما هو.
- الاحتفاظ بمسارات NVIDIA-first وGoogle retrieval وتسجيل الدخول والاشتراكات وبيانات D1.
- الاحتفاظ بـ V59 Outbound Local Agent وتشغيله تلقائياً على جهاز Windows الذي ثُبّت عليه.
- نشر بزر واحد عبر DEPLOY_V60.cmd: فحوص التوافق، تسجيل Cloudflare، التحقق من D1 الحالي، نشر Worker، التحقق من إصدار الصحة، وإعادة اتصال Local Agent.

## حدود مهمة
هذه الحزمة لا تحتوي على خوادم بناء سحابية معزولة لتشغيل Blender/Godot/FreeCAD/FFmpeg لكل مستخدم. الأدوات المحلية تظل مرتبطة بالجهاز الذي يعمل عليه Local Agent. تفعيل تنفيذ سحابي متعدد المستخدمين يتطلب إضافة runner pool آمن، تخزين ملفات معزول، quotas، مراقبة وتكلفة تشغيل؛ لم يتم الادعاء بتفعيلها في V60.

## النشر
شغّل `DEPLOY_V60.cmd` من مجلد الحزمة. لا تشغّل Deploy من نسخة قديمة بالتوازي. لا تحذف قاعدة D1 أو ملفات Local Agent.

## V60.1 Render Cloud Runner (starter)
- Added `render.yaml` Blueprint for the existing authenticated Docker/E2B Python sandbox runner.
- Added `V60_1_RENDER_CLOUD_DEPLOY_AR.md` with Render setup, secret wiring, validation, and free-tier constraints.
- This is a Python/E2B cloud runner integration starter, not cloud execution for every 3D/media engine. Blender/Godot/FreeCAD/OpenSCAD/FFmpeg/Playwright need dedicated isolated workers and additional compute/storage; do not advertise those cloud engines as ready yet.
- Render Free web services sleep after 15 idle minutes, have ephemeral storage and 512MB RAM; E2B usage may have separate costs. See the detailed report before enabling users.
