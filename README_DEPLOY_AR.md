# دليل رفع ونشر تطبيق الماسة للخدمات الفنية على GitHub و Vercel

تم تجهيز ملف `vercel.json` ومجلد `api/` بالكامل بحيث يعمل المساعد الذكي وقارئ كشوفات السباك وربط واتساب على **Vercel** بدون خطأ 404، مع بقاء تشغيل التطبيق داخل المنصة كما هو بدون أي تغيير.

## 1. الرفع على GitHub
- استخدم زر **GitHub** الموجود في الشات أو في أعلى المنصة لرفع المشروع إلى مستودع (Repository) على حسابك.
- ملف `.gitignore` يستبعد تلقائياً ملفات الأسرار (`env`) و`node_modules` و`dist` و`.vercel`.

## 2. النشر على Vercel
1. ادخل إلى [vercel.com](https://vercel.com) واضغط **Add New → Project**.
2. اختر مستودع التطبيق من GitHub.
3. سيقرأ Vercel إعدادات `vercel.json` تلقائياً (`npm run build` و `dist` ومسارات `/api/*`).
4. قبل الضغط على Deploy، افتح **Environment Variables** وأضف:
   - `GEMINI_API_KEY` = مفتاح Gemini الخاص بك (ضروري للمساعد الذكي وقارئ كشوفات السباك).
   - `APP_URL` = رابط موقعك على Vercel (مثال: `https://your-app.vercel.app`).
   - *(اختياري لتفعيل الرد التلقائي داخل واتساب الرسمي 24/7)*:
     - `WHATSAPP_ACCESS_TOKEN`
     - `WHATSAPP_PHONE_NUMBER_ID`
     - `WHATSAPP_VERIFY_TOKEN`
     - `WHATSAPP_APP_SECRET`
5. اضغط **Deploy**.

## 3. خطوة مهمة لتسجيل الدخول بجوجل (Firebase)
بعد حصولك على رابط Vercel النهائي (مثل `your-app.vercel.app`):
1. افتح Firebase Console ← **Authentication** ← **Settings** ← **Authorized domains**.
2. اضغط **Add domain** وأضف دومين Vercel الخاص بك (بدون `https://`).
