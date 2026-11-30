import { HIJRI_MONTHS_NAME, WEEKDAYS_NAME } from "src/constants";
import type { TDateEngineContext, TLocale, TTokenDefinition } from "src/types";
import { defaultTokenRegistry, TokenRegistry, tokenize } from "src/utils/dateEngine";
import { createNameToken, createNumericToken } from "src/utils/dateEngine/tokens/tokenFactories";

const extraWeekdayTokens: TTokenDefinition[] = [
	createNameToken({
		token: "dddd",
		family: "gregorian",
		field: "dow",
		namesByLocale: WEEKDAYS_NAME,
	}),
	createNameToken({
		token: "ddd",
		family: "gregorian",
		field: "dow",
		namesByLocale: WEEKDAYS_NAME,
		abbreviate: true,
	}),
];

const hijriTokens: TTokenDefinition[] = [
	createNumericToken({ token: "iYYYY", family: "hijri", field: "hy", digits: 4, pad: true }),
	createNumericToken({
		token: "iYY",
		family: "hijri",
		field: "hy",
		digits: 2,
		pad: true,
		encode: (y) => ((y % 100) + 100) % 100,
	}),
	createNameToken({
		token: "iMMMM",
		family: "hijri",
		field: "hm",
		namesByLocale: HIJRI_MONTHS_NAME,
	}),
	createNameToken({
		token: "iMMM",
		family: "hijri",
		field: "hm",
		namesByLocale: HIJRI_MONTHS_NAME,
		abbreviate: true,
	}),
	createNumericToken({ token: "iMM", family: "hijri", field: "hm", digits: 2, pad: true }),
	createNumericToken({ token: "iM", family: "hijri", field: "hm", digits: 2, pad: false }),
	createNumericToken({ token: "iDD", family: "hijri", field: "hd", digits: 2, pad: true }),
	createNumericToken({ token: "iD", family: "hijri", field: "hd", digits: 2, pad: false }),
];

const to12Hour = (hour: number): number => {
	const mod = Math.trunc(hour) % 12;
	return mod === 0 ? 12 : mod;
};

export const timeTokens: TTokenDefinition[] = [
	createNumericToken({ token: "HH", family: "between", field: "hour", digits: 2, pad: true }),
	createNumericToken({ token: "H", family: "between", field: "hour", digits: 2, pad: false }),
	createNumericToken({
		token: "hh",
		family: "between",
		field: "hour",
		digits: 2,
		pad: true,
		encode: to12Hour,
	}),
	createNumericToken({
		token: "h",
		family: "between",
		field: "hour",
		digits: 2,
		pad: false,
		encode: to12Hour,
	}),
	createNumericToken({ token: "mm", family: "between", field: "minute", digits: 2, pad: true }),
	createNumericToken({ token: "m", family: "between", field: "minute", digits: 2, pad: false }),
	createNumericToken({ token: "ss", family: "between", field: "second", digits: 2, pad: true }),
	createNumericToken({ token: "s", family: "between", field: "second", digits: 2, pad: false }),
	{
		token: "A",
		family: "between",
		field: "hour",
		format: (ctx, locale = "en") => {
			if (ctx.hour === undefined || Number.isNaN(ctx.hour)) return null;
			const isAm = ctx.hour < 12;
			if (locale === "fa") return isAm ? "ق.ظ" : "ب.ظ";
			return isAm ? "AM" : "PM";
		},
		regexFragment: () => "(AM|PM|ق\\.ظ|ب\\.ظ)",
		parseValue: () => null,
	},
	{
		token: "a",
		family: "between",
		field: "hour",
		format: (ctx, locale = "en") => {
			if (ctx.hour === undefined || Number.isNaN(ctx.hour)) return null;
			const isAm = ctx.hour < 12;
			if (locale === "fa") return isAm ? "ق.ظ" : "ب.ظ";
			return isAm ? "am" : "pm";
		},
		regexFragment: () => "(am|pm|ق\\.ظ|ب\\.ظ)",
		parseValue: () => null,
	},
];

function createPlaceholderTokenRegistry(): TokenRegistry {
	const registry = new TokenRegistry();

	for (const definition of [
		...defaultTokenRegistry.all(),
		...extraWeekdayTokens,
		...hijriTokens,
		...timeTokens,
	]) {
		registry.register(definition);
	}

	return registry;
}

function createTimeOnlyTokenRegistry(): TokenRegistry {
	const registry = new TokenRegistry();

	for (const definition of timeTokens) {
		registry.register(definition);
	}

	return registry;
}

export const placeholderTokenRegistry = createPlaceholderTokenRegistry();
export const timeOnlyTokenRegistry = createTimeOnlyTokenRegistry();

export function formatPlaceholderPattern(
	pattern: string,
	context: TDateEngineContext,
	locale: TLocale = "en",
): string | null {
	if (!pattern.trim()) return null;

	const segments = tokenize(pattern, placeholderTokenRegistry, "standard");
	let hasToken = false;
	let result = "";

	for (const segment of segments) {
		if (segment.type === "literal") {
			result += segment.value;
			continue;
		}

		hasToken = true;
		const value = segment.token.format(context, locale);
		if (value === null) return null;
		result += value;
	}

	return hasToken ? result : null;
}

export function formatTimeOnlyPattern(
	pattern: string,
	context: TDateEngineContext,
	locale: TLocale = "en",
): string | null {
	if (!pattern.trim()) return null;

	const segments = tokenize(pattern, timeOnlyTokenRegistry, "standard");
	let hasToken = false;
	let result = "";

	for (const segment of segments) {
		if (segment.type === "literal") {
			if (!segment.escaped && /[A-Za-z]/.test(segment.value)) {
				return null;
			}
			result += segment.value;
			continue;
		}

		hasToken = true;
		const value = segment.token.format(context, locale);
		if (value === null) return null;
		result += value;
	}

	return hasToken ? result : null;
}
