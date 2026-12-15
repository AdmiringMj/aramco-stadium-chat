# ولّع الملعب — تحدّي إضاءة ملعب أرامكو

موقع مسابقة: ٧ ألغاز، لوحة نتائج، والفائز يتحكّم بإضاءة واجهة الملعب مباشرة.

## يشتغل على Cloudflare Pages (مجاني)
- الصفحة: `public/`
- السيرفر: `functions/api/[[path]].js` (Pages Functions + قاعدة D1)

### إعدادات مشروع Pages
- Build command: فاضي
- Build output directory: `public`
- Bindings: قاعدة D1 باسم المتغير `DB`
- Variables: `ADMIN_KEY` (مفتاح الإدارة) و `CHALLENGE_ANSWERS` (الأجوبة) — ما تنحط في الكود أبداً

## الروابط
- اللعبة: الرابط الرئيسي
- الإدارة: `/#admin`
- شاشة العرض المباشر: `/#live`
- تصميم الفائز الحالي لفريق الإضاءة (JSON): `/api/live`
