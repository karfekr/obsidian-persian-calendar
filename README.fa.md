<div dir="ltr" align="center">

[**English**](README.md) / [**فارسی**](README.fa.md)

</div>

<div dir="rtl" lang="fa">

# <a name="افزونه‌ی-تقویم-فارسی-برای-obsidian"></a> افزونهٔ تقویم فارسی برای ابسیدین

با تقویم هجری شمسی در [ابسیدین](https://obsidian.md/) یادداشت‌های دوره‌ای را باز کنید، تعطیلات را ببینید و با تاریخ‌ها کار کنید. رابط افزونه به فارسی و انگلیسی در دسترس است.

[نصب](#راهنمای-نصب-افزونه) · [راهنمای امکانات](#guid) · [مشارکت](#collaboration)

<div align="center">

<img src="Instructions/view.png" width="360" alt="تقویم هجری شمسی در نوار کناری، همراه با تاریخ‌های میلادی و هجری قمری" />

</div>

## راهنمای نصب افزونه

### <a name="راه-اولپیشنهادی"></a> نصب از لیست افزونه‌ها

در بخش <span dir="ltr">Settings → Community plugins → Browse</span> نام <span dir="ltr">Persian Calendar</span> را جست‌وجو کنید و به‌ترتیب روی **Install** و **Enable** بزنید.

[صفحهٔ افزونه در ابسیدین](https://community.obsidian.md/plugins/persian-calendar)

### <a name="راه-دوم"></a> نصب دستی

فایل‌های <code dir="ltr">main.js</code>، <code dir="ltr">manifest.json</code> و <code dir="ltr">styles.css</code> را از [بخش انتشارهای گیت‌هاب](https://github.com/karfekr/obsidian-persian-calendar/releases) دریافت کنید. آن‌ها را در پوشهٔ <code dir="ltr">.obsidian/plugins/persian-calendar/</code> در مخزن یادداشت‌هایتان قرار دهید، ابسیدین را دوباره باز کنید و افزونهٔ <span dir="ltr">Persian Calendar</span> را فعال کنید.

## <a name="guid"></a><a name="راهنمای-امکانات-اساسی-این-افزونه"></a> راهنمای امکانات

[تقویم](#other) · [خط زمانی](#timeline) · [تقویم جاسازی‌شده](#embedded_calendar) · [مسیر و نام‌گذاری](#dynamic_path) · [ارجاع سریع](#quick_reference) · [پیوند خودکار](#auto_links)<br />
[عبارت‌های معنادار](#placeholders) · [عبارت‌های زنده](#live_expressions) · [مناسبت‌های سفارشی](#custom_events)<br />
[انتخاب تاریخ](#date-picker) · [فونت فارسی](#persian-font) · [رابط برنامه‌نویسی](#api)

### <a name="other"></a><a name="دیگر-امکانات"></a> تقویم و جابه‌جایی میان یادداشت‌ها

تقویم فارسی نسبت به عرض سایدبار واکنش‌گرا است.

<div align="center">

<img src="Instructions/responsive.webp" width="720" loading="lazy" alt="نمای تقویم با کم و زیاد شدن عرض نوار کناری تغییر می‌کند" />

</div>

### <a name="timeline"></a> خط زمانی

برای مرور یادداشت‌های دوره‌ای پروفایل فعال، خط زمانی را از آیکون نوار کناری، سربرگ تقویم یا فرمان **خط زمانی** باز کنید. با دکمهٔ مرتب‌سازی می‌توانید بین نمایش از جدید به قدیم و قدیم به جدید جابه‌جا شوید (انتخاب شما به‌طور خودکار ذخیره می‌شود)، یا با **جست‌وجو** یادداشت‌ها را بر پایهٔ کلیدواژه‌ها و <code dir="ltr">#برچسب</code>‌ها در بخش‌های **شامل** و **به‌جز** فیلتر کنید.

دکمهٔ **فیلترها** (آیکون اسلایدرها) را بزنید تا در بخش **نوع یادداشت‌های دوره‌ای** نوع یادداشت‌های نمایش‌داده‌شده (**روزنوشت**، **هفته‌نوشت**، **ماه‌نوشت**، **فصل‌نوشت** و **سال‌نوشت**) را انتخاب کنید. در بخش **شخصی‌سازی دسته‌ها**، با کادرهای انتخاب دسته‌های **همه**، **وظیفه**، **لیست**، **کادر برجسته** و **رسانه** را نمایش دهید یا پنهان کنید و با پیکان‌های بالا و پایین ترتیب آن‌ها را تغییر دهید و سپس **اعمال** را بزنید. دست‌کم یک دسته باید فعال بماند. تنظیم‌های دسته‌ها در همهٔ زبانه‌های خط زمانی همان مخزن اعمال می‌شوند.

### <a name="embedded_calendar"></a> تقویم جاسازی‌شده در یادداشت

برای جاسازی تقویم تعاملی در نمای خواندن و پیش‌نمایش زنده، یک بلوک کد <code dir="ltr">persianCalendar</code> در یادداشت اضافه کنید. بلوک خالی از تنظیمات جهانی و پروفایل فعال استفاده می‌کند:

<div dir="ltr">

````markdown
```persianCalendar

```
````

</div>

تنظیم‌های هر بلوک را با ویژگی‌های YAML بنویسید. این تنظیم‌ها فقط روی همان بلوک اثر دارند و تنظیمات جهانی یا نوار کناری را تغییر نمی‌دهند:

<div dir="ltr">

````markdown
```persianCalendar
profile: Work
date: "1405-05-01"
primaryCalendar: jalali
showHolidays: true
showSeasonalNotes: false
showJalaliDates: true
showGregorianDates: true
showHijriDates: false
weekendDays: [thursday, friday]
showTooltips: true
showEvents: true
showWeekNumbers: false
showNavigation: false
showIROfficialEvents: false
showGlobalEvents: false
showCustomEvents: true
```
````

</div>

<div align="center">

| ویژگی                                         | مقدار                                                                                         | توضیح                                                                                         |
| --------------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| <code dir="ltr">showTooltips</code>           | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش راهنمای مناسبت‌ها با نگه‌داشتن نشانگر یا لمس.                                             |
| <code dir="ltr">showEvents</code>             | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش مناسبت‌ها در راهنما؛ مقدار <code dir="ltr">false</code> راهنمای مناسبت‌ها را پنهان می‌کند. |
| <code dir="ltr">showHolidays</code>           | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | برجسته‌سازی تعطیلات.                                                                            |
| <code dir="ltr">showWeeklyNotes</code>        | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش شمارهٔ هفته‌ها و دکمهٔ تازه‌سازی.                                                           |
| <code dir="ltr">showSeasonalNotes</code>      | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش ردیف یادداشت‌های فصلی.                                                                   |
| <code dir="ltr">showJalaliDates</code>        | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش تاریخ شمسی به‌عنوان عدد کوچک کنار روز.                                                   |
| <code dir="ltr">showGregorianDates</code>     | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش تاریخ میلادی به‌عنوان عدد کوچک کنار روز.                                                  |
| <code dir="ltr">showHijriDates</code>         | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش تاریخ هجری قمری به‌عنوان عدد کوچک کنار روز.                                              |
| <code dir="ltr">primaryCalendar</code>        | <code dir="ltr">jalali</code>، <code dir="ltr">gregorian</code>، <code dir="ltr">hijri</code> | تقویمی که عدد بزرگ روز را نمایش می‌دهد.                                                        |
| <code dir="ltr">weekendDays</code>            | فهرست نام روزهای هفته                                                                         | روزهای تعطیل هفتگی، مثل <code dir="ltr">[thursday, friday]</code>.                            |
| <code dir="ltr">showWeekNumbers</code>        | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش شمارهٔ هفته‌ها و دکمهٔ تازه‌سازی.                                                           |
| <code dir="ltr">showNavigation</code>         | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش پیمایش ماه و سال و دکمه‌های امروز.                                                       |
| <code dir="ltr">interactive</code>            | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش نشانگرهای یادداشت و باز کردن یا ساخت یادداشت با کلیک.                                   |
| <code dir="ltr">showIROfficialEvents</code>   | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش مناسبت‌های رسمی ایران.                                                                   |
| <code dir="ltr">showIRHistoricalEvents</code> | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش مناسبت‌های تاریخی ایران.                                                                 |
| <code dir="ltr">showIRAncientEvents</code>    | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش مناسبت‌های ایران باستان.                                                                 |
| <code dir="ltr">showShiaEvents</code>         | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش مناسبت‌های شیعه.                                                                         |
| <code dir="ltr">showSunniEvents</code>        | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش مناسبت‌های سنی.                                                                          |
| <code dir="ltr">showGlobalEvents</code>       | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش مناسبت‌های جهانی.                                                                        |
| <code dir="ltr">showCustomEvents</code>       | <code dir="ltr">true</code> / <code dir="ltr">false</code>                                    | نمایش مناسبت‌های یادداشت‌های سفارشی شما.                                                        |
| <code dir="ltr">profile</code>                | نام پروفایل یا <code dir="ltr">id:شناسه</code>                                                | پروفایل نشانگرهای یادداشت و باز کردن یا ساخت یادداشت‌ها.                                       |
| <code dir="ltr">date</code>                   | تاریخ شمسی <code dir="ltr">"YYYY-MM-DD"</code>                                                | ماه اولیهٔ نمایش‌داده‌شده هنگام باز شدن یادداشت. تاریخ را داخل گیومه بنویسید.                    |

</div>

همهٔ ویژگی‌ها اختیاری‌اند و مقدارهای حذف‌شده از تنظیمات جهانی یا مقدارهای پیش‌فرض ارث می‌برند. برای پروفایل‌هایی که ممکن است نامشان تغییر کند از <code dir="ltr">id:</code> استفاده کنید. ویژگی نامعتبر یا پروفایل ناشناخته یک خطای کوتاه در همان یادداشت نمایش می‌دهد. هر بلوک پیمایش ماه و وضعیت راهنمای خودش را جدا نگه می‌دارد.

### <a name="dynamic_path"></a><a name="مسیردهی-و-نام-پویا"></a> مسیر و نام‌گذاری پویا

پوشه‌ها را در بخش **پروفایل‌ها** ← **ویرایش پروفایل** ← **پوشه‌های یادداشت‌ها** و قالب نام فایل روزنوشت را در بخش **نام‌گذاری یادداشت‌ها** تنظیم کنید. نمونه‌های زیر برای ۱ آذر ۱۴۰۵ (۲۲ نوامبر ۲۰۲۶) هستند.

<div align="center">

| تنظیم                                               | الگو                                         | نتیجه                                     |
| --------------------------------------------------- | -------------------------------------------- | ----------------------------------------- |
| مسیر پوشه · نشانه‌های تاریخ را داخل براکت بگذارید    | <code dir="ltr">Journal/[jYYYY]/Daily</code> | <code dir="ltr">Journal/1405/Daily</code> |
| نام فایل روزنوشت · نشانه‌های تاریخ را مستقیم بنویسید | <code dir="ltr">jYYYY-jMM-jDD</code>         | <code dir="ltr">1405-09-01</code>         |
| نام فایل روزنوشت · متن ثابت را داخل براکت بگذارید   | <code dir="ltr">[Daily] YYYY-MM-DD</code>    | <code dir="ltr">Daily 2026-11-22</code>   |

</div>

مسیر پوشه‌ها برای نشانه‌های تاریخ براکت می‌گیرد و متن‌های دیگر را همان‌طور نگه می‌دارد. در نام فایل روزنوشت، نشانه‌ها مستقیم نوشته می‌شوند و متن ثابت داخل براکت می‌آید. مسیر پنج نوع یادداشت روزانه، هفتگی، ماهانه، فصلی و سالانه را در **پوشه‌های یادداشت‌ها** برای هر پروفایل و قالب نام فایل روزنوشت را در **نام‌گذاری یادداشت‌ها** تنظیم کنید. نام ماه‌نوشت و سال‌نوشت می‌تواند شمسی یا میلادی باشد؛ شمارهٔ هفته از روش انتخاب‌شده پیروی می‌کند.

نشانه‌های تاریخ در مسیر پوشهٔ هر پنج نوع یادداشت و در نام فایل روزنوشت در دسترس‌اند. مسیر یادداشت روزانه و هفتگی شمارهٔ هفته را هم دارد. نام‌ها در مسیر فایل با هر دو زبان رابط کاربری انگلیسی‌اند. برای نمونه، با <code dir="ltr">[jMMMM]</code> و نام پیش‌فرض روزنوشت، مسیر <code dir="ltr">Farvardin/2026-03-21.md</code> ساخته می‌شود. در حالت شمارش از روز اول سال، هفتهٔ اول از شنبهٔ همان روز یا شنبهٔ پیش از آن آغاز می‌شود. روزهای پایانی سال هم ممکن است شمارهٔ هفتهٔ اول همان سال را بگیرند. برای نمونه، شناسهٔ هفتهٔ ۳۰ اسفند ۱۴۰۳ برابر <code dir="ltr">1403-W01</code> است.

<div align="center">

| نشانه                                                                               | معنی                                | نوع یادداشت                      | نمونه برای ۱ آذر ۱۴۰۵                                       |
| ----------------------------------------------------------------------------------- | ----------------------------------- | -------------------------------- | ----------------------------------------------------------- |
| <code dir="ltr">jYYYY</code>، <code dir="ltr">jYY</code>                            | سال شمسی، چهار یا دو رقم            | همهٔ مسیرها؛ نام روزنوشت          | <code dir="ltr">1405</code>، <code dir="ltr">05</code>      |
| <code dir="ltr">jMMMM</code>، <code dir="ltr">jMMM</code>                           | نام کامل یا کوتاه ماه شمسی          | همهٔ مسیرها؛ نام روزنوشت          | Azar                                                        |
| <code dir="ltr">jMM</code>، <code dir="ltr">jM</code>                               | شمارهٔ ماه شمسی، با صفر یا بدون صفر  | همهٔ مسیرها؛ نام روزنوشت          | <code dir="ltr">09</code>، <code dir="ltr">9</code>         |
| <code dir="ltr">jDD</code>، <code dir="ltr">jD</code>                               | شمارهٔ روز شمسی، با صفر یا بدون صفر  | همهٔ مسیرها؛ نام روزنوشت          | <code dir="ltr">01</code>، <code dir="ltr">1</code>         |
| <code dir="ltr">jQQQQ</code>، <code dir="ltr">jQQ</code>، <code dir="ltr">jQ</code> | نام فصل یا شمارهٔ فصل شمسی           | همهٔ مسیرها؛ نام روزنوشت          | Autumn ،<code dir="ltr">03</code>، <code dir="ltr">3</code> |
| <code dir="ltr">YYYY</code>، <code dir="ltr">YY</code>                              | سال میلادی، چهار یا دو رقم           | همهٔ مسیرها؛ نام روزنوشت          | <code dir="ltr">2026</code>، <code dir="ltr">26</code>      |
| <code dir="ltr">MMMM</code>، <code dir="ltr">MMM</code>                             | نام کامل یا کوتاه ماه میلادی         | همهٔ مسیرها؛ نام روزنوشت          | November، Nov                                               |
| <code dir="ltr">MM</code>، <code dir="ltr">M</code>                                 | شمارهٔ ماه میلادی، با صفر یا بدون صفر | همهٔ مسیرها؛ نام روزنوشت          | <code dir="ltr">11</code>                                   |
| <code dir="ltr">DD</code>، <code dir="ltr">D</code>                                 | شمارهٔ روز میلادی، با صفر یا بدون صفر | همهٔ مسیرها؛ نام روزنوشت          | <code dir="ltr">22</code>                                   |
| <code dir="ltr">DDDD</code>                                                         | نام روز هفته                        | همهٔ مسیرها؛ نام روزنوشت          | Sunday                                                      |
| <code dir="ltr">ww</code>، <code dir="ltr">w</code>                                 | شمارهٔ هفته با صفر یا بدون صفر       | مسیر روزانه و هفتگی؛ نام روزنوشت | <code dir="ltr">36</code>                                   |

</div>

### پروفایل‌های تقویم

در بخش **نام‌گذاری یادداشت‌ها**، شیوهٔ نام‌گذاری مشترک همهٔ پروفایل‌ها را تنظیم کنید. در بخش **پروفایل‌ها**، پروفایل ایجاد یا ویرایش کنید و مسیر پوشه‌ها، قالب‌های اختیاری پنج نوع یادداشت و نمایش هفته‌ها و فصل‌ها را در تقویم مشخص کنید. برای استفاده از ریشهٔ مخزن، `/` را وارد کنید. با تغییر پروفایل از بالای تقویم، نشانگرها، خط زمانی و فرمان‌های یادداشت به پروفایل انتخابی مربوط می‌شوند. انتخاب شما برای همین مخزن روی همین دستگاه ذخیره می‌شود. برای باز کردن یادداشت در پروفایل دیگر بدون تغییر انتخاب، از منوی همان بازه در تقویم استفاده کنید. پیمایش و پیوندهای هوشمند در یادداشت‌های دوره‌ای از پروفایل خود یادداشت پیروی می‌کنند.

تغییر مسیر یا حذف پروفایل فایل‌ها را جابه‌جا یا حذف نمی‌کند. ممکن است مسیر جدید با فایل‌های موجود مطابقت داشته باشد. پروفایل پیش‌فرض همیشه برای ویرایش در دسترس است.

**پیش از بازگشت به نسخهٔ قدیمی** از مخزن و تنظیمات افزونه نسخهٔ پشتیبان بگیرید. نسخه‌های قدیمی فقط تنظیمات پیش‌فرض را می‌شناسند و ممکن است پیوندهای خودکار پروفایل‌های دیگر را پاک کنند. بازگشت را روی کپی مخزن آزمایش کنید.

### <a name="quick_reference"></a> ارجاع سریع به یادداشت‌های تقویم

<code dir="ltr">@</code> را تایپ کنید و عبارتی مثل «امروز» یا «این هفته» را از پیشنهادها برگزینید تا پیوند یادداشت درج شود. با <code dir="ltr">@/</code> تاریخ یا شناسهٔ دوره به‌صورت متن ساده درج می‌شود. برای روزها، نام روزهای هفته، هفته‌ها، ماه‌ها، فصل‌ها و سال‌ها پیشنهادهایی در دسترس است.

<div align="center">

<img src="Instructions/quick%20reference.webp" width="720" loading="lazy" alt="درج پیوند یادداشت با @ و درج تاریخ به‌صورت متن ساده با @/" />

</div>

### <a name="auto_links"></a> پیوند خودکار یادداشت‌های دوره‌ای

در ویژگی <code dir="ltr">pc-auto-link</code> یادداشت مادر، نوع یادداشت‌های دلخواه را به‌صورت لیست بنویسید. افزونه پیوند یادداشت‌های متناظرِ موجود در مخزن را در <code dir="ltr">pc-links</code> به‌روز نگه می‌دارد. برای نمونه، اگر تنها یادداشت‌های متناظر با ماه‌نوشت آذر ۱۴۰۵ همین دو روزنوشت باشند، ویژگی‌ها به این شکل درمی‌آیند.

<div dir="ltr">

```yaml
---
pc-auto-link:
  - daily
  - weekly
pc-links:
  - "[[1405-09-01]]"
  - "[[1405-09-02]]"
---
```

</div>

<div align="center">

| یادداشت مادر | مقدارهای مجاز در <code dir="ltr">pc-auto-link</code> |
| ------------ | ---------------------------------------------------- |
| هفته‌نوشت     | `daily`                                              |
| ماه‌نوشت      | `daily`، `weekly`                                    |
| فصل‌نوشت      | `daily`، `weekly`، `monthly`                         |
| سال‌نوشت      | `daily`، `weekly`، `monthly`، `seasonal`             |

</div>

اگر هفته‌ای در دو ماه، فصل یا سال شمسی قرار بگیرد، پیوند هفته‌نوشت می‌تواند در هر دو یادداشت مادر بیاید.

<div align="center">

<img src="Instructions/auto%20link.webp" width="720" loading="lazy" alt="افزودن pc-auto-link به هفته‌نوشت، پر شدن pc-links و نمایش پیوند روزنوشت‌ها در نمای گراف" />

</div>

### <a name="placeholders"></a> عبارت‌های معنادار

برای دیدن پیشنهادها، <code dir="ltr">{{</code> را تایپ کنید. عبارت‌ها را در قالبی که در بخش **قالب یادداشت‌ها** در پروفایل خود انتخاب کرده‌اید بگذارید تا هنگام ساخت یادداشت با مقدار ثابت جایگزین شوند. در یادداشت موجود، فرمان **جایگزینی عبارات معنادار** را اجرا کنید.

<div dir="ltr">

```text
{{note:jYYYY-jMM-jDD}}
{{note:DDDD}}
{{note:events}}
```

</div>

<div align="center">

<img src="Instructions/placeholders.webp" width="720" loading="lazy" alt="تنظیم قالب روزنوشت و جایگزینی عبارت‌های معنادار هنگام ساخت یک روزنوشت" />

</div>

<details>
<summary>لیست عبارت‌های معنادار</summary>

از <code dir="ltr">{{note:FORMAT}}</code> برای تاریخ یا دورهٔ یادداشت، از <code dir="ltr">{{now:FORMAT}}</code> برای تاریخ و زمان جاری و از <code dir="ltr">{{HH:mm:ss}}</code> برای ساعت جاری تهران استفاده کنید.

#### عبارات وابسته به روزنوشت

<code dir="ltr">{{note:jYYYY-jMM-jDD}}</code>، <code dir="ltr">{{note:YYYY-MM-DD}}</code>، <code dir="ltr">{{note:iYYYY-iMM-iDD}}</code>، <code dir="ltr">{{note:DDDD}}</code>، <code dir="ltr">{{note:jD}}</code>، <code dir="ltr">{{note:events}}</code>

#### عبارات وابسته به هفته

<code dir="ltr">{{note:week.id}}</code>، <code dir="ltr">{{note:w}}</code>، <code dir="ltr">{{note:week.start:YYYY-MM-DD}}</code>، <code dir="ltr">{{note:week.end:YYYY-MM-DD}}</code>

#### عبارات وابسته به ماه

<code dir="ltr">{{note:jYYYY-jMM}}</code>، <code dir="ltr">{{note:jMMMM}}</code>، <code dir="ltr">{{note:month.start:YYYY-MM-DD}}</code>، <code dir="ltr">{{note:month.end:YYYY-MM-DD}}</code>

#### عبارات وابسته به فصل

<code dir="ltr">{{note:jYYYY-[S]jQ}}</code>، <code dir="ltr">{{note:jQQQQ}}</code>، <code dir="ltr">{{note:season.start:YYYY-MM-DD}}</code>، <code dir="ltr">{{note:season.end:YYYY-MM-DD}}</code>

#### عبارات وابسته به سال

<code dir="ltr">{{note:jYYYY}}</code>، <code dir="ltr">{{note:year.start:YYYY-MM-DD}}</code>، <code dir="ltr">{{note:year.end:YYYY-MM-DD}}</code>

#### روزهای گذشته و باقی‌مانده

<code dir="ltr">{{note:year.elapsed}}</code>، <code dir="ltr">{{note:year.remaining}}</code>، <code dir="ltr">{{note:season.elapsed}}</code>، <code dir="ltr">{{note:season.remaining}}</code>، <code dir="ltr">{{note:month.elapsed}}</code>، <code dir="ltr">{{note:month.remaining}}</code>

#### تاریخ و زمان جاری

<code dir="ltr">{{now:jYYYY-jMM-jDD}}</code>، <code dir="ltr">{{now:YYYY-MM-DD}}</code>، <code dir="ltr">{{now:iYYYY-iMM-iDD}}</code>، <code dir="ltr">{{now:DDDD}}</code>، <code dir="ltr">{{now:events}}</code>، <code dir="ltr">{{HH:mm:ss}}</code>، <code dir="ltr">{{HH:mm}}</code>

</details>

### <a name="live_expressions"></a> عبارت‌های زنده

برای نمایش تاریخ، ساعت تهران یا مناسبت‌هایی که در نمای خواندن و پیش‌نمایش زنده به‌روزرسانی می‌شوند، <code dir="ltr">{+</code> را تایپ کنید و یک کلید انتخاب کنید. در پیش‌نمایش زنده، برای دیدن مقدار، مکان‌نما را از عبارت بیرون ببرید. زبان خروجی و نوع رقم‌ها را می‌توانید در بخش **عبارت‌های زنده** در تنظیمات به‌طور جداگانه انتخاب کنید.

بعد از <code dir="ltr">now:</code> می‌توانید از توکن‌های تاریخ و عبارت‌هایی مثل <code dir="ltr">{+now:day.progress}</code> استفاده کنید. برای ساعت تهران، توکن‌ها را مانند <code dir="ltr">{+HH:mm:ss}</code> ترکیب کنید. کلیدهای فارسی قدیمی همچنان در یادداشت‌ها کار می‌کنند.

<div dir="ltr">

```markdown
Jalali · {+now:DDDD jDD jMMMM jYYYY}
Gregorian · {+now:YYYY-MM-DD}
Tehran time · {+HH:mm}
Year elapsed · {+now:year.progress}%
Today's events · {+now:events}
```

</div>

#### شمارش معکوس زنده

تاریخ شمسی را با رقم‌های <code dir="ltr">0–9</code> بنویسید و در صورت نیاز، ساعت را به‌صورت ۲۴ساعته و به وقت تهران وارد کنید. اگر ساعت را ننویسید، موعد نیمه‌شب است. پس از موعد، شمارش یک‌باره زمان سپری‌شده را نشان می‌دهد و شمارش سالانه تا نوبت بعدی ادامه پیدا می‌کند.

<div align="center">

| نمونه               | یک‌باره                 | سالانه             |
| ------------------- | ---------------------- | ----------------- |
| نوروز               | {+1405-01-01}          | {+01-01}          |
| ناهار تولد          | {+1405-06-15 13:30}    | {+06-15 13:30}    |
| سالگرد با دقت ثانیه | {+1405-09-10 18:45:30} | {+09-10 18:45:30} |

</div>

<details>
<summary>کلیدهای عبارت‌های زنده</summary>

<div align="center">

| کاربرد                    | کلیدهای داخل <code dir="ltr">{+…}</code>                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| ساعت                      | `HH`، `mm`، `ss`                                                                                                                                  |
| تاریخ شمسی                | `now:jYYYY`، `now:jMMMM`، `now:jMM`، `now:jDD`                                                                                                    |
| تاریخ میلادی               | `now:YYYY`، `now:MMMM`، `now:MM`، `now:DD`                                                                                                        |
| تاریخ قمری                | `now:iYYYY`، `now:iMMMM`، `now:iMM`، `now:iDD`                                                                                                    |
| روز هفته و دوره           | `now:DDDD`، `now:weekday.number`، `now:w`، `now:month.week`، `now:jQQQQ`، `now:jQ`                                                                |
| شمار روزها                | `now:year.days`، `now:month.days`، `now:year.elapsed`، `now:season.elapsed`                                                                       |
| زمان باقی‌مانده یا سپری‌شده | `now:year.remaining`، `now:month.remaining`، `now:season.remaining`، `now:week.remaining`، `now:day.minutes.remaining`، `now:day.minutes.elapsed` |
| درصد سپری‌شده              | `now:year.progress`، `now:season.progress`، `now:month.progress`، `now:week.progress`، `now:day.progress`                                         |
| مناسبت‌ها و تعطیلات         | `now:events`، `now:events.count`، `now:isHoliday`                                                                                                 |

</div>

</details>

### <a name="custom_events"></a><a name="مخزن‌های-مناسبت‌های-سفارشی"></a> مناسبت‌های سفارشی

در تقویم می‌توانید تعطیلات و مناسبت‌های رسمی ایران، مناسبت‌های جهانی و مناسبت‌های خودتان را ببینید. در بخش **رویدادها** ← **نمایش مناسبت‌ها**، گزینهٔ **نمایش مناسبت‌های سفارشی** را فعال کنید و روی **افزودن مخزن مناسبت‌ها** بزنید. یادداشت و مبنای تاریخ‌های آن (شمسی، میلادی یا قمری) را انتخاب و ذخیره کنید.

هر مناسبت را در یک خط از یادداشت بنویسید. تاریخ‌های نمونهٔ زیر شمسی‌اند. برای مناسبت‌های سالانه از <code dir="ltr">MM-DD</code> و برای مناسبت‌های یک‌باره از <code dir="ltr">YYYY-MM-DD</code> استفاده کنید. تاریخ را با رقم‌های <code dir="ltr">0–9</code> و خط تیره بنویسید.

<div dir="ltr">

```text
06-15 | تولد | purple
1405-09-10 | تعطیلی دفتر || تعطیل
```

</div>

در بخش سوم می‌توانید یکی از رنگ‌های `red`، `orange`، `yellow`، `green`، `cyan`، `blue`، `purple` یا `pink` را بنویسید. برای ثبت تعطیلی، در بخش چهارم `تعطیل` بنویسید. با خالی گذاشتن بخش سوم، رنگ پیش‌فرض به کار می‌رود.

<div align="center">

<img src="Instructions/custom%20events.webp" width="720" loading="lazy" alt="افزودن یک یادداشت به‌عنوان منبع مناسبت‌ها و نمایش مناسبت سفارشی در تقویم" />

</div>

### <a name="date-picker"></a> انتخاب تاریخ

برای انتخاب تاریخ شمسی، روی نماد تقویم کنار ویژگیِ نوع **Date** بزنید. برای درج یا تبدیل تاریخ در متن یادداشت، فرمان **درج و تبدیل تاریخ** را اجرا کنید.

<div align="center">

<img src="Instructions/datepicker.webp" width="720" loading="lazy" alt="انتخاب تاریخ شمسی برای یکی از ویژگی‌های یادداشت و درج تاریخ در متن یادداشت" />

</div>

### <a name="persian-font"></a> فونت فارسی

[فونت ساحل](https://github.com/rastikerdar/sahel-font) با نام <span dir="ltr">Persian Calendar</span> همراه افزونه ارائه می‌شود. برای استفاده در یادداشت‌ها، به <span dir="ltr">Settings → Appearance → Text font</span> بروید، روی **Manage** بزنید و فونت <span dir="ltr">Persian Calendar</span> را اضافه کنید.

<div align="center">

<img src="Instructions/font.webp" width="720" loading="lazy" alt="انتخاب فونت Persian Calendar به‌عنوان فونت متن در ابسیدین" />

</div>

### <a name="api"></a><a name="استفاده-از-api-اختصاصی"></a> رابط برنامه‌نویسی افزونه

می‌توانید از رابط برنامه‌نویسی افزونه در افزونه‌های دیگر یا اسکریپت‌هایی مثل DataviewJS و Templater استفاده کنید.

<div dir="ltr">

```javascript
const pcApi = app.plugins.getPlugin("persian-calendar").api;

// تبدیل اعداد
pcApi.toEnNumber("۱۲۳ تست test"); // "123 تست test"
pcApi.toFaNumber("123 تست test"); // "۱۲۳ تست test"

// تبدیل تاریخ شمسی
pcApi.jalaliToDate(1405, 9, 13); // تاریخ میلادی معادل به‌صورت Date
pcApi.jalaliToGregorian(1405, 9, 13); // {gy: 2026, gm: 12, gd: 4}
pcApi.jalaliToHijri(1405, 9, 13); // (مبنای ایران) {hy: 1448, hm: 6, hd: 24}
pcApi.jalaliToHijri(1405, 9, 13, { base: "umalqura" }); // (مبنای ام‌القری) {hy: 1448, hm: 6, hd: 24}
pcApi.jalaliMonthName(9); // آذر
pcApi.jalaliMonthName(9, "en"); // Azar
pcApi.seasonName(3); // پاییز
pcApi.seasonName(3, "en"); // Autumn

// تبدیل تاریخ میلادی
pcApi.dateToGregorian(new Date()); // {gy, gm, gd}
pcApi.gregorianToDate(2026, 12, 4); // Date
pcApi.gregorianToJalali(2026, 12, 4); // {jy: 1405, jm: 9, jd: 13}
pcApi.gregorianToHijri(2026, 12, 4); // (ایران) {hy: 1448, hm: 6, hd: 24}
pcApi.gregorianToHijri(2026, 12, 4, { base: "umalqura" }); // (ام‌القری) {hy: 1448, hm: 6, hd: 24}

// تبدیل تاریخ قمری (مبنای ایران)
pcApi.hijriToDate(1448, 6, 24); // Date
pcApi.hijriToGregorian(1448, 6, 24); // {gy: 2026, gm: 12, gd: 4}
pcApi.hijriToJalali(1448, 6, 24); // {jy: 1405, jm: 9, jd: 13}

// تبدیل تاریخ قمری (مبنای ام‌القری)
pcApi.hijriToDate(1448, 6, 24, { base: "umalqura" }); // Date
pcApi.hijriToGregorian(1448, 6, 24, { base: "umalqura" }); // {gy: 2026, gm: 12, gd: 4}
pcApi.hijriToJalali(1448, 6, 24, { base: "umalqura" }); // {jy: 1405, jm: 9, jd: 13}

// مناسبت‌ها
pcApi.checkHoliday(new Date()); // آیا روز تعطیل است؟ true/false
pcApi.dateToEvents(new Date()); // آرایه‌ای از {title(fa/en), categories, isHolidayInIran}
pcApi.dateToEvents(new Date(), { base: "umalqura" }); // با مبنای ام‌القری

// تنظیمات یادداشت‌ها و پروفایل‌ها
const settings = pcApi.getNoteSettings(); // تنظیمات نام‌گذاری، پروفایل‌ها و پروفایل فعال
```

</div>

- <code dir="ltr">dailyNoteFormat</code>: قالب نام فایل روزنوشت (برای نمونه <code dir="ltr">"YYYY-MM-DD"</code>).
- <code dir="ltr">weekCalculation</code>: روش شمارش هفته (برای نمونه <code dir="ltr">"jalali-first-week-start"</code>).
- <code dir="ltr">monthlyNoteNaming</code> و <code dir="ltr">yearlyNoteNaming</code>: برابر <code dir="ltr">"jalali"</code> یا <code dir="ltr">"gregorian"</code>.
- <code dir="ltr">weeklyNoteFormat</code>: برابر <code dir="ltr">"YYYY-[W]WW"</code>.
- <code dir="ltr">monthlyNoteFormat</code>: وقتی <code dir="ltr">monthlyNoteNaming</code> برابر <code dir="ltr">"gregorian"</code> باشد، <code dir="ltr">"YYYY-MM"</code> و در غیر این صورت <code dir="ltr">"jYYYY-jMM"</code>.
- <code dir="ltr">profiles</code>: آرایه‌ای از شیءهای <code dir="ltr">{ id, name, notes }</code> که در آن <code dir="ltr">notes</code> شامل مسیر پوشه‌ها (<code dir="ltr">dailyNotesPath</code>، <code dir="ltr">weeklyNotesPath</code>، <code dir="ltr">monthlyNotesPath</code>، <code dir="ltr">seasonalNotesPath</code>، <code dir="ltr">yearlyNotesPath</code>) و مسیر قالب‌ها (<code dir="ltr">dailyTemplatePath</code>، <code dir="ltr">weeklyTemplatePath</code>، <code dir="ltr">monthlyTemplatePath</code>، <code dir="ltr">seasonalTemplatePath</code>، <code dir="ltr">yearlyTemplatePath</code>) است.
- <code dir="ltr">activeProfile</code>: پروفایل مطابق با انتخاب فعال (یا اولین پروفایل به‌عنوان جایگزین).

## <a name="collaboration"></a><a name="همراهی-و-مشارکت-در-پروژه"></a> مشارکت

این افزونه با عشق و با مقاصد غیرتجاری توسعه داده شده است.

شما می‌توانید به شیوه‌های زیر از ادامه‌ی فعالیت‌های ما حمایت کنید:

- مشارکت در توسعه‌ی این افزونه
- گزارش خطا یا پیشنهاد یک ویژگی برای توسعه در Issues همین صفحه‌ی گیتهاب
- پیشنهاد استفاده و نصب این پلاگین به دوستان خود
- دنبال کردن سایت و کانال تلگرامی کارفکر

<div align="center">

[![Website](https://img.shields.io/badge/Website-karfekr.ir-orange)](https://karfekr.ir)
[![Telegram Channel](https://img.shields.io/endpoint?color=neon&label=Karfekr&style=flat-square&url=https%3A%2F%2Ftg.sumanjay.workers.dev%2Fkarfekr)](https://t.me/karfekr)
[![Telegram Group](https://img.shields.io/endpoint?label=ObsidianFarsi&style=flat-square&url=https%3A%2F%2Ftg.sumanjay.workers.dev%2FObsidianFarsi&color=blue)](https://t.me/ObsidianFarsi)

</div>

</div>
