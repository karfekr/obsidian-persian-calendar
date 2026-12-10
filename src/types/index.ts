import type { CalendarDate } from "@internationalized/date";
import type { EditorSuggestContext } from "obsidian";
import type { TCustomEventColor } from "src/constants/customEventColors";

// jalali = هجری شمسی/خورشیدی
export type TJalali = {
	jy: number;
	jm: number;
	jd: number;
};

// gregorian = میلادی
export type TGregorian = {
	gy: number;
	gm: number;
	gd: number;
};

// hijri = هجری قمری
export type THijri = {
	hy: number;
	hm: number;
	hd: number;
};

export type TWeekStart = "sat" | "sun" | "mon";

export type TWeekCalculationMode =
	| "jalali-first-day-of-year"
	| "jalali-first-week-start"
	| "gregorian-first-day-of-year"
	| "gregorian-first-week-start";

export type TGetJalaliDayOfWeek = { jYear: number; jWeekNumber: number };
export type TGetGregorianDayOfWeek = {
	gYear: number;
	gWeekNumber: number;
};

export type TDateFormat = "jalali" | "gregorian" | "hijri";
export type THijriBase = "iran" | "umalqura";

export type TDateFormatWithoutHijri = Exclude<TDateFormat, "hijri">;
export type TLiveExpressionNumeralLanguage = "fa" | "en";

export type TCustomEvent = {
	id: string;
	title: string;
	calendar: TDateFormat;
	month: number;
	day: number;
	originYear?: number;
	color?: TCustomEventColor;
	isHoliday: boolean;
	enabled: boolean;
};

export type TVaultEventSource = {
	id: string;
	path: string;
	calendar: TDateFormat;
	enabled: boolean;
};

export type TShowEvents = {
	showIROfficialEvents?: boolean;
	showIRHistoricalEvents?: boolean;
	showIRAncientEvents?: boolean;
	showShiaEvents?: boolean;
	showSunniEvents?: boolean;
	showGlobalEvents?: boolean;
	showCustomEvents?: boolean;
};

export type THijriAnchor = TGregorian & THijri;

export type TBoolSettingKeys = Extract<
	keyof TSetting,
	| "showSeasonalNotes"
	| "showInNoteNavigation"
	| "showGeorgianDates"
	| "showHijriDates"
	| "showHolidays"
	| "showIROfficialEvents"
	| "showIRHistoricalEvents"
	| "showIRAncientEvents"
	| "showShiaEvents"
	| "showSunniEvents"
	| "showGlobalEvents"
	| "showCustomEvents"
	| "askForCreateNote"
	| "askForDeleteNote"
	| "openDailyNoteOnStartup"
    | "compactWeekdays"
>;

export type TWeekDays = {
	saturday: boolean;
	sunday: boolean;
	monday: boolean;
	tuesday: boolean;
	wednesday: boolean;
	thursday: boolean;
	friday: boolean;
};

export type TSetting = {
	lastSeenVersion?: string;
	legacyPathPatternsMigrated?: boolean;
	bracketedPathPatternsMigrated?: boolean;
	language: TLocale;
	liveExpressionNumeralLanguage: TLiveExpressionNumeralLanguage;
	liveExpressionOutputLanguage: TLocale;
	versionUpdate: boolean;
	askForCreateNote: boolean;
	askForDeleteNote: boolean;
	openDailyNoteOnStartup: boolean;
	dateFormat: TDateFormatWithoutHijri;
	monthlyNoteNaming: TDateFormatWithoutHijri;
	yearlyNoteNaming: TDateFormatWithoutHijri;
	dailyNoteFormat: string;
	weekCalculation: TWeekCalculationMode;
	showSeasonalNotes: boolean;
	showInNoteNavigation: boolean;
    // calendar appearance
	calendarDirection: TCalendarDirection;
	primaryCalendar: TPrimaryCalendar;
	compactWeekdays: boolean;
	// show holidays
	showHolidays: boolean;
	weekendDays: TWeekDays;
	// show dates
	hijriBase: THijriBase;
	showGeorgianDates: boolean;
	showHijriDates: boolean;
	// notes folder path
	dailyNotesPath: string;
	weeklyNotesPath: string;
	monthlyNotesPath: string;
	seasonalNotesPath: string;
	yearlyNotesPath: string;
	// template folder path
	dailyTemplatePath: string;
	weeklyTemplatePath: string;
	monthlyTemplatePath: string;
	seasonalTemplatePath: string;
	yearlyTemplatePath: string;
	// show events
	showIROfficialEvents: boolean;
	showIRHistoricalEvents: boolean;
	showIRAncientEvents: boolean;
	showShiaEvents: boolean;
	showSunniEvents: boolean;
	showGlobalEvents: boolean;
	showCustomEvents: boolean;
	vaultEventSources: TVaultEventSource[];
};

//? Utility type that extracts the keys of TSetting whose values are assignable to V.
type KeysOfType<V> = { [K in keyof TSetting]-?: TSetting[K] extends V ? K : never }[keyof TSetting];
export type StringKey = KeysOfType<string>;

export type TLocale = "fa" | "en";
export type TDirection = "rtl" | "ltr";
export type TCalendarDirection = "auto" | TDirection;
export type TPrimaryCalendar = "jalali" | "gregorian";
export type TBuildContext = {
	currentDate: CalendarDate;
	fileDate: CalendarDate | null;
	fileName: string;
	baseDate: TDateFormat;
};

export type TMonthGridCell = TJalali & {
	date: CalendarDate;
	gregorian: TGregorian;
	hijri: THijri;
	index: number;
	row: number;
	column: number;
	isInCurrentMonth: boolean;
	isToday: boolean;
	isWeekend: boolean;
	isHolidayInIran: boolean;
};

export type TSuggestProvider = {
	/** Match the trigger at the end of the line, optionally capturing it after a boundary. */
	trigger: RegExp;
	getSuggestions: (query: string) => string[];
	onSelect: (value: string, ctx: EditorSuggestContext) => string;
};

export type TReleaseNote = {
	version: string;
	changes: {
		fa: string[];
		en: string[];
	};
};

export type TSocialLink = {
	href: string;
	title: string;
	icon: string;
};

export type TCalendarFamily = "gregorian" | "jalali" | "between";

export type TDateEngineContext = {
	gy?: number;
	gm?: number;
	gd?: number;
	jy?: number;
	jm?: number;
	jd?: number;
	week?: number;
	season?: number;
	quarter?: number;
	dow?: number;
};

export type TTokenField = keyof TDateEngineContext;

export type TTokenDefinition = {
	token: string;
	family: TCalendarFamily;
	field: TTokenField;
	format: (ctx: TDateEngineContext) => string | null;
	regexFragment: (locale: TLocale) => string;
	parseValue: (raw: string) => number | null;
};

export type TPatternMode = "standard" | "bracketed";

export type TPatternSegment =
	| { type: "literal"; value: string; escaped?: boolean }
	| { type: "token"; token: TTokenDefinition };

export type TCompiledPattern = {
	pattern: string;
	mode: TPatternMode;
	locale: TLocale;
	segments: TPatternSegment[];
	regex: RegExp;
	fields: TTokenField[];
};

export type TValidationSeverity = "error" | "warning";

export type TValidationError = {
	type: "empty-pattern" | "unknown-token" | "ambiguous-adjacent-numeric" | "duplicate-field";
	severity: TValidationSeverity;
	message: string;
	token?: string;
};

export type TValidationResult = {
	valid: boolean;
	errors: TValidationError[];
};

export type TWeekCalculator = {
	getWeekNumber(date: CalendarDate, weekStart?: TWeekStart): { jy: number; weekNumber: number };
	getStartOfWeek(jYear: number, jWeekNumber: number, weekStart?: TWeekStart): TJalali & TGregorian;
	getEndOfWeek(jYear: number, jWeekNumber: number, weekStart?: TWeekStart): TJalali & TGregorian;
};

export type TToken =
	| "YYYY"
	| "YY"
	| "jYYYY"
	| "jYY"
	| "jQQQQ"
	| "jQQ"
	| "jQ"
	| "MMMM"
	| "MMM"
	| "MM"
	| "M"
	| "jMMMM"
	| "jMMM"
	| "jMM"
	| "jM"
	| "DDDD"
	| "DD"
	| "D"
	| "jDD"
	| "jD"
	| "ww"
	| "w";

export type TOpenNoteMode = "current" | "tab" | "split-horizontal" | "split-vertical";

export type TNoteNavTarget =
	| { mode: "daily"; jy: number; jm: number; jd: number }
	| { mode: "weekly"; weekYear: number; weekNumber: number }
	| { mode: "monthly"; jy: number; jm: number }
	| { mode: "seasonal"; jy: number; seasonNumber: number }
	| { mode: "yearly"; jy: number };

export type TPeriodicNoteInfo =
	| { type: "daily"; jy: number; jm: number; jd: number }
	| { type: "weekly"; weekYear: number; weekNumber: number; anchor: TJalali }
	| { type: "monthly"; jy: number; jm: number }
	| { type: "seasonal"; jy: number; seasonNumber: number }
	| { type: "yearly"; jy: number };
