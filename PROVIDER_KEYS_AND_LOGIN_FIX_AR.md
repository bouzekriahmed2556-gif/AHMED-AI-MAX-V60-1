# V27.0.1 — ترتيب المزوّدات وإصلاح تشخيص تسجيل الدخول

## ترتيب الأولوية الافتراضي
1. Gemini
2. NVIDIA
3. SambaNova
4. OpenRouter
5. Cloudflare Workers AI (احتياطي أخير)

تم إخراج Groq وCerebras من ترتيب التوجيه الافتراضي فقط. لا يوجد تكامل xAI Grok في المشروع. Groq خدمة مختلفة عن Grok؛ لم نضف xAI ولم نضع أي مفتاح مدفوع.

## أسماء الأسرار المطلوبة (لا توجد مفاتيح حقيقية داخل ZIP)
- `GEMINI_API_KEY`
- `NVIDIA_API_KEY`
- `SAMBANOVA_API_KEY`
- `OPENROUTER_API_KEY`

Cloudflare Workers AI يستخدم ربط `AI` ولا يحتاج API key منفصلاً. لا تُنشئ أسرار Groq/Cerebras ما دمت لا تريد تفعيلهما. أدخل كل مفتاح بنفسك عبر `npx wrangler secret put SECRET_NAME` من مجلد المشروع. لا تضع المفتاح في wrangler.toml أو ترسله في المحادثة.

## تشخيص FAILED TO FETCH
بعد النشر افتح `https://رابط-worker-الخاص-بك/api/health`. يجب أن ترى JSON فيه `ok: true`.
- إذا تعذر فتح الرابط أو لم يظهر `ok:true`: المشكلة في رابط النشر/Worker/توجيه API أو DNS، وليست كلمة المرور.
- إذا ظهرت `ok:true` و`databaseConfigured:false`: اربط D1 بالـ Worker الصحيح في `wrangler.toml` ثم انشر. لا تنشئ قاعدة جديدة ولا تحذف الحالية.
- إذا ظهرت `ok:true` و`databaseConfigured:true` لكن تسجيل الدخول يعطي 401: تحقق من البريد وكلمة المرور.
- إذا أعطى 500: افتح Cloudflare Workers > ahmed-ai > Logs وتحقق من سجل الخطأ دون مشاركة الأسرار.

يجب فتح الموقع من نفس نطاق Worker الذي يستضيف ملفات `public` وواجهات `/api/*`. فتح نسخة static على Netlify وحدها لا يوجّه تلقائياً طلبات `/api/auth/login` إلى Worker. إن أردت استخدام Netlify، تحتاج إعداد proxy/rewrites إلى Worker.

## النشر
1. شغّل `CHECK_V27_LOCAL.bat`.
2. أضف الأسرار التي تملكها باستخدام Wrangler.
3. شغّل `DEPLOY_V27.bat` ووافق على الترحيل الإضافي إن طُلب.
4. اختبر `/api/health` ثم سجّل الدخول ثم اختبر كل مزوّد من OWNER HQ.

نجاح الاختبارات المحلية لا يثبت أن مفاتيح حسابك صالحة؛ اختبار كل مفتاح يتم من OWNER HQ بعد إضافته.
