import type { CalendarDate } from "@internationalized/date";
import type { TJalali, TWeekCalculationMode } from "src/types";
import {
	dateToEndDayOfJMonthCalendarDate,
	dateToEndDayOfSeasonCalendarDate,
	dateToJalali,
	dateToStartDayOfJMonthCalendarDate,
	dateToStartDayOfSeasonCalendarDate,
	getWeekStartCalculator,
} from "src/utils/dateUtils";

import { newestFirst } from "./model";

export const DATE_FILTERS = ["all", "week", "month", "season"] as const;
export type DateFilter = (typeof DATE_FILTERS)[number];
export type DateRange = { start: TJalali; end: TJalali };

export function getPresetRange(
	filter: Exclude<DateFilter, "all">,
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

export function inDateRange(date: TJalali, { start, end }: DateRange): boolean {
	return newestFirst(date, start) <= 0 && newestFirst(date, end) >= 0;
}
