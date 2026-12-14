# سولف مع ملعب أرامكو

صفحة محادثة بشكل آيفون، الملعب يسولف فيها بشخصيته.

## الملفات
- `index.html`: الصفحة كاملة (ملف واحد).
- `worker.js`: سيرفر صغير يربط الصفحة بـClaude عشان الردود الذكية.

## ١. نشر الصفحة على GitHub Pages
1. أنشئ repo جديد عام (Public) في GitHub، مثلاً `aramco-stadium-chat`.
2. ارفع `index.html` (Add file > Upload files).
3. من Settings > Pages: اختار Branch `main` والمجلد `/ (root)` واضغط Save.
4. بعد دقيقة الرابط يصير: `https://اسم-حسابك.github.io/aramco-stadium-chat/`

بدون الخطوة ٢، الصفحة تشتغل بالردود الجاهزة فقط (التهرب من الافتتاح والتنبيهات والبروفايل كلها شغالة).

## ٢. تشغيل الردود الذكية (Cloudflare Worker)
1. ادخل dash.cloudflare.com > Workers & Pages > Create > Worker.
2. الصق محتوى `worker.js` كامل، واضغط Deploy.
3. من Settings > Variables and Secrets أضف:
   - `ANTHROPIC_API_KEY` (نوع Secret): مفتاحك من console.anthropic.com
   - `ALLOWED_ORIGIN` (نوع Text): `https://اسم-حسابك.github.io` (بدون / بالآخر)
4. انسخ رابط الـWorker (مثل `https://xxx.workers.dev`).
5. افتح `index.html` وابحث عن `const API_URL = '';` وحط الرابط بين العلامتين، وارفع الملف مرة ثانية.

## ملاحظات
- المفتاح ما يظهر في الصفحة أبداً، موجود بس في الـWorker.
- `ALLOWED_ORIGIN` يمنع أي موقع ثاني يستخدم الـWorker على حسابك.
- كل رد يكلّف مبلغ بسيط من رصيد الـAPI. حط حد صرف شهري من console.anthropic.com قبل النشر.
- المعلومات اللي يجاوب منها البوت موجودة داخل `worker.js` (SYSTEM). أي تعديل عليها يصير هناك.
