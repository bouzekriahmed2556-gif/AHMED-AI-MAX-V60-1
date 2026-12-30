# AHMED AI MAX V52 — سياسة NVIDIA + Google Search

## القرار المعتمد

- NVIDIA Nemotron هو مزوّد الإجابة الأساسي في المحادثات ومسار Game Studio وApp Forge.
- NVIDIA مثبت في المركز الأول، ولا تستطيع مؤشرات الأداء التكيفية تقديم مزود ثانوي عليه.
- Gemini معطّل افتراضياً كمزوّد إجابة عبر `ENABLE_GEMINI_PROVIDER = "false"`.
- تبقى Google Search Grounding طبقة استرجاع منفصلة: تبحث وتعيد الأدلة، ثم يكتب NVIDIA الإجابة النهائية. لا يتم عرض مسودة البحث بوصفها الرد النهائي.
- طلبات Forge لا تستخدم البث حتى لا يؤدي انقطاع SSE إلى تسليم مشروع ناقص؛ لكنها الآن تمر من وضع AHMED/NVIDIA.
- طلبات Forge لا تستدعي البحث تلقائياً لكل مهمة؛ البحث يعمل عند وجود نية بحث واضحة أو اختيار وضع البحث.

## توضيح تقني مهم حول Google Search

تنفيذ Google Search Grounding الموجود في سلسلة V32–V52 يستخدم أداة `googleSearch` عبر واجهة Google Gemini API. لذلك:

- `NVIDIA_API_KEY`: لتوليد الإجابة النهائية والكود والمخرجات.
- `GEMINI_API_KEY`: لربط أداة Google Search Grounding واسترجاع نتائج الويب فقط.
- `ENABLE_GEMINI_PROVIDER=false`: يمنع استخدام Gemini كمزوّد محادثة أو بديل لتوليد الإجابة.

إذا كان المطلوب منع أي اتصال بواجهة Gemini حتى في البحث، فهذا يتطلب استبدال Google Search Grounding الحالي بخدمة بحث مستقلة. لا ينبغي الادعاء أن هذا قد تحقق بمجرد تعطيل Gemini كمزوّد محادثة.

## إعدادات التوجيه الحالية

`AI_PROVIDER_ORDER`, `OWNER_AI_PROVIDER_ORDER`, و`AI_ROUTE_*_ORDER` تبدأ بـ:

```text
nvidia,sambanova,openrouter,cloudflare
```

لا توجد Migration جديدة لقاعدة D1، ولا تغيير لمعرف قاعدة البيانات أو مفاتيح الأسرار. لم يتم إجراء نشر إلى حساب Cloudflare من بيئة التطوير.
