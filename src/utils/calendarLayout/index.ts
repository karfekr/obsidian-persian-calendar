import type { TDirection, TMonthGridCell, TPrimaryCalendar, TSetting } from "src/types";
import { toArNumber, toFaNumber } from "src/utils/formatters";

/** Direction of the sidebar calendar and the in-note navigation, from the plugin language. */
export function resolveCalendarDirection(setting: Pick<TSetting, "language">): TDirection {
	return setting.language === "fa" ? "rtl" : "ltr";
}

/** Which calendar owns the big number inside each day cell. */
export function resolvePrimaryCalendar(
	setting: Pick<TSetting, "primaryCalendar">,
): TPrimaryCalendar {
	if (setting.primaryCalendar === "gregorian" || setting.primaryCalendar === "hijri") {
		return setting.primaryCalendar;
	}

	return "jalali";
}

/** Calendars shown as small secondary numbers: every enabled calendar except the primary one. */
export function getSecondaryCalendars(
	setting: Pick<
		TSetting,
		"primaryCalendar" | "showJalaliDates" | "showGeorgianDates" | "showHijriDates"
	>,
): TPrimaryCalendar[] {
	const primary = resolvePrimaryCalendar(setting);
	const enabled: Record<TPrimaryCalendar, boolean> = {
		jalali: setting.showJalaliDates,
		gregorian: setting.showGeorgianDates,
		hijri: setting.showHijriDates,
	};

	return (["jalali", "gregorian", "hijri"] as const).filter(
		(calendar) => calendar !== primary && enabled[calendar],
	);
}

/** Day number of a grid cell in the given calendar (Persian digits for Jalali, Arabic digits for Hijri). */
export function formatCellDay(
	cell: Pick<TMonthGridCell, "jd" | "gregorian" | "hijri">,
	calendar: TPrimaryCalendar,
): string {
	if (calendar === "gregorian") return String(cell.gregorian.gd);
	if (calendar === "hijri") return toArNumber(cell.hijri.hd);

	return toFaNumber(cell.jd);
}
