import { normalizeTimelinePreferences } from "src/templates/DailyNotesTimeline/state";
import { DEFAULT_SETTING } from "src/constants/setting";
import { t } from "src/languages";
import { validateProfiles } from "../profiles";
import type { TSetting, TWeekDays } from "src/types";
import { defaultTokenRegistry, tokenize } from "src/utils/dateEngine";

const LEGACY_RECOGNIZED_TOKENS = new Set([
	"jYYYY",
	"jYY",
	"jQQQQ",
	"jQQ",
	"jQ",
	"jMMMM",
	"jMMM",
	"jMM",
	"jM",
	"jDD",
	"jD",
]);

const LEGACY_PATH_KEYS = [
	"dailyNotesPath",
	"weeklyNotesPath",
	"monthlyNotesPath",
	"seasonalNotesPath",
	"yearlyNotesPath",
] as const satisfies readonly (keyof TSetting)[];

type TPathKey = (typeof LEGACY_PATH_KEYS)[number];

export function migrateLegacyPathPattern(pattern: string): string {
	const segments = tokenize(pattern, defaultTokenRegistry, "standard");

	return segments
		.map((segment) => {
			if (segment.type === "literal") {
				return segment.escaped ? `[${segment.value}]` : segment.value;
			}

			return LEGACY_RECOGNIZED_TOKENS.has(segment.token.token)
				? segment.token.token
				: `[${segment.token.token}]`;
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
	const segments = tokenize(pattern, defaultTokenRegistry, "standard");

	return segments
		.map((segment) => {
			if (segment.type === "literal") {
				return segment.value;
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

function migrateWeekendDays(rawStoredData: RawStoredSettings, merged: TSetting): TSetting {
	const legacyWeekendDays = rawStoredData.weekendDays;

	if (
		typeof legacyWeekendDays !== "string" ||
		!["thursday-friday", "friday", "friday-saturday"].includes(legacyWeekendDays)
	) {
		return merged;
	}

	const weekendDays: TWeekDays = {
		saturday: false,
		sunday: false,
		monday: false,
		tuesday: false,
		wednesday: false,
		thursday: false,
		friday: false,
	};

	switch (legacyWeekendDays) {
		case "thursday-friday":
			weekendDays.thursday = true;
			weekendDays.friday = true;
			break;

		case "friday":
			weekendDays.friday = true;
			break;

		case "friday-saturday":
			weekendDays.friday = true;
			weekendDays.saturday = true;
			break;
	}

	return {
		...merged,
		weekendDays,
	};
}

export function applySettingsMigrations(rawStoredData: RawStoredSettings | null): TSetting {
	if (rawStoredData?.profiles !== undefined) {
		if (
			rawStoredData.legacyPathPatternsMigrated !== true ||
			rawStoredData.bracketedPathPatternsMigrated !== true
		)
			throw Error(t("profiles.invalid"));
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
		...(typeof weekendDays === "object" ? { weekendDays } : {}),
	};

	if (rawStoredData === null) {
		result.legacyPathPatternsMigrated = true;
		result.bracketedPathPatternsMigrated = true;
		result.dismissPlaceholderDeprecationNotice = false;
		return result;
	}

	result.dismissPlaceholderDeprecationNotice =
		rawStoredData.dismissPlaceholderDeprecationNotice === true;
	result.enableTasks = rawStoredData.enableTasks === true;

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

	result = migrateWeekendDays(rawStoredData, result);

	return result;
}
