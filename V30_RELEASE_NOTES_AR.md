# V30 — GOOGLE LIVE BRAIN

- إصلاح جوهري: ربط زر العقل الحي بمسار Google Search Grounding بدلاً من Ollama المحلي.
- ترقية نموذج Google Grounding الافتراضي إلى `gemini-3.8-flash`.
- خفض `thinkingLevel` إلى `low` في مسار البحث الاعتيادي.
- إضافة تعليمات صريحة لبحث Google في الأسئلة المعرفية قبل صياغة الإجابة.
- إصلاح أعلام `webSearchAvailable`, `webSearchSucceeded`, `researchAttempted` حتى تظهر حالة البحث والمصادر بصورة صحيحة.
- الاحتفاظ بجميع مزودات الذكاء الحالية وملفات Local Core دون حذف.
- لا توجد تغييرات في D1 أو أسماء الأسرار.

يتطلب النشر وجود `GEMINI_API_KEY` فعال مع أهلية Google Search Grounding.
