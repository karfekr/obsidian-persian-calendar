import { CalendarDate } from "@internationalized/date";
import type { TFile } from "obsidian";
import type PersianCalendarPlugin from "src/main";
import NotePathBuilder from "src/services/NotePathBuilder";
import type { TDateEngineContext, TJalali } from "src/types";
import { dashToCalendarDate, gregorianDashToCalendarDate } from "src/utils/dashUtils";
import { parsePattern } from "src/utils/dateEngine";
import {
	checkKabiseh,
	checkValidJalali,
	dateToEndDayOfJMonthCalendarDate,
	dateToEndDayOfSeasonCalendarDate,
	dateToHijri,
	dateToJalali,
	dateToStartDayOfJMonthCalendarDate,
	dateToStartDayOfSeasonCalendarDate,
	getWeekStartCalculator,
	gregorianDayOfWeek,
	gregorianToJalali,
	jalaliToCalendarDate,
	jalaliToSeason,
} from "src/utils/dateUtils";
import {
	extractMonthFormat,
	extractSeasonFormat,
	extractWeekFormat,
	extractYearFormat,
} from "src/utils/formatters";

export type TPeriodBoundaryKey =
	| "week.start"
	| "week.end"
	| "month.start"
	| "month.end"
	| "season.start"
	| "season.end"
	| "year.start"
	| "year.end";

export type TNotePeriod =
	| { type: "weekly"; year: number; week: number }
	| { type: "seasonal"; year: number; season: number }
	| { type: "monthly"; year: number; month: number; isJalali: boolean }
	| { type: "yearly"; year: number; isJalali: boolean };

export interface TTimeParts {
	hour: number;
	minute: number;
	second: number;
}

/**
 * Shared options passed into event lookup helpers across legacy and dynamic placeholders.
 */
export function getEventLookupOptions(plugin: PersianCalendarPlugin) {
	return {
		showEvents: plugin.setting,
		hijriBase: plugin.setting.hijriBase,
		customEvents: plugin.getAllCustomEvents?.(),
	};
}

/**
 * Builds a complete Date Engine formatting context for a calendar date and optional time.
 */
export function buildDateEngineContext(
	plugin: PersianCalendarPlugin,
	date: CalendarDate,
	time?: TTimeParts,
): TDateEngineContext {
	const { jy, jm, jd } = dateToJalali(date);
	const { hy, hm, hd } = dateToHijri(date, { base: plugin.setting.hijriBase });
	const week = getWeekStartCalculator(plugin.setting.weekCalculation).getWeekNumber(
		date,
	).weekNumber;
	const season = jalaliToSeason(jm);
	const quarter = Math.floor((date.month - 1) / 3) + 1;
	const dow = gregorianDayOfWeek(date.year, date.month, date.day);

	return {
		gy: date.year,
		gm: date.month,
		gd: date.day,
		jy,
		jm,
		jd,
		hy,
		hm,
		hd,
		week,
		season,
		quarter,
		dow,
		hour: time?.hour,
		minute: time?.minute,
		second: time?.second,
	};
}

/**
 * Detects non-daily periodic note metadata from a note's filename.
 */
export function resolveNotePeriod(
	plugin: PersianCalendarPlugin,
	fileName: string,
): TNotePeriod | null {
	if (!fileName) return null;

	const weekMatch = extractWeekFormat(fileName);
	if (weekMatch) {
		return { type: "weekly", year: weekMatch.year, week: weekMatch.week };
	}

	const seasonMatch = extractSeasonFormat(fileName);
	if (seasonMatch) {
		return { type: "seasonal", year: seasonMatch.year, season: seasonMatch.season };
	}

	const monthMatch = extractMonthFormat(fileName);
	if (monthMatch) {
		const isJalali = plugin.setting.monthlyNoteNaming === "jalali";
		return { type: "monthly", year: monthMatch.year, month: monthMatch.month, isJalali };
	}

	const yearMatch = extractYearFormat(fileName);
	if (yearMatch !== null) {
		const isJalali = plugin.setting.yearlyNoteNaming === "jalali";
		return { type: "yearly", year: yearMatch, isJalali };
	}

	return null;
}

/**
 * Builds a partial Date Engine context suitable for periodic (weekly/monthly/seasonal/yearly) notes.
 */
export function buildPeriodEngineContext(
	plugin: PersianCalendarPlugin,
	period: TNotePeriod,
): TDateEngineContext {
	switch (period.type) {
		case "weekly": {
			const calculator = getWeekStartCalculator(plugin.setting.weekCalculation);
			const start = calculator.getStartOfWeek(period.year, period.week, "sat");
			return {
				week: period.week,
				jy: start.jy,
				jm: start.jm,
				gy: start.gy,
				gm: start.gm,
				season: jalaliToSeason(start.jm),
			};
		}
		case "seasonal":
			return {
				jy: period.year,
				season: period.season,
			};
		case "monthly":
			if (period.isJalali) {
				return {
					jy: period.year,
					jm: period.month,
					season: jalaliToSeason(period.month),
				};
			}
			return {
				gy: period.year,
				gm: period.month,
				quarter: Math.floor((period.month - 1) / 3) + 1,
			};
		case "yearly":
			return period.isJalali ? { jy: period.year } : { gy: period.year };
	}
}

/**
 * Computes a period start/end boundary date relative to a concrete daily CalendarDate.
 */
export function getBoundaryDateForCalendarDate(
	plugin: PersianCalendarPlugin,
	date: CalendarDate,
	boundary: TPeriodBoundaryKey,
): CalendarDate {
	switch (boundary) {
		case "week.start": {
			const calculator = getWeekStartCalculator(plugin.setting.weekCalculation);
			const { jy: jYear, weekNumber } = calculator.getWeekNumber(date, "sat");
			const { jy, jm, jd } = calculator.getStartOfWeek(jYear, weekNumber, "sat");
			return jalaliToCalendarDate(jy, jm, jd);
		}
		case "week.end": {
			const calculator = getWeekStartCalculator(plugin.setting.weekCalculation);
			const { jy: jYear, weekNumber } = calculator.getWeekNumber(date, "sat");
			const { jy, jm, jd } = calculator.getEndOfWeek(jYear, weekNumber, "sat");
			return jalaliToCalendarDate(jy, jm, jd);
		}
		case "month.start":
			return dateToStartDayOfJMonthCalendarDate(date);
		case "month.end":
			return dateToEndDayOfJMonthCalendarDate(date);
		case "season.start":
			return dateToStartDayOfSeasonCalendarDate(date);
		case "season.end":
			return dateToEndDayOfSeasonCalendarDate(date);
		case "year.start": {
			const { jy } = dateToJalali(date);
			return jalaliToCalendarDate(jy, 1, 1);
		}
		case "year.end": {
			const { jy } = dateToJalali(date);
			return jalaliToCalendarDate(jy, 12, checkKabiseh(jy) ? 30 : 29);
		}
	}
}

/**
 * Computes a period start/end boundary date for a weekly/monthly/seasonal/yearly note period.
 */
export function getBoundaryDateForPeriod(
	plugin: PersianCalendarPlugin,
	period: TNotePeriod,
	boundary: TPeriodBoundaryKey,
): CalendarDate | null {
	switch (boundary) {
		case "week.start": {
			if (period.type !== "weekly") return null;
			const calculator = getWeekStartCalculator(plugin.setting.weekCalculation);
			const { jy, jm, jd } = calculator.getStartOfWeek(period.year, period.week, "sat");
			return jalaliToCalendarDate(jy, jm, jd);
		}
		case "week.end": {
			if (period.type !== "weekly") return null;
			const calculator = getWeekStartCalculator(plugin.setting.weekCalculation);
			const { jy, jm, jd } = calculator.getEndOfWeek(period.year, period.week, "sat");
			return jalaliToCalendarDate(jy, jm, jd);
		}
		case "month.start": {
			if (period.type !== "monthly") return null;
			return period.isJalali
				? jalaliToCalendarDate(period.year, period.month, 1)
				: new CalendarDate(period.year, period.month, 1);
		}
		case "month.end": {
			if (period.type !== "monthly") return null;
			if (period.isJalali) {
				return dateToEndDayOfJMonthCalendarDate(jalaliToCalendarDate(period.year, period.month, 1));
			}
			const start = new CalendarDate(period.year, period.month, 1);
			return start.set({ day: start.calendar.getDaysInMonth(start) });
		}
		case "season.start": {
			if (period.type === "seasonal") {
				const startMonth = (period.season - 1) * 3 + 1;
				return jalaliToCalendarDate(period.year, startMonth, 1);
			}
			if (period.type === "monthly" && period.isJalali) {
				return dateToStartDayOfSeasonCalendarDate(
					jalaliToCalendarDate(period.year, period.month, 1),
				);
			}
			return null;
		}
		case "season.end": {
			if (period.type === "seasonal") {
				const startMonth = (period.season - 1) * 3 + 1;
				return dateToEndDayOfSeasonCalendarDate(jalaliToCalendarDate(period.year, startMonth, 1));
			}
			if (period.type === "monthly" && period.isJalali) {
				return dateToEndDayOfSeasonCalendarDate(jalaliToCalendarDate(period.year, period.month, 1));
			}
			return null;
		}
		case "year.start": {
			if (period.type === "weekly") return null;
			const isJalali = period.type === "seasonal" || period.isJalali;
			return isJalali
				? jalaliToCalendarDate(period.year, 1, 1)
				: new CalendarDate(period.year, 1, 1);
		}
		case "year.end": {
			if (period.type === "weekly") return null;
			const isJalali = period.type === "seasonal" || period.isJalali;
			return isJalali
				? jalaliToCalendarDate(period.year, 12, checkKabiseh(period.year) ? 30 : 29)
				: new CalendarDate(period.year, 12, 31);
		}
	}
}

function resolveJalaliFromContext(
	plugin: PersianCalendarPlugin,
	ctx: TDateEngineContext,
): TJalali | null {
	if (plugin.noteService) {
		return plugin.noteService.resolveJalaliFromContext(ctx);
	}
	if (ctx.jy !== undefined && ctx.jm !== undefined && ctx.jd !== undefined) {
		if (!checkValidJalali(ctx.jy, ctx.jm, ctx.jd)) return null;
		return { jy: ctx.jy, jm: ctx.jm, jd: ctx.jd };
	}
	if (ctx.gy !== undefined && ctx.gm !== undefined && ctx.gd !== undefined) {
		try {
			return gregorianToJalali(ctx.gy, ctx.gm, ctx.gd);
		} catch {
			return null;
		}
	}
	return null;
}

/**
 * Resolves a daily note's calendar date from path detection, configured daily format, or standard filename date patterns.
 */
export function resolveNoteDate(plugin: PersianCalendarPlugin, file: TFile): CalendarDate | null {
	try {
		if (plugin.setting.profiles) {
			const owner = plugin.noteService.owner(file);
			if (typeof owner === "string") return null;
			if (owner) {
				const d = owner.info;
				return d.type === "daily" ? jalaliToCalendarDate(d.jy, d.jm, d.jd) : null;
			}
		} else if (plugin.noteService) {
			const dailyDate = plugin.noteService.getDailyNoteDate(file);
			if (dailyDate) {
				return jalaliToCalendarDate(dailyDate.jy, dailyDate.jm, dailyDate.jd);
			}
		}

		const pathBuilder = new NotePathBuilder(plugin);
		const detectionPattern = pathBuilder.buildDetectionPattern();
		if (detectionPattern && file.path) {
			const parsed = parsePattern(detectionPattern, file.path);
			if (parsed) {
				const jDate = resolveJalaliFromContext(plugin, parsed);
				if (jDate) {
					return jalaliToCalendarDate(jDate.jy, jDate.jm, jDate.jd);
				}
			}
		}

		const dailyNoteFormat = plugin.setting.dailyNoteFormat;
		if (dailyNoteFormat && file.basename) {
			const parsed = parsePattern(dailyNoteFormat, file.basename);
			if (parsed) {
				const jDate = resolveJalaliFromContext(plugin, parsed);
				if (jDate) {
					return jalaliToCalendarDate(jDate.jy, jDate.jm, jDate.jd);
				}
			}
		}

		if (file.basename) {
			const match = file.basename.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
			if (match) {
				const y = Number(match[1]);
				const m = Number(match[2]);
				const d = Number(match[3]);
				const padded = `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
				if (y >= 1800 && y <= 2200) {
					return gregorianDashToCalendarDate(padded);
				}
				if (y >= 1200 && y < 1700 && checkValidJalali(y, m, d)) {
					return jalaliToCalendarDate(y, m, d);
				}
				if (plugin.setting.dateFormat === "jalali" && checkValidJalali(y, m, d)) {
					return jalaliToCalendarDate(y, m, d);
				}
				return gregorianDashToCalendarDate(padded);
			}

			const inTextMatch = file.basename.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
			if (inTextMatch) {
				const y = Number(inTextMatch[1]);
				const m = Number(inTextMatch[2]);
				const d = Number(inTextMatch[3]);
				if (y >= 1800 && y <= 2200) {
					return gregorianDashToCalendarDate(inTextMatch[0]);
				}
				if (y >= 1200 && y < 1700 && checkValidJalali(y, m, d)) {
					return jalaliToCalendarDate(y, m, d);
				}
			}

			const fromDash = dashToCalendarDate(file.basename, plugin.setting.dateFormat);
			if (fromDash) return fromDash;
		}

		return null;
	} catch {
		return null;
	}
}
