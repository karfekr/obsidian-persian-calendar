export type TLocale = "fa" | "en";
export type TCalendarFamily = "gregorian" | "jalali" | "hijri" | "between";

export type TDateEngineContext = {
	gy?: number;
	gm?: number;
	gd?: number;
	jy?: number;
	jm?: number;
	jd?: number;
	hy?: number;
	hm?: number;
	hd?: number;
	week?: number;
	season?: number;
	quarter?: number;
	dow?: number;
	hour?: number;
	minute?: number;
	second?: number;
};

export type TTokenField = keyof TDateEngineContext;

export type TTokenDefinition = {
	token: string;
	family: TCalendarFamily;
	field: TTokenField;
	format: (ctx: TDateEngineContext, locale?: TLocale) => string | null;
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
