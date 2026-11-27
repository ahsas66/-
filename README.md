# محلل المتابعين على X (نسخة البداية)

تطبيق ويب بسيط (Node.js + Express) يسجّل الدخول عبر **OAuth 2.0 PKCE** الرسمي من X، ثم يجلب متابعيك ويحلّلهم بقواعد بسيطة (بدون صورة، بدون وصف، بدون تغريدات، حساب جديد، نسبة المتابَعين للمتابِعين).

## التشغيل
1. أنشئ تطبيقًا في https://developer.x.com وفعّل OAuth 2.0 (Web App / Confidential client).
2. أضف Callback URL: `http://localhost:3000/auth/callback`
3. صلاحيات التطبيق: Read.
4. نفّذ:
   ```bash
   cp .env.example .env   # ثم عبّئ القيم
   npm install
   npm run dev
   ```
5. افتح http://localhost:3000

## الرفع على GitHub
```bash
git init
git add .
git commit -m "Initial commit: X followers analyzer starter"
git branch -M main
git remote add origin https://github.com/<USERNAME>/x-followers-analyzer.git
git push -u origin main
```
> لا ترفع ملف `.env` أبدًا (موجود في `.gitignore`).

## ملاحظات مهمة
- نقطة جلب المتابعين في X API لها حدود طلبات وقد تتطلب خطة مدفوعة؛ الكود يعرض رسالة عند تجاوز الحد (429).
- الجلسات حاليًا في الذاكرة. للإنتاج استخدم Redis/DB وفعّل `cookie.secure` مع HTTPS.
- التزم دائمًا بقواعد وسياسات X لتجنب حظر الحساب.

## الخطوات القادمة
- تخزين النتائج في قاعدة بيانات وتتبّع من ألغى المتابعة.
- تحديث الـ token عبر refresh_token.
- لاحقًا: واجهة Flutter تستهلك نفس الـ API.
