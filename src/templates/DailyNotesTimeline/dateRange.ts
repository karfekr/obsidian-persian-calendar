import type { CalendarDate } from "@internationalized/date";
import type { TJalali, TWeekCalculationMode } from "src/types";
import {
	checkValidJalali,
	dateToEndDayOfJMonthCalendarDate,
	dateToEndDayOfSeasonCalendarDate,
	dateToJalali,
	dateToStartDayOfJMonthCalendarDate,
	dateToStartDayOfSeasonCalendarDate,
	getWeekStartCalculator,
} from "src/utils/dateUtils";
import { extractDayFormat, toEnNumber } from "src/utils/formatters";

import { newestFirst } from "./model";

export const DATE_FILTERS = ["all", "week", "month", "season", "custom"] as const;
export type DateFilter = (typeof DATE_FILTERS)[number];
export type DateRange = { start: TJalali; end: TJalali };

export function getPresetRange(
	filter: Exclude<DateFilter, "all" | "custom">,
	today: CalendarDate,
	weekCalculation: TWeekCalculationMode,
): DateRange {
	if (filter === "week") {
		const calculator = getWeekStartCalculator(weekCalculation);
		const { jy, weekNumber } = calculator.getWeekNumber(today);
		return {
			start: calculator.getStartOfWeek(jy, weekNumber),
			end: calculator.getEndOfWeek(jy, weekNumber),
		};
	}

	const [start, end] =
		filter === "month"
			? [dateToStartDayOfJMonthCalendarDate(today), dateToEndDayOfJMonthCalendarDate(today)]
			: [dateToStartDayOfSeasonCalendarDate(today), dateToEndDayOfSeasonCalendarDate(today)];
	return { start: dateToJalali(start), end: dateToJalali(end) };
}

function parseJalaliDate(value: string): TJalali | null {
	const parsed = extractDayFormat(toEnNumber(value.trim()));
	if (!parsed) return null;
	const { year: jy, month: jm, day: jd } = parsed;
	return checkValidJalali(jy, jm, jd) ? { jy, jm, jd } : null;
}

export function parseCustomRange(from: string, to: string): DateRange | null {
	const start = parseJalaliDate(from);
	const end = parseJalaliDate(to);
	return start && end && newestFirst(start, end) >= 0 ? { start, end } : null;
}

export function inDateRange(date: TJalali, { start, end }: DateRange): boolean {
	return newestFirst(date, start) <= 0 && newestFirst(date, end) >= 0;
}
