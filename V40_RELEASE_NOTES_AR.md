# V40 INFINITY — Release Notes

- Preserved V36 backend routes, account model, D1 schema, runner integration, and all existing regression tests.
- Seven specialist lenses are coordinated through three parallel MAX TEAM panels and a synthesis pass.
- Internal evidence policy: no visible citation markers, source URLs, or source-list block in assistant answers. Evidence gathering remains enabled.
- Per-answer DOCX/XLSX/PDF export actions. Requested DOCX/XLSX auto-download after successful response; PDF uses browser print-to-PDF.
- Read support retained for PDF with selectable text, DOCX, XLSX/XLS, PPTX, text/code formats, and PNG/JPG/WebP.
- V40 responsive visual refresh and adaptive live-scroll following.
- No D1 migrations added.


### إصلاح إضافي بعد التسليم
تم إصلاح `DEPLOY_V40.bat`: أوامر `npm` و`npx` أصبحت مسبوقة بـ`CALL`، وأُضيفت رسائل أخطاء واضحة وتوقّف آمن مع إبقاء نافذة CMD مفتوحة، بالإضافة إلى اختبار يمنع تكرار الخلل.
