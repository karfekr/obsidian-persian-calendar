import { HIJRI_MONTHS_NAME } from "src/constants";
import type { TDateEngineContext, TLocale } from "src/types";
import { FormatError, format, tokenize } from "persian-date-engine";

const HIJRI_SCAN_REGEX = /\[[^\]]*\]|iYYYY|iMMMM|iMMM|iYY|iMM|iDD|iM|iD/g;

function isTimeField(field: string): boolean {
	return field === "hour" || field === "minute" || field === "second";
}

function formatNumeric(
	raw: number | undefined,
	digits: number,
	pad: boolean,
	encode?: (value: number) => number,
): string | null {
	if (raw === undefined || !Number.isFinite(raw)) return null;
	const truncated = Math.trunc(raw);
	const value = encode ? encode(truncated) : truncated;
	if (!Number.isFinite(value)) return null;
	const str = String(Math.trunc(value));
	return pad ? str.padStart(digits, "0") : str;
}

function formatHijriMonthName(
	raw: number | undefined,
	locale: TLocale,
	abbreviate: boolean,
): string | null {
	const names = HIJRI_MONTHS_NAME[locale];
	if (!names || raw === undefined || !Object.hasOwn(names, raw)) return null;
	const name = names[raw];
	if (!name) return null;
	return abbreviate && locale === "en" ? name.slice(0, 3) : name;
}

function formatHijriToken(
	token: string,
	context: TDateEngineContext,
	locale: TLocale,
): string | null {
	switch (token) {
		case "iYYYY":
			return formatNumeric(context.hy, 4, true);
		case "iYY":
			return formatNumeric(context.hy, 2, true, (y) => ((y % 100) + 100) % 100);
		case "iMMMM":
			return formatHijriMonthName(context.hm, locale, false);
		case "iMMM":
			return formatHijriMonthName(context.hm, locale, true);
		case "iMM":
			return formatNumeric(context.hm, 2, true);
		case "iM":
			return formatNumeric(context.hm, 2, false);
		case "iDD":
			return formatNumeric(context.hd, 2, true);
		case "iD":
			return formatNumeric(context.hd, 2, false);
		default:
			return null;
	}
}

export function getPlaceholderTokenFields(pattern: string, includeNonTime: boolean): string[] {
	const fields: string[] = [];
	const segments = tokenize(pattern, { mode: "standard" });
	for (const segment of segments) {
		if (segment.type === "literal") continue;
		if (!includeNonTime && !isTimeField(segment.token.field)) continue;
		fields.push(segment.token.field);
	}
	return fields;
}

export function formatPlaceholderPattern(
	pattern: string,
	context: TDateEngineContext,
	locale: TLocale = "en",
): string | null {
	if (!pattern.trim()) return null;

	let hasToken = false;
	let result = "";
	let lastIndex = 0;

	const appendBuiltInChunk = (chunk: string): boolean => {
		if (!chunk) return true;
		const segments = tokenize(chunk, { mode: "standard" });
		for (const segment of segments) {
			if (segment.type === "literal") {
				result += segment.value;
				continue;
			}
			hasToken = true;
			const value = segment.token.format(context, locale);
			if (value === null) return false;
			result += value;
		}
		return true;
	};

	for (const match of pattern.matchAll(HIJRI_SCAN_REGEX)) {
		const matched = match[0];
		const index = match.index;
		if (index > lastIndex) {
			if (!appendBuiltInChunk(pattern.slice(lastIndex, index))) return null;
		}

		if (matched.startsWith("[")) {
			result += matched.slice(1, -1);
		} else {
			const value = formatHijriToken(matched, context, locale);
			if (value === null) return null;
			hasToken = true;
			result += value;
		}

		lastIndex = index + matched.length;
	}

	if (lastIndex < pattern.length) {
		if (!appendBuiltInChunk(pattern.slice(lastIndex))) return null;
	}

	return hasToken ? result : null;
}

export function formatTimeOnlyPattern(
	pattern: string,
	context: TDateEngineContext,
	locale: TLocale = "en",
): string | null {
	if (!pattern.trim()) return null;

	const segments = tokenize(pattern, { mode: "standard" });
	let hasToken = false;

	for (const segment of segments) {
		if (segment.type === "literal") {
			if (!segment.escaped && /[A-Za-z]/.test(segment.value)) {
				return null;
			}
			continue;
		}
		if (!isTimeField(segment.token.field)) {
			return null;
		}
		hasToken = true;
	}

	if (!hasToken) return null;

	try {
		return format(pattern, context, { mode: "standard", locale });
	} catch (error) {
		if (error instanceof FormatError) return null;
		throw error;
	}
}
