# V56 OMEGA FACTORY — Release Notes

## ما الجديد

1. **MAX PROJECT QUALITY CLI**
   - جرد آمن للملفات والحجم والمسارات والروابط الرمزية.
   - رفض ملفات الأسرار والمفاتيح.
   - فحص JSON وJavaScript وPython والمراجع المحلية.
   - تصنيف أولي لمشاريع Next.js وExpo وElectron وVite/React وThree.js وPhaser وHTML5/Godot/Unity.
   - فحص Chromium اختياري للمواقع وألعاب المتصفح مع حالات `pass` و`fail` و`not_run`.
   - منع تشغيل `npm run build` أو فتح محركات Native دون `--allow-project-code`.

2. **MAX 3D WORLD**
   - إضافة مصدر OpenSCAD بارامتري.
   - حزم OBJ/MTL/STL/OpenSCAD/Blender.
   - إضافة سكربتات Windows وShell لتصدير STL من OpenSCAD.
   - اختبارات OpenSCAD فعلية لـ11 نموذجاً.

3. **MAX FILES**
   - XLSX بصيغ آمنة محدودة مع إعادة الحساب عند الفتح.
   - PDF مع طبقة نص قابلة للبحث والنسخ مع بقاء التصميم المرئي مصوراً.
   - فحوصات بنية OOXML وتحويلات LibreOffice.

4. **MAX FORGE PREVIEW**
   - إصلاح حل الروابط المطلقة من جذر الموقع أثناء المعاينة.
   - الحفاظ على إظهار رسائل خطأ JavaScript في نافذة المعاينة مع توافق الرسالة القديمة.
   - تقارير واضحة لعدم تشغيل بناء Native أو متصفح غير متاح.

## ما تم الحفاظ عليه

- NVIDIA في مقدمة توليد الإجابات والمشاريع.
- Google Search كمسار منفصل لاسترجاع المعلومات.
- إخفاء المصادر تلقائياً في الإجابات العادية.
- V53 Creative Universe، V54 Forge Quality، V55 Media Production.
- إعدادات D1 والمهاجرات السابقة؛ لا توجد Migration جديدة.

## الحدود المعروفة

- تشغيل Chromium في بيئة الاختبار لم يُرجع تقريراً بسبب قيود النظام، لذلك لم يُحتسب كنجاح.
- لا توجد أدوات Unity/Godot/Android/Blender في بيئة البناء.
- ملفات OpenSCAD/OBJ/STL نماذج مفاهيمية وليست CAD معتمداً.
- لا يزال رندر الفيلم الكامل والصوت الاحترافي ومحرر الفيديو متعدد المسارات يحتاج خدمات/محركات منفصلة.
