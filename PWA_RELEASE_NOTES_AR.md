# AHMED AI MAX V21.0.1 — PWA Install

- المشروع كان يحتوي بالفعل على manifest وService Worker؛ هذه النسخة تضيف تجربة تثبيت أكثر وضوحاً.
- زر تثبيت يعتمد `beforeinstallprompt` على المتصفحات الداعمة مثل Chrome Android وChrome/Edge desktop.
- أجهزة iPhone/iPad تعرض إرشادات Add to Home Screen.
- تمت إضافة Apple Web App metadata.
- تم رفع Service Worker cache إلى `ahmed-ai-v21-2` لمنع بقاء shell القديم بعد النشر.
- لم يتم تعديل API أو مخطط D1 أو أسرار Runner أو إعداد Render.
