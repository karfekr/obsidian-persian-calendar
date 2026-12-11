import type { TDirection, TLocale, TPrimaryCalendar, TSetting } from "src/types";
import { toFaNumber } from "src/utils/formatters";

/** "auto" follows the plugin language: fa -> rtl, en -> ltr. */
export function resolveCalendarDirection(
	setting: Pick<TSetting, "calendarDirection" | "language">,
): TDirection {
	if (setting.calendarDirection === "ltr" || setting.calendarDirection === "rtl") {
		return setting.calendarDirection;
	}

	return setting.language === "fa" ? "rtl" : "ltr";
}

/** Which calendar owns the big number inside each day cell. */
export function resolvePrimaryCalendar(
	setting: Pick<TSetting, "primaryCalendar">,
): TPrimaryCalendar {
	return setting.primaryCalendar === "gregorian" ? "gregorian" : "jalali";
}

/** Persian digits in fa, Latin digits in en. */
export function formatCalendarNumber(value: number | string, locale: TLocale): string {
	return locale === "fa" ? toFaNumber(value) : String(value);
}

/** fa: ۴۸ — en: W48 */
export function formatWeekLabel(weekNumber: number, locale: TLocale): string {
	return locale === "fa" ? toFaNumber(weekNumber) : `W${weekNumber}`;
}

/**
 * Direction of the in-note navigation bar.
 * An explicit "ltr"/"rtl" setting wins; otherwise a Gregorian primary calendar is always
 * left-to-right and a Jalali primary calendar follows the plugin language.
 */
export function resolveNoteNavDirection(
	setting: Pick<TSetting, "calendarDirection" | "language" | "primaryCalendar">,
): TDirection {
	if (setting.calendarDirection === "ltr" || setting.calendarDirection === "rtl") {
		return setting.calendarDirection;
	}

	if (setting.primaryCalendar === "gregorian") return "ltr";

	return setting.language === "fa" ? "rtl" : "ltr";
}