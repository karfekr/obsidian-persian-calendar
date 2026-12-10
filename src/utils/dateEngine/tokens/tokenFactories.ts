import type { TCalendarFamily, TLocale, TTokenDefinition, TTokenField } from "src/types";
import { escapeRegex } from "../utils";

export function createNumericToken(opts: {
	token: string;
	family: TCalendarFamily;
	field: TTokenField;
	digits: number;
	pad: boolean;
	encode?: (value: number) => number;
}): TTokenDefinition {
	return {
		token: opts.token,
		family: opts.family,
		field: opts.field,
		format: (ctx) => {
			const raw = ctx[opts.field];
			if (raw === undefined || Number.isNaN(raw)) return null;

			const value = opts.encode ? opts.encode(raw) : raw;
			const str = String(Math.trunc(value));

			return opts.pad ? str.padStart(opts.digits, "0") : str;
		},
		regexFragment: () => (opts.pad ? `(\\d{${opts.digits}})` : `(\\d{1,${opts.digits}})`),
		parseValue: (raw) => {
			const num = Number(raw);
			return Number.isFinite(num) ? num : null;
		},
	};
}

export function createNameToken(opts: {
	token: string;
	family: TCalendarFamily;
	field: TTokenField;
	namesByLocale: Record<TLocale, Record<number, string>>;
	abbreviate?: boolean;
}): TTokenDefinition {
	const reverseMapCache = new Map<TLocale, Map<string, number>>();

	const toLabel = (name: string, locale: TLocale) =>
		opts.abbreviate && locale === "en" ? name.slice(0, 3) : name;

	const getReverseMap = (locale: TLocale): Map<string, number> => {
		const cached = reverseMapCache.get(locale);
		if (cached) return cached;

		const names = opts.namesByLocale[locale];
		const map = new Map<string, number>();

		for (const key of Object.keys(names)) {
			const index = Number(key);
			map.set(toLabel(names[index], locale), index);
		}

		reverseMapCache.set(locale, map);
		return map;
	};

	return {
		token: opts.token,
		family: opts.family,
		field: opts.field,

		format: (ctx, locale = "en") => {
			const raw = ctx[opts.field];
			if (raw === undefined) return null;

			const name = opts.namesByLocale[locale][raw];
			return name ? toLabel(name, locale) : null;
		},

		regexFragment: (locale) => {
			const labels = Array.from(getReverseMap(locale).keys()).sort((a, b) => b.length - a.length);

			return `(${labels.map(escapeRegex).join("|")})`;
		},

		parseValue: (raw) => {
			const map = getReverseMap("en");
			return map.has(raw) ? (map.get(raw) as number) : null;
		},
	};
}
