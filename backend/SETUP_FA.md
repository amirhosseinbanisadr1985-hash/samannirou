# راه‌اندازی ثبت درخواست و اعلان تلگرام سامان نیرو

**وضعیت فعلی:** کد API، جداول D1 و رابط ثبت درخواست در GitHub پیاده‌سازی شده‌اند، اما **ثبت آنلاین هنوز فعال نیست**. بدون ایجاد پایگاه داده و تنظیم Secretها، سایت فقط همان مسیر ارسال دستی واتساپ را نشان می‌دهد. این کار عمدی است تا هیچ داده‌ای گم نشود یا در مخزن عمومی فاش نشود.

## ۱. پایگاه داده Cloudflare D1

در Cloudflare Dashboard → Storage & databases → D1، دیتابیسی با نام `samannirou-rfq` ایجاد کنید. سپس در D1 Console، متن فایل `backend/schema.sql` را اجرا کنید. در Database Settings شناسه `database_id` را برای تنظیم اتصال نگه دارید.

داده‌های درخواست در جدول `rfq_requests` نگهداری می‌شوند:
- `id`: کد پیگیری
- `created_at`: زمان ثبت
- `requester` و `contact`: نام/شماره متقاضی
- `item`, `equipment`, `part_number`, `quantity`: مشخصات درخواست
- `city`, `details`: شهر مقصد و توضیحات
- `status`: وضعیت رسیدگی (new/reviewing/quoted/closed/spam)
- `notification_state`: نتیجه ارسال اعلان

**مهم:** پایگاه داده خصوصی است. هیچ API عمومی برای خواندن فهرست درخواست‌ها وجود ندارد. مدیر فقط از Cloudflare D1 Console به درخواست‌ها دسترسی دارد تا زمانی که داشبورد حفاظت‌شده جداگانه اضافه شود.

## ۲. ساخت ربات تلگرام

در Telegram با BotFather، یک ربات جدید بسازید؛ توکن را **فقط در Cloudflare Secret** وارد کنید. سپس یک پیام `/start` به ربات ارسال کنید. شناسه چت (`chat_id`) را از پاسخ API ربات در محیط امن استخراج کنید؛ توکن و شناسه چت را در گفتگوها یا GitHub عمومی قرار ندهید.

در Worker Settings → Variables and Secrets این موارد را اضافه کنید:
- `TELEGRAM_BOT_TOKEN` → Secret، توکن BotFather
- `TELEGRAM_CHAT_ID` → Secret، شناسه عددی چت
- `RATE_LIMIT_SECRET` → Secret، رشته تصادفی طولانی و محرمانه

هیچ‌کدام نباید در فایل‌های عمومی قرار گیرند.

## ۳. Cloudflare Turnstile

در داشبورد Turnstile یک Site Widget برای دامنه Worker بسازید.
- `TURNSTILE_SITE_KEY` → متغیر عمومی Worker (کلید نمایش)
- `TURNSTILE_SECRET` → Secret محرمانه Worker (کلید اعتبارسنجی سمت سرور)

اعتبارسنجی صرفاً در فرانت‌اند کافی نیست؛ کد API با Siteverify اعتبار توکن را سمت سرور بررسی می‌کند.

## ۴. اتصال کد Backend به Worker فعلی

فقط **بعد از** ایجاد D1، اجرای SQL و واردکردن Secretها:
1. فایل `backend/wrangler.example.jsonc` را بررسی کنید.
2. مقدار `database_id` واقعی را جایگزین کنید.
3. یک نسخه به نام `wrangler.jsonc` در ریشه مخزن بسازید.
4. Wrangler هنگام استقرار از `backend/worker.js` و `assets.directory: "."` استفاده می‌کند.
5. `.assetsignore` مانع انتشار فایل‌های Backend و مستندات به‌عنوان Static Asset می‌شود.
6. در Deployments مطمئن شوید انتشار Worker با Bindingهای D1 و Static Assets موفق شده است.

**احتیاط:** اگر کانفیگ ناقص را در ریشه مخزن Commit کنید ممکن است انتشار خودکار سایت دچار خطا شود. تا پایان تنظیم منابع، فایل مثال را تغییر ندهید.

## ۵. آزمون نهایی

- مسیر `/api/rfq/status` باید `ready: true` برگرداند.
- در صفحه تماس، گزینه «ثبت درخواست در سامانه» پس از آماده‌شدن API ظاهر می‌شود.
- آزمایش یک فرم با اطلاعات غیرحساس؛ کد پیگیری دریافت شود.
- رکورد در D1 جدول `rfq_requests` ثبت شده باشد.
- پیام اعلان در چت تلگرام برسد؛ ستون `notification_state` برابر `sent` شود.
- اگر اعلان ناموفق باشد، درخواست در دیتابیس **باقی می‌ماند** و باید از D1 پیگیری شود.
- تست درخواست بدون Turnstile، بدون رضایت، با تعداد نامعتبر و ارسال تکراری انجام شود.

## ۶. مشاهده درخواست‌ها

Cloudflare → D1 → دیتابیس samannirou-rfq → Console:
```sql
SELECT id, created_at, requester, contact, item, equipment, part_number, quantity, city, status, notification_state
FROM rfq_requests
ORDER BY created_at DESC
LIMIT 100;
```

برای پیگیری:
```sql
UPDATE rfq_requests SET status='reviewing' WHERE id='REPLACE_WITH_UUID';
```

درخواست حذف اطلاعات باید بررسی شود و پس از رعایت الزامات مربوط، رکورد حذف گردد:
```sql
DELETE FROM rfq_requests WHERE id='REPLACE_WITH_UUID';
```

این نسخه ایمیل خودکار و پنل مدیریت عمومی ندارد. فعال‌کردن اعلان ایمیلی مستلزم انتخاب سرویس ارسال/گیرنده تأییدشده است و باید بعداً مستقل پیاده‌سازی شود.

## امنیت
- رمز، توکن، secret و داده مشتری را در مخزن عمومی وارد نکنید.
- API فقط درخواست POST از مبدأ خود سایت را می‌پذیرد، رشته‌ها را محدود می‌کند، Turnstile را اعتبارسنجی می‌کند و سهمیه درخواست دارد.
- برای محیط عملیاتی، نگهداری و حذف دوره‌ای، رویه گزارش خرابی اعلان، دسترسی مدیر، و الزامات حریم خصوصی ایران لازم است تنظیم شود.
