import { normalizeTimelinePreferences } from "src/templates/DailyNotesTimeline/state";
import { DEFAULT_SETTING } from "src/constants/setting";
import { t } from "src/languages";
import { validateProfiles } from "../profiles";
import type { TSetting, TWeekDays } from "src/types";
import { tokenize } from "persian-date-engine";

// Time tokens were added in persian-date-engine@1.0.1 and were plain text in v3/v4 folder paths.
function isTimeField(field: string): boolean {
	return field === "hour" || field === "minute" || field === "second";
}

const LEGACY_PATH_KEYS = [
	"dailyNotesPath",
	"weeklyNotesPath",
	"monthlyNotesPath",
	"seasonalNotesPath",
	"yearlyNotesPath",
] as const satisfies readonly (keyof TSetting)[];

type TPathKey = (typeof LEGACY_PATH_KEYS)[number];

export function migrateLegacyPathPattern(pattern: string): string {
	const segments = tokenize(pattern, { mode: "standard" });

	return segments
		.map((segment) => {
			if (segment.type === "literal") {
				return segment.escaped ? `[${segment.value}]` : segment.value;
			}

			if (isTimeField(segment.token.field)) {
				return segment.token.token;
			}

			// Legacy v3 folder paths only evaluated Jalali tokens; non-Jalali tokens (e.g. D, M in Daily/Monthly) were literals.
			return segment.token.family === "jalali" ? segment.token.token : `[${segment.token.token}]`;
		})
		.join("");
}

export function migrateLegacyPathPatterns(
	setting: TSetting,
	keys: readonly TPathKey[] = LEGACY_PATH_KEYS,
): TSetting {
	const migrated = { ...setting };

	for (const key of keys) {
		migrated[key] = migrateLegacyPathPattern(migrated[key]);
	}

	return migrated;
}

export function migrateV4PathPatternToV5(pattern: string): string {
	const segments = tokenize(pattern, { mode: "standard" });

	return segments
		.map((segment) => {
			if (segment.type === "literal") {
				return segment.value;
			}

			if (isTimeField(segment.token.field)) {
				return segment.token.token;
			}

			return `[${segment.token.token}]`;
		})
		.join("");
}

export function migrateV4PathPatternsToV5(
	setting: TSetting,
	keys: readonly TPathKey[] = LEGACY_PATH_KEYS,
): TSetting {
	const migrated = { ...setting };

	for (const key of keys) {
		migrated[key] = migrateV4PathPatternToV5(migrated[key]);
	}

	return migrated;
}

type LegacyWeekendDays = "thursday-friday" | "friday" | "friday-saturday";

export type RawStoredSettings = Omit<Partial<TSetting>, "weekendDays"> & {
	weekendDays?: TWeekDays | LegacyWeekendDays;
	legacyPlaceholdersMigrationSeen?: unknown;
	legacyPlaceholdersMigrated?: unknown;
	placeholderDeprecationNoticeSeen?: unknown;
};

const calendars = ["jalali", "gregorian"];
const locales = ["en", "fa"];
const choices = {
	language: locales,
	liveExpressionOutputLanguage: locales,
	liveExpressionNumeralLanguage: locales,
	primaryCalendar: [...calendars, "hijri"],
	hijriBase: ["iran", "umalqura"],
	dateFormat: calendars,
	monthlyNoteNaming: calendars,
	yearlyNoteNaming: calendars,
	weekCalculation: [
		"jalali-first-day-of-year",
		"jalali-first-week-start",
		"gregorian-first-day-of-year",
		"gregorian-first-week-start",
	],
} satisfies Partial<Record<keyof TSetting, string[]>>;

function unsafePath(value: string) {
	return /(?:^|[\\/])\.\.(?:[\\/]|$)|\p{Cc}/u.test(value);
}

function invalid(key: string): never {
	throw Error(t("notice.error.invalidSettings") + " " + key);
}

function validateStored(data: unknown): asserts data is RawStoredSettings {
	if (!data || typeof data !== "object" || Array.isArray(data)) invalid("data.json");
	const stored = data as Record<string, unknown>;
	for (const [key, value] of Object.entries({
		...DEFAULT_SETTING,
		legacyPathPatternsMigrated: false,
		bracketedPathPatternsMigrated: false,
		lastSeenVersion: "",
	})) {
		if (typeof value !== "object" && key in stored && typeof stored[key] !== typeof value)
			invalid(key);
		const input = stored[key];
		if (
			typeof input === "string" &&
			(key.endsWith("Path") || key === "dailyNoteFormat") &&
			unsafePath(input)
		)
			invalid(key);
	}
	if (typeof stored.dailyNoteFormat === "string" && !stored.dailyNoteFormat.trim())
		invalid("dailyNoteFormat");
	for (const [key, allowed] of Object.entries(choices)) {
		if (key in stored && !allowed.some((value) => value === stored[key])) invalid(key);
	}
	const sources = stored.vaultEventSources;
	if (
		sources !== undefined &&
		(!Array.isArray(sources) ||
			sources.some(
				(source: Record<string, unknown>) =>
					!source ||
					typeof source.id !== "string" ||
					!source.id.trim() ||
					typeof source.path !== "string" ||
					!source.path.trim() ||
					unsafePath(source.path) ||
					!choices.primaryCalendar.some((calendar) => calendar === source.calendar) ||
					typeof source.enabled !== "boolean",
			))
	)
		invalid("vaultEventSources");
}

function migrateWeekendDays(value: RawStoredSettings["weekendDays"]): TWeekDays {
	const days = { ...DEFAULT_SETTING.weekendDays };
	if (value === undefined) return days;
	if (typeof value === "string") {
		if (!["thursday-friday", "friday", "friday-saturday"].includes(value)) invalid("weekendDays");
		days.thursday = value === "thursday-friday";
		days.saturday = value === "friday-saturday";
		return days;
	}
	if (!value || typeof value !== "object" || Array.isArray(value)) invalid("weekendDays");
	for (const day of Object.keys(days) as (keyof TWeekDays)[]) {
		if (!(day in value)) continue;
		if (typeof value[day] !== "boolean") invalid("weekendDays." + day);
		days[day] = value[day];
	}
	return days;
}

export function applySettingsMigrations(rawStoredData: unknown): TSetting {
	if (rawStoredData !== null) validateStored(rawStoredData);
	if (rawStoredData?.profiles !== undefined) {
		if (
			rawStoredData.legacyPathPatternsMigrated !== true ||
			rawStoredData.bracketedPathPatternsMigrated !== true
		)
			throw Error(t("profiles.invalid"));
		if (rawStoredData.profiles?.version !== 1) invalid("profiles.version");
		validateProfiles(rawStoredData as TSetting);
	}
	const {
		weekendDays,
		legacyPlaceholdersMigrationSeen: _legacySeen,
		legacyPlaceholdersMigrated: _legacyMigrated,
		placeholderDeprecationNoticeSeen: _noticeSeen,
		...stored
	} = rawStoredData ?? {};
	let result = {
		...DEFAULT_SETTING,
		...stored,
		timeline: normalizeTimelinePreferences(stored.timeline),
		weekendDays: migrateWeekendDays(weekendDays),
		vaultEventSources: stored.vaultEventSources ?? [],
	};

	if (rawStoredData === null) {
		result.legacyPathPatternsMigrated = true;
		result.bracketedPathPatternsMigrated = true;
		result.dismissPlaceholderDeprecationNotice = false;
		return result;
	}

	result.dismissPlaceholderDeprecationNotice =
		rawStoredData.dismissPlaceholderDeprecationNotice === true;

	const storedPathKeys = LEGACY_PATH_KEYS.filter((key) => rawStoredData[key] !== undefined);

	if (rawStoredData.legacyPathPatternsMigrated !== true) {
		result = migrateLegacyPathPatterns(result, storedPathKeys);
		result.legacyPathPatternsMigrated = true;
	}

	if (rawStoredData.bracketedPathPatternsMigrated !== true) {
		result = migrateV4PathPatternsToV5(result, storedPathKeys);
		result.bracketedPathPatternsMigrated = true;
	}

	if (rawStoredData.dailyNoteFormat === undefined) {
		result.dailyNoteFormat = result.dateFormat === "jalali" ? "jYYYY-jMM-jDD" : "YYYY-MM-DD";
	}

	return result;
}
