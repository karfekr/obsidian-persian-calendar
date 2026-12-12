import type { TReleaseNote } from "src/types";

//! ترتیب مهمه - جدیدترین ورژن ابتدا قرار میگیره
export const RELEASE_NOTES: TReleaseNote[] = [
	{
		version: "5.5.0",
		changes: {
			fa: [
				"امکان تغییر تقویم اصلی به میلادی و تغییر نمایش بر اساس زبان اضافه شد",
				"بهبود ظاهر روزهای تقویم و افزودن امکان مشاهده و جابجایی برای شماره فصل، هفته و ماه",
				"افزودن دکمه‌ی «امروز» برای ایجاد روزنوشت امروز در ماه کنونی",
				"آپدیت مناسبت‌ها و افزودن بیش از ۶۰ مناسبت جدید",
			],
			en: [
				"Added option to switch the primary calendar to Gregorian and adapt display based on language",
				"Improved calendar day styling and added viewing and navigation for season, week, and month numbers",
				'Added a "Today" button to create today\'s daily note in the current month',
				"Updated events and added over 60 new occasions",
			],
		},
	},
	{
		version: "5.2.0",
		changes: {
			fa: [
				"حالا می‌توانید از عبارات معنادار استاندارد جدید به سادگی استفاده کنید",
				"بهبود ظاهر سربرگ تقویم در هفته‌نوشت و فصل‌نوشت",
				"بهبود نمایش تقویم در عرض کوچک سایدبار",
				"افزودن مناسبت‌های جدید اعلام شده از سمت دولت + مناسبت‌های جهانی جدید",
				"رفع باگ فارسی بودن شماره هفته در زبان انگلیسی",
			],
			en: [
				"You can now easily use the new standardized semantic expressions",
				"Improved calendar header appearance in weekly and quarterly notes",
				"Improved calendar display in narrow sidebars",
				"Added newly announced official Iranian observances and new international observances",
				"Fixed week numbers displaying Persian digits in English mode",
			],
		},
	},
	{
		version: "5.1.0",
		changes: {
			fa: [
				"بهبود تایپوگرافی",
				"بهبود نمایش ناوبری یادداشت‌های تقویم در گوشی‌ها",
				"بهبود ظاهر و عملکرد ناوبری یادداشت‌های تقویمی",
				"بهبود پلاگین طبق پیشنهادات جدید Obsidian Scorecard",
			],
			en: [
				"Improved typography",
				"Improved calendar note navigation on mobile devices",
				"Improved the appearance and functionality of calendar note navigation",
				"Improve the plugin based on the latest Obsidian Scorecard recommendations",
			],
		},
	},
	{
		version: "5.0.0",
		changes: {
			fa: [
				"امکان تعریف مناسبت‌های سفارشی با پشتیبانی از رنگ و مناسبت‌های تکرارشونده",
				"تغییر نحوه‌ی نوشتن مسیرهای پوشه‌ی داینامیک",
				"بازطراحی سربرگ تقویم و کنترل‌های جابه‌جایی بین ماه‌ها و سال‌ها",
				"امکان ناوبری یادداشت‌ها همراه با امکان پنهان کردن آن از طریق تنظیمات",
				"امکان عبارات زنده برای یادداشت داشبورد کاربران",
				"امکان حذف یادداشت‌ها به هفته‌نوشت و ماه‌نوشت و فصل‌نوشت و سال‌نوشت آمد",
				"امکان لینک‌دهی خودکار یادداشت‌ها",
			],
			en: [
				"Added custom events from Obsidian notes, including colors and recurring events",
				"Changed dynamic folder path syntax: plain text is literal and tokens must be inside brackets (breaking change)",
				"Redesigned the calendar header and month and year navigation controls",
				"Added an in-note navigation bar for daily, weekly, monthly, seasonal, and yearly notes, with a setting to show or hide it",
				"Added Live Expressions for current date, time, and events, plus Jalali date countdowns in Reading View and Live Preview",
				"Added deletion of periodic notes from the calendar context menu, with confirmation before moving them to the trash",
				"Added automatic linking between periodic notes through note properties",
			],
		},
	},
	{
		version: "4.13.0",
		changes: {
			fa: ["امکان باز کردن یادداشت‌ها از طریق منوی راست‌کلیک"],
			en: ["open notes via right-click context menu"],
		},
	},
	{
		version: "4.12.0",
		changes: {
			fa: [
				"افزودن تنظیم تأیید پیش از حذف یادداشت‌های تقویمی",
				"حذف صفر ابتدایی از شماره هفته‌ها در نمایش تقویم",
				"افزودن عبارات معنادار جدید: {{شماره هفته یادداشت}} و {{شماره هفته جاری}}",
				"بهبود پلاگین طبق پیشنهادات جدید Obsidian Scorecard",
			],
			en: [
				"Added a setting to confirm before deleting calendar notes",
				"Removed leading zeros from week numbers in the calendar",
				"Added {{شماره هفته یادداشت}} and {{شماره هفته جاری}} placeholders",
				"Improve the plugin based on the latest Obsidian Scorecard recommendations",
			],
		},
	},
	{
		version: "4.11.0",
		changes: {
			fa: [
				"افزودن قابلیت حذف یادداشت روزانه از طریق منوی راست‌کلیک روی روزهای تقویم، همراه با تأیید پیش از انتقال فایل به سطل زباله.",
				"بهبود یکپارچه‌سازی نام هفته‌نوشت به صورت دورقمه",
				"برطرف کردن باگ پلاگین روی زمانبندی تهران",
				"حالا عبارات @ به نوع نام‌گذاری روزنوشت وابسته هستند",
			],
			en: [
				"Added the ability to delete daily notes from the calendar's right-click context menu, with confirmation before moving the file to the trash.",
				"Standardized weekly note naming with consistent two-digit week numbers.",
				"Fixed timezone-related issues by consistently using the Asia/Tehran timezone.",
				"Updated @ date mentions to respect the configured daily note naming format.",
			],
		},
	},
	{
		version: "4.10.0",
		changes: {
			fa: [
				"رفع مشکل جایگزین نشدن عبارات معنادار مرتبط با تاریخ یادداشت در روزنوشت‌ها",
				"رفع مشکل تشخیص نادرست تاریخ یادداشت هنگام تفاوت نام فایل با عبارات معنایی",
				"بهبود تشخیص تاریخ یادداشت در مسیرها و فرمت‌های نام‌گذاری سفارشی",
				"بهبود اعتبارسنجی و تبدیل تاریخ‌های شمسی و میلادی",
			],
			en: [
				"Fixed unresolved note-date placeholders in daily note templates",
				"Fixed incorrect note-date parsing when the filename calendar differs from the semantic expressions calendar",
				"Improved note-date detection for custom paths and filename formats",
				"Improved Jalali and Gregorian date validation and conversion",
			],
		},
	},
	{
		version: "4.9.8",
		changes: {
			fa: [
				"برطرف کردن باگ شماره‌ی هفته با روزنوشت شمسی",
				"برطرف کردن باگ جهت‌نما در هنگامه‌ی همزبانی با برنامه‌ی ابسیدین",
			],
			en: [
				"Fix the week number bug with Jalali daily notes",
				"Fix the direction indicator when syncing with Obsidian's language",
			],
		},
	},
	{
		version: "4.9.7",
		changes: {
			fa: ["اصلاح و بهبود نمایش خطای نمایش تقویم در زبان انگلیسی"],
			en: ["Improve and refine calendar rendering error display in English"],
		},
	},
	{
		version: "4.9.6",
		changes: {
			fa: ["رفع باگ نمایش تنظیمات هفته"],
			en: ["Fixed a bug with the display of week settings"],
		},
	},
	{
		version: "4.9.5",
		changes: {
			fa: [
				"امکان تعیین نقطه‌ی مرجع شروع یا پایان هفته برای مسیرهای داینامیک یادداشت‌های هفتگی اضافه شد",
				"توکن‌های w و ww برای شماره‌گذاری هفته‌ها اضافه شدند",
			],
			en: [
				"Added support for anchoring weekly dynamic paths to the start or end of the week",
				"Added the w and ww tokens for weekly note numbers",
			],
		},
	},
	{
		version: "4.9.0",
		changes: {
			fa: [
				"تغییر تنظیمات طبق استانداردهای جدید ابسیدین برای جستجوپذیری",
				"امکان شخصی‌سازی تعطیلات هفتگی اضافه شد",
				"الگوی DDDD برای نام‌گذاری داینامیک افزوده شد",
				"جداسازی منطق تقویم هجری قمری از پلاگین با پکیج iran-estehlal",
			],
			en: [
				"Updated settings to comply with Obsidian's new standards for searchability",
				"Added support for customizing weekly holidays",
				"Added the DDDD pattern for dynamic naming",
				"Separated the Hijri calendar logic from the plugin using the iran-estehlal package",
			],
		},
	},
	{
		version: "4.8.7",
		changes: {
			fa: ["بهبود پلاگین طبق پیشنهادات جدید Obsidian Scorecard"],
			en: ["Improve the plugin based on the latest Obsidian Scorecard recommendations"],
		},
	},
	{
		version: "4.8.6",
		changes: {
			fa: [
				"برطرف کردن باگ تغییر زبان",
				"تغییر عنوان دکمه‌ای «امروز» به «اکنون» برای توصیف بهتر عملکرد آن",
				"نمایش بهتر خطاهای مربوط به مسیردهی پویا",
				"برطرف کردن باگ مربوط به مسیردهی داینامیک YYYY/jQQ",
				"بهبود پلاگین طبق پیشنهادات جدید Obsidian Scorecard",
			],
			en: [
				"Fix the language-switching bug",
				'Rename the "Today" button to "Current" to better describe its functionality',
				"Improve the display of dynamic path resolution errors",
				"Fix the dynamic YYYY/jQQ path resolution bug",
				"Improve the plugin based on the latest Obsidian Scorecard recommendations",
			],
		},
	},
	{
		version: "4.8.3",
		changes: {
			fa: ["برطرف کردن باگ فصل‌نوشت"],
			en: ["Fix seasonal note generation and lookup"],
		},
	},
	{
		version: "4.8.2",
		changes: {
			fa: ["برطرف کردن باگ هفته‌نوشت"],
			en: ["Fix weekly note generation and lookup"],
		},
	},
	{
		version: "4.8.1",
		changes: {
			fa: [
				"اکنون قادر خواهید بود که فرمت نام‌گذاری روزنوشت‌ها را طوری که دوست دارید تعیین کنید",
				"کاربران می‌توانند ماه‌نوشت و سال‌نوشت خود را به فرمت میلادی ثبت کنند تا با دیگر پلاگین‌های تقویمی تداخلی وجود نداشته باشد",
				"اکنون کاربران قادر به تعیین نحوه‌ی شماره‌گذاری هفته‌ها هستند",
				"برطرف کردن باگ مربوط به نمایش روزنوشت باز شده در تقویم",
				"بهبود کد تنظیمات پلاگین و همچنین تغییر برخی از توضیحات برای شفافیت استفاده‌ی کاربران",
				"آپدیت تمام وابستگی‌های پلاگین به آخرین نسخه",
			],
			en: [
				"You can now customize the naming format of your daily notes.",
				"Monthly and yearly notes can now use the Gregorian calendar format for better compatibility with other calendar plugins.",
				"Users can now customize the week numbering system.",
				"Fixed the bug related to displaying opened diary notes in the calendar.",
				"Improved the plugin settings code and revised some descriptions to provide clearer guidance for users.",
				"Updated all plugin dependencies to their latest versions.",
			],
		},
	},
	{
		version: "4.7.2",
		changes: {
			fa: [
				"رفع مشکل نمایش مناسبت‌ها روی روزهای تقویم، با وجود غیرفعال بودن هر شش گزینه‌ی نمایش مناسبت‌ها",
			],
			en: [
				'Fixed tooltips appearing on calendar days when all six "Show Events" options were disabled.',
			],
		},
	},
	{
		version: "4.7.1",
		changes: {
			fa: [
				"ویژگی جدید '@/' برای اضافه شدن تاریخ بدون لینک به یادداشت",
				"رفع باگ باز کردن روزنوشت به هنگام باز کردن ابسیدین",
				"از این پس کاربران می‌توانند از روی تقویم ببیند که کدام روزنوشت را باز کرده‌اند",
				"رفع باگ نمایش مناسبت‌ها در MacOS",
				"بازگشت به رفتار پیشفرض باز شدن یادداشت با کلیک روی تقویم",
				"بهبود پلاگین طبق پیشنهادات جدید Obsidian Scorecard",
			],
			en: [
				"Add @/ for adding date without link to note",
				"Fix daily note opening bug on Obsidian startup",
				"The calendar now highlights the currently open daily note",
				"Fix Tooltip display bug on MacOS",
				"Revert to default behavior of opening note on calendar click",
				"Code improvements based on Obsidian Scorecard suggestions",
			],
		},
	},
	{
		version: "4.6.1",
		changes: {
			fa: ["بهبود ساختار کد تنظیمات و کنار گذاشتن display() منسوخ شده"],
			en: ["Refactor config structure and remove deprecated display()"],
		},
	},
	{
		version: "4.6.0",
		changes: {
			fa: [
				"جداسازی منطق مناسبت‌های تقویم از پلاگین",
				"بهبود ساختار کلی کد پلاگین و اطمینان بخشی به فانکشن‌های پایه",
				"بهبود پلاگین طبق پیشنهادات جدید Obsidian Scorecard",
			],
			en: [
				"Separate calendar event logic from the plugin",
				"Improving the overall plugin code structure and ensuring the reliability of core functions.",
				"Code improvements based on Obsidian Scorecard suggestions",
			],
		},
	},
	{
		version: "4.5.12",
		changes: {
			fa: ["بهبود پلاگین طبق پیشنهادات جدید Obsidian Scorecard"],
			en: ["Code improvements based on Obsidian Scorecard suggestions"],
		},
	},
	{
		version: "4.5.9",
		changes: {
			fa: [
				"برطرف کردن باگ عبارت معنایی {{مناسبت یادداشت}}",
				"اصلاح باگ نمایش Tooltip",
				"عملکرد رفتاری پیشنهاد مسیر قالب و ایجاد یادداشت به پیشنهادِ Obsidian Scorecard",
			],
			en: [
				"Fix semantic expression bug {{مناسبت یادداشت}}",
				"Fix Tooltip display bug",
				"Behavioral performance of template-path suggestion, according to Obsidian Scorecard",
			],
		},
	},
	{
		version: "4.5.5",
		changes: {
			fa: [
				"اضافه شدن دوباره‌ی امکان باز کردن تقویم با دستور command",
				"دو زبانه شدن نمایش تغییرات هر نسخه از برنامه",
				"بهبود کد براساس پیشنهادات Obsidian Scorecard",
				"تنظیم دقیق حداقل ورژن ابسیدین برای اجرای پلاگین",
				"تغییر آدرس پیشفرض یادداشت‌های تقویم برای کاربران جدید",
			],
			en: [
				"Re-added the ability to open the calendar via command palette",
				"Bilingual display of release notes for each version",
				"Code improvements based on Obsidian Scorecard suggestions",
				"Set minimum Obsidian version requirement for the plugin",
				"Change default path for calendar notes for new users",
			],
		},
	},
	{
		version: "4.5.1",
		changes: {
			fa: [
				"بهبود متن عنوان رویدادهای تقویم",
				"بهبود نمایش تقویم در پنجره‌ی کوچک برای زبان انگلیسی",
				"بهبود نمایش تقویم هجری شمسی در حالت غیرفعال بودن تقویم‌های مکمل",
			],
			en: [
				"Improved calendar event title text",
				"Improved calendar display in small window for English language",
				"Improved Persian calendar display when complementary calendars are disabled",
			],
		},
	},
	{
		version: "4.5.0",
		changes: {
			fa: [
				"حالا کاربران میتوانند از api اختصاصی پلاگین تقویم فارسی در اسکریپت‌نویسی‌ها استفاده کنند",
				"می‌توانید زبان پلاگین را به فارسی یا انگلیسی تغییر دهید(پیشفرض انگلیسی)",
				"حالا میتونید از انتخابگر تاریخ(datepicker) برای انتخاب تاریخ شمسی در یادداشت‌ها استفاده کنید",
				"حالا خزانه‌ی مناسبات تقویم فارسی غنی‌تر از همیشه است",
				"مناسبات اهل تسنن و امکان تغییر تاریخ هجری به ام‌القری در اختیار کاربران اهل سنت قرار گرفت",
				"کاربران می‌توانند از طریق تنظیمات تاریخ هجری قمری را بر پایه‌ی ام‌القری عربستان یا ستاد استهلال ایران قرار دهند",
				"حالا شما می‌توانید از امکان پیشنهاد(suggestion) عبارات معنادار استفاده کنید",
				"بهبود بیشتر در ساختار پروژه و برطرف کردن برخی باگ‌ها",
			],
			en: [
				"Users can now use the Persian Calendar plugin's private API in scripting",
				"You can change the plugin language to Persian or English (default English)",
				"Now you can use the date picker to select Persian dates in notes",
				"The Persian calendar's occasions repository is richer than ever",
				"Sunni occasions and the option to change Hijri to Umm al-Qura are now available for Sunni users",
				"Users can choose Hijri calendar based on Saudi Umm al-Qura or Iran's Istehlal committee in settings",
				"Now you can use meaningful expressions suggestion feature",
				"Further project structure improvements and bug fixes",
			],
		},
	},
];
