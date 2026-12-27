import { parseYaml } from "obsidian";
import { DEFAULT_SETTING } from "src/constants";
import { t } from "src/languages";
import type NoteService from "src/services/NoteService";
import { profiles } from "src/services/profiles";
import type { TSetting, TWeekDays } from "src/types";
import { checkValidJalali, dateToJalali, jalaliToCalendarDate } from "src/utils/dateUtils";
import type { CalendarDisplayOptions } from "../CalendarView/CalendarRenderer";

const settingFlags = [
	"showHolidays",
	"showJalaliDates",
	"showHijriDates",
	"showIROfficialEvents",
	"showIRHistoricalEvents",
	"showIRAncientEvents",
	"showGlobalEvents",
	"showShiaEvents",
	"showSunniEvents",
	"showCustomEvents",
] as const;

const displayFlags = [
	"showTooltips",
	"showEvents",
	"showWeekNumbers",
	"showNavigation",
	"interactive",
] as const;
const legacyDisplayOverrides = ["showSeasonalNotes", "showWeeklyNotes"] as const;
const weekdays = Object.keys(DEFAULT_SETTING.weekendDays) as (keyof TWeekDays)[];

type DisplaySettings = Pick<
	TSetting,
	(typeof settingFlags)[number] | "showGeorgianDates" | "weekendDays" | "primaryCalendar"
> & {
	showSeasonalNotes?: boolean;
	showWeeklyNotes?: boolean;
};

export type EmbeddedCalendarConfig = {
	overrides: Partial<DisplaySettings>;
	options: CalendarDisplayOptions;
	profile?: string;
	initial?: { jYear: number; jMonth: number };
};

export class CalendarConfigError extends Error {
	constructor(
		readonly key: string,
		readonly detail?: string,
	) {
		super(key);
	}

	localizedMessage() {
		return t("embeddedCalendar." + this.key).replace("{property}", () => this.detail ?? "");
	}
}

function booleanValue(key: string, value: unknown): boolean {
	if (typeof value !== "boolean") throw new CalendarConfigError("boolean", key);
	return value;
}

export function parseEmbeddedCalendarConfig(source: string): EmbeddedCalendarConfig {
	const config: EmbeddedCalendarConfig = { overrides: {}, options: { embedded: true } };
	if (source.split("\n").every((line) => !line.trim() || line.trimStart().startsWith("#"))) {
		return config;
	}
	let raw: unknown;
	try {
		raw = parseYaml(source);
	} catch {
		throw new CalendarConfigError("yaml");
	}
	if (
		!raw ||
		typeof raw !== "object" ||
		Array.isArray(raw) ||
		Object.prototype.toString.call(raw) !== "[object Object]"
	) {
		throw new CalendarConfigError("mapping");
	}
	for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
		const flag = settingFlags.find((flag) => flag === key);
		const display = displayFlags.find((flag) => flag === key);
		const legacyDisplay = legacyDisplayOverrides.find((flag) => flag === key);
		if (flag) {
			config.overrides[flag] = booleanValue(key, value);
		} else if (legacyDisplay) {
			config.overrides[legacyDisplay] = booleanValue(key, value);
		} else if (display) {
			config.options[display] = booleanValue(key, value);
		} else if (key === "showGregorianDates") {
			config.overrides.showGeorgianDates = booleanValue(key, value);
		} else if (key === "primaryCalendar") {
			if (value !== "jalali" && value !== "gregorian" && value !== "hijri") {
				throw new CalendarConfigError("primaryCalendar");
			}
			config.overrides.primaryCalendar = value;
		} else if (key === "weekendDays") {
			if (!Array.isArray(value) || value.some((day) => !weekdays.some((name) => name === day))) {
				throw new CalendarConfigError("weekendDays");
			}
			config.overrides.weekendDays = Object.fromEntries(
				weekdays.map((day) => [day, value.includes(day)]),
			) as TWeekDays;
		} else if (key === "profile") {
			if (typeof value !== "string" || !value.trim() || value.trim() === "id:") {
				throw new CalendarConfigError("profile");
			}
			config.profile = value.trim();
		} else if (key === "date") {
			const match = typeof value === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
			if (!match) throw new CalendarConfigError("date");
			const [jy, jm, jd] = match.slice(1).map(Number);
			if (!checkValidJalali(jy, jm, jd)) throw new CalendarConfigError("date");
			const roundTrip = dateToJalali(jalaliToCalendarDate(jy, jm, jd));
			if (roundTrip.jy !== jy || roundTrip.jm !== jm || roundTrip.jd !== jd) {
				throw new CalendarConfigError("date");
			}
			config.initial = { jYear: jy, jMonth: jm };
		} else {
			throw new CalendarConfigError("unknown", key);
		}
	}
	return config;
}

export function resolveEmbeddedProfile(
	root: NoteService,
	reference?: string,
): NoteService | undefined {
	if (reference === undefined) return root.current;
	const profile = profiles(root.plugin.setting).find((profile) =>
		reference.startsWith("id:") ? profile.id === reference.slice(3) : profile.name === reference,
	);
	if (!profile) return undefined;
	if (!root.plugin.setting.profiles) return root;
	return root.all.find((service) => service.profile?.id === profile.id);
}
