# سکه و طرح‌های ویژه

نسخهٔ مبنا ۱٫۵، کد ۶، شناسهٔ `ir.bbehrouz.tikechin` و کامیت `5d6fd98` است. ۶۰ تصویر قبلی رایگان مانده‌اند. سکه و خرید فقط در همان فضای ذخیره‌سازی مرورگر یا برنامه باقی می‌مانند. اولین حل هر تصویر در حالت‌های ۱۶ و ۳۰ به ترتیب ۱۰ و ۲۰ سکه و تکرار آن‌ها ۲ و ۴ سکه دارد.

## فایل‌های مورد نیاز

تمام موارد زیر منتظر تأیید و تأمین تصویر توسط مالک‌اند. مسیرها نسبت به `assets/puzzles/` هستند. فایل اول هر طرح بندانگشتی WebP با ابعاد ۵۰۴×۳۳۶ و فایل دوم تصویر بازی WebP با ابعاد ۱۵۱۲×۱۰۰۸ است.

### درهٔ مه‌آلود • 30 سکه

- `images/nature/premium-nature-mist-valley.webp`
- `play/nature/premium-nature-mist-valley.webp`

### پلنگ برفی • 45 سکه

- `images/animals/premium-animals-snow-leopard.webp`
- `play/animals/premium-animals-snow-leopard.webp`

### کوچهٔ آبی • 60 سکه

- `images/travel/premium-travel-blue-alley.webp`
- `play/travel/premium-travel-blue-alley.webp`

### سفرهٔ یلدا • 75 سکه

- `images/food/premium-food-yalda-table.webp`
- `play/food/premium-food-yalda-table.webp`

### گل‌های سپیده‌دم • 90 سکه

- `images/flowers/premium-flowers-dawn-bloom.webp`
- `play/flowers/premium-flowers-dawn-bloom.webp`

### حیاط فیروزه‌ای • 120 سکه

- `images/architecture/premium-architecture-turquoise-court.webp`
- `play/architecture/premium-architecture-turquoise-court.webp`

پس از تأیید مالک، برای هر دو فایل از WebP با کدگذاری VP8 استفاده کنید. اندازهٔ بایت و SHA-256 هر فایل را در `puzzle-catalog.json` ثبت کنید، سپس `enabled` همان طرح را فعال کنید. شناسه را تغییر ندهید تا مالکیت قبلی حفظ شود. قیمت فقط در همین کاتالوگ تنظیم می‌شود.

## بررسی

- `npm test` منطق بازی، کاتالوگ و کیف پول را بررسی می‌کند.
- `npm run build:web` فایل مستقل `www/index.html` را می‌سازد.
- پس از ساخت، `node scripts/test-coins-browser.mjs` به Playwright، Chromium و دستور convert از ImageMagick نیاز دارد. مسیر اجرایی مرورگر را می‌توان با متغیر CHROMIUM مشخص کرد. آزمون از تصویر گرادیان موقت و ذخیره‌هایی با دو قطعهٔ آخر استفاده می‌کند. فایل آزمایشی وارد بستهٔ بازی نمی‌شود.
- پیش از انتشار بازار، روی نصب قبلی با امضای سازگار، ادامهٔ بازی، مالکیت، چرخش، بازگشت اندروید و بازیابی پس از بستن برنامه را بررسی کنید. انتشار نیاز به تأیید جداگانه دارد.
