import { CalendarDate, PersianCalendar, toCalendar } from "@internationalized/date";
import { GREGORIAN_MONTHS } from "persian-date-engine";
import { JALALI_MONTHS_NAME, WEEKDAYS_NAME } from "src/constants";
import type { TDateFormat, TLocale } from "src/types";
import {
	dateToJalali,
	getWeekdayTehran,
	gregorianToCalendarDate,
	jalaliMonthLength,
	jalaliToCalendarDate,
	jalaliToGregorian,
	todayTehran,
} from "src/utils/dateUtils";
import { extractDayFormat, toFaNumber } from "src/utils/formatters";

export const PERSIAN_CALENDAR = new PersianCalendar();

const DATETIME_VALUE_REGEX =
	/^(\d{4}-\d{2}-\d{2})([T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?$/i;

export interface DateTimeParts {
	datePart: string;
	timeSuffix: string;
}

export type DatePickerView = "days" | "months" | "years";

export interface DatePickerDayCell {
	date: CalendarDate;
	day: number;
	month: number;
	year: number;
	isCurrentMonth: boolean;
	isToday: boolean;
	isSelected: boolean;
	isWeekend: boolean;
	gregorian: { gy: number; gm: number; gd: number };
}

export interface DatePickerWeekday {
	index: number;
	short: string;
	full: string;
	isWeekend: boolean;
}

export interface DatePickerMonthChoice {
	month: number;
	name: string;
	isCurrent: boolean;
	isSelected: boolean;
}

export interface DatePickerYearChoice {
	year: number;
	isCurrent: boolean;
	isSelected: boolean;
}

export interface RectLike {
	top: number;
	right: number;
	bottom: number;
	left: number;
	width: number;
	height: number;
}

export interface SizeLike {
	width: number;
	height: number;
}

export interface PopoverPlacement {
	top: number;
	left: number;
	placement: "bottom" | "top";
}

export function formatPickerNumber(value: number, language: TLocale): string {
	return language === "fa" ? toFaNumber(value) : String(value);
}

export function todayJalali(): CalendarDate {
	return toCalendar(todayTehran(), PERSIAN_CALENDAR);
}

export function splitDateTimeValue(value: string | null): DateTimeParts | null {
	const trimmed = value?.trim();
	if (!trimmed) return null;
	const match = trimmed.match(DATETIME_VALUE_REGEX);
	if (!match) return null;
	return {
		datePart: match[1],
		timeSuffix: match[2] ?? "",
	};
}

export function mergeDateWithTimeSuffix(datePart: string, currentValue: string | null): string {
	const timeSuffix = splitDateTimeValue(currentValue)?.timeSuffix ?? "";
	return `${datePart}${timeSuffix}`;
}

export function parseInitialDate(initial: string | null): {
	date: CalendarDate;
	outputMode: TDateFormat;
} {
	if (initial) {
		const datePart = splitDateTimeValue(initial)?.datePart ?? initial;
		const parsed = extractDayFormat(datePart);
		if (parsed) {
			if (parsed.year > 1700) {
				const gregorianDate = gregorianToCalendarDate(parsed.year, parsed.month, parsed.day);
				return {
					date: toCalendar(gregorianDate, PERSIAN_CALENDAR),
					outputMode: "gregorian",
				};
			}
			const jalaliMonth = Math.min(Math.max(1, parsed.month), 12);
			const maxDays = jalaliMonthLength(parsed.year, jalaliMonth);
			const jalaliDay = Math.min(Math.max(1, parsed.day), maxDays);
			return {
				date: new CalendarDate(PERSIAN_CALENDAR, parsed.year, jalaliMonth, jalaliDay),
				outputMode: "jalali",
			};
		}
	}
	return { date: todayJalali(), outputMode: "gregorian" };
}

export function getWeekdayLabels(language: TLocale): DatePickerWeekday[] {
	const weekdays = WEEKDAYS_NAME[language];
	const labels: DatePickerWeekday[] = [];
	for (let index = 1; index <= 7; index++) {
		const full = weekdays[index] ?? "";
		const short = language === "fa" ? full.charAt(0) : full.slice(0, 2);
		labels.push({
			index,
			short,
			full,
			isWeekend: index === 7,
		});
	}
	return labels;
}

export function getPreviousMonth(year: number, month: number): { year: number; month: number } {
	return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

export function getNextMonth(year: number, month: number): { year: number; month: number } {
	return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
}

/**
 * Builds a fixed 6x7 (42-cell) Saturday-first Jalali month matrix using the true previous month length.
 */
export function buildMonthMatrix(
	viewYear: number,
	viewMonth: number,
	selected: CalendarDate,
): DatePickerDayCell[] {
	const firstWeekdayJs = getWeekdayTehran(jalaliToCalendarDate(viewYear, viewMonth, 1));
	const leadingCount = (firstWeekdayJs + 1) % 7;
	const prev = getPreviousMonth(viewYear, viewMonth);
	const prevLength = jalaliMonthLength(prev.year, prev.month);
	const currentLength = jalaliMonthLength(viewYear, viewMonth);
	const next = getNextMonth(viewYear, viewMonth);
	const today = dateToJalali(todayTehran());
	const totalCells = 42;
	const cells: DatePickerDayCell[] = [];

	const pushCell = (year: number, month: number, day: number, isCurrentMonth: boolean) => {
		const date = new CalendarDate(PERSIAN_CALENDAR, year, month, day);
		const col = cells.length % 7;
		cells.push({
			date,
			day,
			month,
			year,
			isCurrentMonth,
			isToday: today.jy === year && today.jm === month && today.jd === day,
			isSelected: selected.year === year && selected.month === month && selected.day === day,
			isWeekend: col === 6,
			gregorian: jalaliToGregorian(year, month, day),
		});
	};

	for (let i = leadingCount - 1; i >= 0; i--) {
		pushCell(prev.year, prev.month, prevLength - i, false);
	}
	for (let day = 1; day <= currentLength; day++) {
		pushCell(viewYear, viewMonth, day, true);
	}
	const trailingCount = totalCells - cells.length;
	for (let day = 1; day <= trailingCount; day++) {
		pushCell(next.year, next.month, day, false);
	}
	return cells;
}

export function buildMonthChoices(
	viewYear: number,
	selected: CalendarDate,
	language: TLocale,
): DatePickerMonthChoice[] {
	const today = dateToJalali(todayTehran());
	const months = JALALI_MONTHS_NAME[language];
	return Array.from({ length: 12 }, (_, idx) => {
		const month = idx + 1;
		return {
			month,
			name: months[month] ?? "",
			isCurrent: today.jy === viewYear && today.jm === month,
			isSelected: selected.year === viewYear && selected.month === month,
		};
	});
}

export function getYearRangeStart(year: number): number {
	return Math.floor(year / 12) * 12;
}

export function buildYearGrid(rangeStart: number, selected: CalendarDate): DatePickerYearChoice[] {
	const today = dateToJalali(todayTehran());
	return Array.from({ length: 12 }, (_, idx) => {
		const year = rangeStart + idx;
		return {
			year,
			isCurrent: today.jy === year,
			isSelected: selected.year === year,
		};
	});
}

export function formatGregorianSummary(
	gregorian: { gy: number; gm: number; gd: number },
	language: TLocale,
): string {
	const monthName = GREGORIAN_MONTHS[language][gregorian.gm] ?? "";
	const day = formatPickerNumber(gregorian.gd, language);
	const year = formatPickerNumber(gregorian.gy, language);
	return `${day} ${monthName} ${year}`;
}

export function formatJalaliAriaLabel(
	cell: DatePickerDayCell,
	weekdayFull: string,
	language: TLocale,
): string {
	const jalaliMonth = JALALI_MONTHS_NAME[language][cell.month] ?? "";
	const jalaliDay = formatPickerNumber(cell.day, language);
	const jalaliYear = formatPickerNumber(cell.year, language);
	const gregorian = formatGregorianSummary(cell.gregorian, language);
	return `${weekdayFull} ${jalaliDay} ${jalaliMonth} ${jalaliYear} (${gregorian})`;
}

/**
 * Computes fixed-position coordinates for an anchored popover, flipping above/below
 * and clamping horizontally to stay within viewport bounds.
 */
export function computePopoverPosition(
	anchor: RectLike,
	popover: SizeLike,
	viewport: SizeLike,
	isRtl: boolean,
	gap = 6,
	margin = 8,
): PopoverPlacement {
	const spaceBelow = viewport.height - anchor.bottom - gap - margin;
	const spaceAbove = anchor.top - gap - margin;
	const placement: "bottom" | "top" =
		spaceBelow >= popover.height || spaceBelow >= spaceAbove ? "bottom" : "top";

	const rawTop = placement === "bottom" ? anchor.bottom + gap : anchor.top - gap - popover.height;
	const maxTop = Math.max(margin, viewport.height - popover.height - margin);
	const top = Math.min(Math.max(margin, rawTop), maxTop);

	const rawLeft = isRtl ? anchor.right - popover.width : anchor.left;
	const maxLeft = Math.max(margin, viewport.width - popover.width - margin);
	const left = Math.min(Math.max(margin, rawLeft), maxLeft);

	return { top, left, placement };
}
