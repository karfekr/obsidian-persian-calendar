import type { TReleaseNote } from "src/types";

//! ترتیب مهمه - جدیدترین ورژن ابتدا قرار میگیره
export const RELEASE_NOTES: TReleaseNote[] = [
	{
		version: "6.1.0",
		changes: {
			fa: [
				"پشتیبانی از کلیک میانی ماوس برای باز کردن یادداشت‌های روزانه، هفتگی، ماهانه، فصلی، سالانه و دکمهٔ «امروز» در تب جدید",
				"بازگرداندن پیشنهاد خودکار مسیر پوشه‌ها در فرم ساخت و ویرایش پروفایل‌ها",
				"بهبود ظاهر تنظیمات پلاگین",
			],
			en: [
				"Added middle-click support to open daily, weekly, monthly, seasonal, yearly notes, and the Today button in a new tab across the calendar view and embedded calendars",
				"Restored folder path autocomplete in profile creation and editing forms",
				"Centered the settings top navigation buttons and prevented horizontal layout shifts when switching between settings tabs",
			],
		},
	},
	{
		version: "6.0.0",
		changes: {
			fa: [
				"افزودن پروفایل‌های متعدد با پوشه‌ها و قالب‌های جداگانه",
				"افزودن تقویم تعاملی داخل یادداشت‌ها با بلوک کد",
				"بهبود ظاهر و فیلترهای خط زمانی و افزودن دیگر یادداشت‌های دوره‌ای به آن",
				"ساده‌سازی ظاهر تنظیمات افزونه و پنجره‌های تأیید ساخت یادداشت‌های دوره‌ای",
			],
			en: [
				"Added support for multiple calendar profiles with separate folders and templates, a profile selector in the calendar header, and an 'Open in profile…' context menu option",
				"Added interactive calendars embedded in notes using code blocks",
				"Improved the timeline interface and filters, and added support for other periodic note types",
				"Simplified the plugin settings interface and periodic note creation confirmation dialogs",
			],
		},
	},
	{
		version: "5.7.0",
		changes: {
			fa: ["آپدیت مناسبت‌های تقویم", "امکان جدول زمانی روزنوشت‌ها برای مشاهده‌ی سریع"],
			en: ["Updated calendar events and holidays", "Added Daily Notes Timeline for quick viewing"],
		},
	},
	{
		version: "5.6.0",
		changes: {
			fa: [
				"بهود ظاهر تنظیمات پلاگین",
				"حال عبارات زنده نیز از سبک نوشتار جدید عبارات معنادار پیروی می‌کنند",
			],
			en: [
				"Improved the plugin settings UI",
				"Live expressions now support the new placeholder syntax",
			],
		},
	},
	{
		version: "5.5.5",
		changes: {
			fa: ["بهبود ظاهر روزهای تقویم برای تشخیص راحت‌تر روزهای دارای یادداشت و تعطیلی‌ها"],
			en: [
				"Improved calendar day styling to make days with notes and holidays easier to distinguish",
			],
		},
	},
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
				"You can now easily use the new standardized placeholders",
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
];
