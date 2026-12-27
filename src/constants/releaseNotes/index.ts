import type { TReleaseNote } from "src/types";

//! ترتیب مهمه - جدیدترین ورژن ابتدا قرار میگیره
export const RELEASE_NOTES: TReleaseNote[] = [
	{
		version: "6.5.6",
		changes: {
			fa: ["افزودن پشتیبانی از انتخابگر تاریخ برای datetime"],
			en: ["Added Persian Date Picker support for Date & time (datetime) properties"],
		},
	},
	{
		version: "6.5.5",
		changes: {
			fa: [
				"بهبود ظاهر انتخابگر تاریخ",
				"بهبود ترتیب نمایش پروفایل‌ها",
				"برطرف کردن مشکل نمایش انتخابگر",
			],
			en: [
				"Improved date picker appearance",
				"Improved profile display order",
				"Fixed date picker visibility issue",
			],
		},
	},
	{
		version: "6.5.0",
		changes: {
			fa: [
				"بهبود تنظیمات پلاگین در مناسبت‌ها و پروفایل",
				"افزودن امکان فعال‌سازی ماه‌نوشت و سال‌نوشت برای پروفایل‌ها",
			],
			en: [
				"Improved event and profile settings",
				"Added support for enabling monthly and yearly notes per profile",
			],
		},
	},
	{
		version: "6.4.0",
		changes: {
			fa: [
				"امکان فعال یا غیرفعال کردن نمایش هفته‌ها و فصل‌ها به‌صورت جداگانه برای هر پروفایل",
				"افزودن گزینهٔ interactive: false برای نمایش تقویم غیرتعاملی در یادداشت‌ها",
			],
			en: [
				"Added per-profile toggles to enable or disable weekly and seasonal note display in the calendar",
				"Added interactive: false option for read-only embedded calendars in notes",
			],
		},
	},
	{
		version: "6.3.5",
		changes: {
			fa: ["امکان تغییر نام پروفایل پیشفرض", "بهبود نمایش خطاها در پروفایل"],
			en: ["Added the ability to rename the default profile", "Improved profile error messages"],
		},
	},
	{
		version: "6.3.0",
		changes: {
			fa: [
				"از این پس توسعه‌دهندگان سایر پلاگین‌ها می‌توانند تنظیمات و پروفایل فعال را از طریق API عمومی دریافت کنند",
			],
			en: ["Added public API access to retrieve plugin settings and the active profile"],
		},
	},
	{
		version: "6.2.0",
		changes: {
			fa: ["رفع باگ بهم ریختگی ساختار یادداشت‌ها در خط‌زمانی", "بهبود نمایش یادداشت‌ها در تایم‌لاین"],
			en: ["Fixed a note layout issue in the Timeline", "Improved note previews in the Timeline"],
		},
	},
	{
		version: "6.1.5",
		changes: {
			fa: ["بهبود معماری و عملکرد پلاگین برای اجرایی روان‌تر"],
			en: ["Improved plugin architecture and performance for smoother operation"],
		},
	},
	{
		version: "6.1.1",
		changes: {
			fa: [
				"پشتیبانی از کلیک میانی ماوس برای باز کردن یادداشت‌های روزانه، هفتگی، ماهانه، فصلی، سالانه و دکمهٔ «امروز» در تب جدید",
				"بازگرداندن پیشنهاد خودکار مسیر پوشه‌ها در فرم ساخت و ویرایش پروفایل‌ها",
				"بهبود ظاهر تنظیمات پلاگین",
			],
			en: [
				"Added middle-click support for opening daily, weekly, monthly, quarterly, and yearly notes, as well as the Today button, in a new tab",
				"Restored folder path autocomplete in profile creation and editing forms",
				"Improved the appearance of plugin settings",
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
				"Added support for multiple calendar profiles with separate folders and templates",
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
];
