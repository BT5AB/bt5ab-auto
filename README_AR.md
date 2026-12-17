# BT5AB AUTO COPY — بداية الخادم

هذه حزمة بداية آمنة لتوصيل بيانات Forex من Twelve Data إلى واجهة BT5AB.
المفتاح محفوظ على الخادم فقط، ولا يظهر في كود المتصفح.

## التشغيل
1. ثبّت Node.js 18 أو أحدث.
2. نفّذ: `npm install`
3. انسخ `.env.example` إلى `.env`.
4. ضع مفتاح Twelve Data الجديد في `TWELVE_DATA_API_KEY`.
5. نفّذ: `npm start`
6. افتح `http://localhost:3000`.

## اختبار الاتصال
- `GET /api/health`
- `GET /api/candles?symbol=EUR/USD&interval=1min&outputsize=100`

## مهم
- هذه الحزمة تجلب شموع Forex من Twelve Data فقط.
- لا توفر أسعار OTC الخاصة بـ Quotex أو Pocket Option.
- لا تنفذ صفقات ولا تنسخها؛ ذلك يحتاج تكاملًا منفصلًا ومسموحًا مع كل منصة.
- حساب Basic قد يكون محدودًا برموز تجريبية وقيود استخدام؛ راجع حدود خطتك قبل التشغيل المتكرر.
- لا ترفع ملف `.env` إلى مستودع عام ولا ترسل المفتاح داخل المحادثة.
