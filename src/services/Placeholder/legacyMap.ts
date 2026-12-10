import type { CalendarDate } from "@internationalized/date";
import type PersianCalendarPlugin from "src/main";
import type { TBuildContext } from "src/types";
import {
	dashToEndDayOfJMonthDash,
	dashToEndDayOfSeasonDash,
	dashToEndDayOfWeekDash,
	dashToEndDayOfYearDash,
	dashToJMonthDash,
	dashToJMonthName,
	dashToJWeekDash,
	dashToSeasonDash,
	dashToSeasonName,
	dashToStartDayOfJMonthDash,
	dashToStartDayOfSeasonDash,
	dashToStartDayOfWeekDash,
	dashToStartDayOfYearDash,
	dateToDash,
	dateToJMonthDash,
	dateToJWeekDash,
	dateToJYearDash,
	dateToSeasonDash,
} from "src/utils/dashUtils";
import {
	dateToDayOfMonth,
	dateToDaysPassedJMonth,
	dateToDaysPassedJYear,
	dateToDaysPassedSeason,
	dateToDaysRemainingJMonth,
	dateToDaysRemainingJYear,
	dateToDaysRemainingSeason,
	dateToMonthName,
	dateToSeasonName,
	dateToWeekdayName,
	getWeekStartCalculator,
} from "src/utils/dateUtils";
import { dashToEvents, dateToEvents, eventsToString } from "src/utils/eventUtils";
import { extractWeekFormat, extractYearFormat } from "src/utils/formatters";
import { getBoundaryDateForCalendarDate, getEventLookupOptions } from "./periodResolver";

/**
 * Builds the 40-entry legacy Persian placeholder map for a note context.
 */
export function buildLegacyPlaceholderMap(
	plugin: PersianCalendarPlugin,
	{ currentDate, fileName, fileDate, baseDate }: TBuildContext,
): Map<string, string | number | boolean | null | undefined> {
	const fromFile = <T>(fn: (d: CalendarDate) => T): T | null => (fileDate ? fn(fileDate) : null);
	const fromFileOrToday = <T>(fn: (d: CalendarDate) => T): T => fn(fileDate ?? currentDate);
	const weekOptions = { mode: plugin.setting.weekCalculation };
	const weekNumber = (date: CalendarDate) =>
		getWeekStartCalculator(plugin.setting.weekCalculation).getWeekNumber(date).weekNumber;
	const eventOptions = getEventLookupOptions(plugin);

	return new Map<string, string | number | null | undefined>([
		["{{تاریخ شمسی جاری}}", dateToDash(currentDate, "jalali")],
		["{{تاریخ میلادی جاری}}", dateToDash(currentDate, "gregorian")],
		["{{تاریخ قمری جاری}}", dateToDash(currentDate, "hijri")],
		["{{روز هفته جاری}}", dateToWeekdayName(currentDate)],
		["{{شماره هفته جاری}}", weekNumber(currentDate)],
		["{{نام ماه جاری}}", dateToMonthName(currentDate)],
		["{{روز ماه جاری}}", dateToDayOfMonth(currentDate)],
		["{{ماه جاری}}", dateToJMonthDash(currentDate)],
		["{{نام فصل جاری}}", dateToSeasonName(currentDate)],
		["{{فصل جاری}}", dateToSeasonDash(currentDate)],
		["{{سال جاری}}", dateToJYearDash(currentDate)],
		["{{مناسبت جاری}}", eventsToString(dateToEvents(currentDate, eventOptions))],

		["{{تاریخ شمسی یادداشت}}", fromFile((d) => dateToDash(d, "jalali"))],
		["{{تاریخ میلادی یادداشت}}", fromFile((d) => dateToDash(d, "gregorian"))],
		["{{تاریخ قمری یادداشت}}", fromFile((d) => dateToDash(d, "hijri"))],
		["{{روز هفته یادداشت}}", fromFile(dateToWeekdayName)],
		[
			"{{شماره هفته یادداشت}}",
			fileDate ? weekNumber(fileDate) : (extractWeekFormat(fileName)?.week ?? null),
		],
		[
			"{{نام ماه یادداشت}}",
			fileDate ? dateToMonthName(fileDate) : dashToJMonthName(fileName, baseDate),
		],
		["{{روز ماه یادداشت}}", fromFile(dateToDayOfMonth)],
		[
			"{{ماه یادداشت}}",
			fileDate ? dateToJMonthDash(fileDate) : dashToJMonthDash(fileName, baseDate),
		],
		[
			"{{نام فصل یادداشت}}",
			fileDate ? dateToSeasonName(fileDate) : dashToSeasonName(fileName, baseDate),
		],
		[
			"{{فصل یادداشت}}",
			fileDate ? dateToSeasonDash(fileDate) : dashToSeasonDash(fileName, baseDate),
		],
		["{{سال یادداشت}}", fileDate ? dateToJYearDash(fileDate) : extractYearFormat(fileName)],
		[
			"{{مناسبت یادداشت}}",
			eventsToString(
				fileDate
					? dateToEvents(fileDate, eventOptions)
					: dashToEvents(fileName, baseDate, eventOptions),
			),
		],

		["{{روزهای گذشته سال}}", fromFileOrToday(dateToDaysPassedJYear)],
		["{{روزهای باقیمانده سال}}", fromFileOrToday(dateToDaysRemainingJYear)],
		["{{روزهای گذشته فصل}}", fromFileOrToday(dateToDaysPassedSeason)],
		["{{روزهای باقیمانده فصل}}", fromFileOrToday(dateToDaysRemainingSeason)],
		["{{روزهای گذشته ماه}}", fromFileOrToday(dateToDaysPassedJMonth)],
		["{{روزهای باقیمانده ماه}}", fromFileOrToday(dateToDaysRemainingJMonth)],

		[
			"{{اول هفته}}",
			fileDate
				? dateToDash(getBoundaryDateForCalendarDate(plugin, fileDate, "week.start"), baseDate)
				: dashToStartDayOfWeekDash(fileName, baseDate, weekOptions),
		],
		[
			"{{آخر هفته}}",
			fileDate
				? dateToDash(getBoundaryDateForCalendarDate(plugin, fileDate, "week.end"), baseDate)
				: dashToEndDayOfWeekDash(fileName, baseDate, weekOptions),
		],
		["{{هفته جاری}}", dateToJWeekDash(currentDate, undefined, weekOptions)],
		[
			"{{هفته یادداشت}}",
			fileDate
				? dateToJWeekDash(fileDate, undefined, weekOptions)
				: dashToJWeekDash(fileName, baseDate, weekOptions),
		],

		[
			"{{اول سال}}",
			fileDate
				? dateToDash(getBoundaryDateForCalendarDate(plugin, fileDate, "year.start"), baseDate)
				: dashToStartDayOfYearDash(fileName, baseDate),
		],
		[
			"{{آخر سال}}",
			fileDate
				? dateToDash(getBoundaryDateForCalendarDate(plugin, fileDate, "year.end"), baseDate)
				: dashToEndDayOfYearDash(fileName, baseDate),
		],
		[
			"{{اول ماه}}",
			fileDate
				? dateToDash(getBoundaryDateForCalendarDate(plugin, fileDate, "month.start"), baseDate)
				: dashToStartDayOfJMonthDash(fileName, baseDate),
		],
		[
			"{{آخر ماه}}",
			fileDate
				? dateToDash(getBoundaryDateForCalendarDate(plugin, fileDate, "month.end"), baseDate)
				: dashToEndDayOfJMonthDash(fileName, baseDate),
		],
		[
			"{{اول فصل}}",
			fileDate
				? dateToDash(getBoundaryDateForCalendarDate(plugin, fileDate, "season.start"), baseDate)
				: dashToStartDayOfSeasonDash(fileName, baseDate),
		],
		[
			"{{آخر فصل}}",
			fileDate
				? dateToDash(getBoundaryDateForCalendarDate(plugin, fileDate, "season.end"), baseDate)
				: dashToEndDayOfSeasonDash(fileName, baseDate),
		],
	]);
}
