import { CalendarDate, toCalendarDate } from "@internationalized/date";
import { TFile } from "obsidian";
import { Notice } from "src/components";
import { getDirection, t } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import NotePathBuilder from "src/services/NotePathBuilder";
import type {
	TBuildContext,
	TDateEngineContext,
	TDateFormat,
	TJalali,
	TLocale,
	TSuggestProvider,
} from "src/types";
import {
	dashToCalendarDate,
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
	gregorianDashToCalendarDate,
} from "src/utils/dashUtils";
import { parsePattern } from "src/utils/dateEngine";
import {
	checkKabiseh,
	checkValidJalali,
	dateToDayOfMonth,
	dateToDaysPassedJMonth,
	dateToDaysPassedJYear,
	dateToDaysPassedSeason,
	dateToDaysRemainingJMonth,
	dateToDaysRemainingJYear,
	dateToDaysRemainingSeason,
	dateToEndDayOfJMonthCalendarDate,
	dateToEndDayOfSeasonCalendarDate,
	dateToHijri,
	dateToJalali,
	dateToMonthName,
	dateToSeasonName,
	dateToStartDayOfJMonthCalendarDate,
	dateToStartDayOfSeasonCalendarDate,
	dateToWeekdayName,
	getWeekStartCalculator,
	gregorianDayOfWeek,
	gregorianToJalali,
	jalaliToCalendarDate,
	jalaliToSeason,
	nowTehran,
	todayTehran,
} from "src/utils/dateUtils";
import { dashToEvents, dateToEvents, eventsToString } from "src/utils/eventUtils";
import {
	extractMonthFormat,
	extractSeasonFormat,
	extractWeekFormat,
	extractYearFormat,
	toDayFormat,
	toWeekFormat,
} from "src/utils/formatters";
import { PLACEHOLDER_SUGGESTIONS } from "./suggestions";
import { formatPlaceholderPattern, formatTimeOnlyPattern } from "./tokens";

type TPeriodBoundaryKey =
	| "week.start"
	| "week.end"
	| "month.start"
	| "month.end"
	| "season.start"
	| "season.end"
	| "year.start"
	| "year.end";

type TNotePeriod =
	| { type: "weekly"; year: number; week: number }
	| { type: "seasonal"; year: number; season: number }
	| { type: "monthly"; year: number; month: number; isJalali: boolean }
	| { type: "yearly"; year: number; isJalali: boolean };

const DYNAMIC_PLACEHOLDER_REGEX = /\{\{([^{}]+)\}\}/g;
const PERIOD_BOUNDARY_REGEX = /^(week|month|season|year)\.(start|end)(?::(.*))?$/;
const DEFAULT_BOUNDARY_FORMAT = "YYYY-MM-DD";

export default class Placeholder {
	plugin: PersianCalendarPlugin;
	private placeholderPatterns: Map<string, RegExp> = new Map();

	constructor(plugin: PersianCalendarPlugin) {
		this.plugin = plugin;
	}

	public getAllPlaceholderKeys(): string[] {
		return [...PLACEHOLDER_SUGGESTIONS];
	}

	public async getTemplateContent(templatePath: string, targetFile: TFile): Promise<string | null> {
		if (!templatePath.trim()) return null;

		const templateFile = this.plugin.app.vault.getAbstractFileByPath(templatePath);
		if (!templateFile || !(templateFile instanceof TFile)) return null;

		try {
			const templateContent = await this.plugin.app.vault.read(templateFile);
			return this.processPlaceholders(targetFile, templateContent);
		} catch {
			return null;
		}
	}

	public async insertPersianDate(file: TFile) {
		const fileContent = await this.plugin.app.vault.read(file);
		const updatedContent = this.processPlaceholders(file, fileContent);

		if (updatedContent !== fileContent) {
			await this.plugin.app.vault.modify(file, updatedContent);
			Notice(t("notice.success.placeholder"), getDirection());
		}
	}

	private getOrCreatePattern(placeholder: string): RegExp {
		let pattern = this.placeholderPatterns.get(placeholder);
		if (!pattern) {
			const escaped = placeholder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			pattern = new RegExp(escaped, "g");
			this.placeholderPatterns.set(placeholder, pattern);
		}
		return pattern;
	}

	public processPlaceholders(file: TFile, content: string): string {
		const now = nowTehran();
		const context = this.buildContext(file, toCalendarDate(now));

		let result = content;
		for (const [placeholder, value] of this.getPlaceholderMap(context).entries()) {
			if (value === null || !result.includes(placeholder)) continue;

			result = result.replace(this.getOrCreatePattern(placeholder), String(value));
		}

		if (!result.includes("{{")) {
			return result;
		}

		const locale: TLocale = this.plugin.setting.language ?? "en";
		const timeParts = { hour: now.hour, minute: now.minute, second: now.second };
		const notePeriod = context.fileDate ? null : this.resolveNotePeriod(context.fileName);

		return result.replace(DYNAMIC_PLACEHOLDER_REGEX, (match, rawExpression: string) => {
			const evaluated = this.evaluateDynamicPlaceholder(
				rawExpression.trim(),
				context,
				timeParts,
				notePeriod,
				locale,
			);
			return evaluated !== null ? evaluated : match;
		});
	}

	private buildDateEngineContext(
		date: CalendarDate,
		time?: { hour: number; minute: number; second: number },
	): TDateEngineContext {
		const { jy, jm, jd } = dateToJalali(date);
		const { hy, hm, hd } = dateToHijri(date, { base: this.plugin.setting.hijriBase });
		const week = getWeekStartCalculator(this.plugin.setting.weekCalculation).getWeekNumber(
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

	private resolveNotePeriod(fileName: string): TNotePeriod | null {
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
			const isJalali =
				monthMatch.year >= 1200 && monthMatch.year < 1700
					? true
					: monthMatch.year >= 1800 && monthMatch.year <= 2200
						? false
						: this.plugin.setting.dateFormat === "jalali";
			return { type: "monthly", year: monthMatch.year, month: monthMatch.month, isJalali };
		}

		const yearMatch = extractYearFormat(fileName);
		if (yearMatch !== null) {
			const isJalali =
				yearMatch >= 1200 && yearMatch < 1700
					? true
					: yearMatch >= 1800 && yearMatch <= 2200
						? false
						: this.plugin.setting.dateFormat === "jalali";
			return { type: "yearly", year: yearMatch, isJalali };
		}

		return null;
	}

	private buildPeriodEngineContext(period: TNotePeriod): TDateEngineContext {
		switch (period.type) {
			case "weekly": {
				const calculator = getWeekStartCalculator(this.plugin.setting.weekCalculation);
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

	private getBoundaryDateForCalendarDate(
		date: CalendarDate,
		boundary: TPeriodBoundaryKey,
	): CalendarDate {
		switch (boundary) {
			case "week.start": {
				const calculator = getWeekStartCalculator(this.plugin.setting.weekCalculation);
				const { jy: jYear, weekNumber } = calculator.getWeekNumber(date, "sat");
				const { jy, jm, jd } = calculator.getStartOfWeek(jYear, weekNumber, "sat");
				return jalaliToCalendarDate(jy, jm, jd);
			}
			case "week.end": {
				const calculator = getWeekStartCalculator(this.plugin.setting.weekCalculation);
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

	private getBoundaryDateForPeriod(
		period: TNotePeriod,
		boundary: TPeriodBoundaryKey,
	): CalendarDate | null {
		switch (boundary) {
			case "week.start": {
				if (period.type !== "weekly") return null;
				const calculator = getWeekStartCalculator(this.plugin.setting.weekCalculation);
				const { jy, jm, jd } = calculator.getStartOfWeek(period.year, period.week, "sat");
				return jalaliToCalendarDate(jy, jm, jd);
			}
			case "week.end": {
				if (period.type !== "weekly") return null;
				const calculator = getWeekStartCalculator(this.plugin.setting.weekCalculation);
				const { jy, jm, jd } = calculator.getEndOfWeek(period.year, period.week, "sat");
				return jalaliToCalendarDate(jy, jm, jd);
			}
			case "month.start": {
				if (period.type !== "monthly") return null;
				if (period.isJalali) {
					return jalaliToCalendarDate(period.year, period.month, 1);
				}
				return new CalendarDate(period.year, period.month, 1);
			}
			case "month.end": {
				if (period.type !== "monthly") return null;
				if (period.isJalali) {
					return dateToEndDayOfJMonthCalendarDate(
						jalaliToCalendarDate(period.year, period.month, 1),
					);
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
					return dateToEndDayOfSeasonCalendarDate(
						jalaliToCalendarDate(period.year, period.month, 1),
					);
				}
				return null;
			}
			case "year.start": {
				if (period.type === "yearly") {
					return period.isJalali
						? jalaliToCalendarDate(period.year, 1, 1)
						: new CalendarDate(period.year, 1, 1);
				}
				if (period.type === "seasonal") {
					return jalaliToCalendarDate(period.year, 1, 1);
				}
				if (period.type === "monthly") {
					return period.isJalali
						? jalaliToCalendarDate(period.year, 1, 1)
						: new CalendarDate(period.year, 1, 1);
				}
				return null;
			}
			case "year.end": {
				if (period.type === "yearly") {
					return period.isJalali
						? jalaliToCalendarDate(period.year, 12, checkKabiseh(period.year) ? 30 : 29)
						: new CalendarDate(period.year, 12, 31);
				}
				if (period.type === "seasonal") {
					return jalaliToCalendarDate(period.year, 12, checkKabiseh(period.year) ? 30 : 29);
				}
				if (period.type === "monthly") {
					return period.isJalali
						? jalaliToCalendarDate(period.year, 12, checkKabiseh(period.year) ? 30 : 29)
						: new CalendarDate(period.year, 12, 31);
				}
				return null;
			}
		}
	}

	private evaluateScopedExpression(
		scope: "now" | "note",
		expression: string,
		context: TBuildContext,
		time: { hour: number; minute: number; second: number },
		notePeriod: TNotePeriod | null,
		locale: TLocale,
	): string | null {
		if (!expression) return null;

		const targetDate = scope === "now" ? context.currentDate : context.fileDate;

		if (expression === "events") {
			if (targetDate) {
				return eventsToString(
					dateToEvents(targetDate, {
						showEvents: this.plugin.setting,
						hijriBase: this.plugin.setting.hijriBase,
						customEvents: this.plugin.getAllCustomEvents?.(),
					}),
				);
			}
			return eventsToString(
				dashToEvents(context.fileName, context.baseDate, {
					showEvents: this.plugin.setting,
					hijriBase: this.plugin.setting.hijriBase,
					customEvents: this.plugin.getAllCustomEvents?.(),
				}),
			);
		}

		if (expression === "week.id") {
			if (targetDate) {
				return dateToJWeekDash(targetDate, undefined, {
					mode: this.plugin.setting.weekCalculation,
				});
			}
			if (notePeriod?.type === "weekly") {
				return toWeekFormat(notePeriod.year, notePeriod.week);
			}
			return null;
		}

		// Elapsed and remaining day counters
		const counterDate =
			scope === "now" ? context.currentDate : (context.fileDate ?? context.currentDate);
		switch (expression) {
			case "year.elapsed":
				return String(dateToDaysPassedJYear(counterDate));
			case "year.remaining":
				return String(dateToDaysRemainingJYear(counterDate));
			case "season.elapsed":
				return String(dateToDaysPassedSeason(counterDate));
			case "season.remaining":
				return String(dateToDaysRemainingSeason(counterDate));
			case "month.elapsed":
				return String(dateToDaysPassedJMonth(counterDate));
			case "month.remaining":
				return String(dateToDaysRemainingJMonth(counterDate));
		}

		// Period start/end boundaries: e.g. week.start:YYYY-MM-DD
		const boundaryMatch = expression.match(PERIOD_BOUNDARY_REGEX);
		if (boundaryMatch) {
			const boundaryKey = `${boundaryMatch[1]}.${boundaryMatch[2]}` as TPeriodBoundaryKey;
			const format = boundaryMatch[3]?.trim() || DEFAULT_BOUNDARY_FORMAT;

			const boundaryDate = targetDate
				? this.getBoundaryDateForCalendarDate(targetDate, boundaryKey)
				: notePeriod
					? this.getBoundaryDateForPeriod(notePeriod, boundaryKey)
					: null;

			if (!boundaryDate) return null;
			return formatPlaceholderPattern(format, this.buildDateEngineContext(boundaryDate), locale);
		}

		// Direct token formatting
		if (targetDate) {
			return formatPlaceholderPattern(
				expression,
				this.buildDateEngineContext(targetDate, scope === "now" ? time : undefined),
				locale,
			);
		}

		if (scope === "note" && notePeriod) {
			return formatPlaceholderPattern(
				expression,
				this.buildPeriodEngineContext(notePeriod),
				locale,
			);
		}

		return null;
	}

	private evaluateDynamicPlaceholder(
		expression: string,
		context: TBuildContext,
		time: { hour: number; minute: number; second: number },
		notePeriod: TNotePeriod | null,
		locale: TLocale,
	): string | null {
		if (!expression) return null;

		// Scoped {{now:...}}
		if (expression.startsWith("now:")) {
			return this.evaluateScopedExpression(
				"now",
				expression.slice(4).trim(),
				context,
				time,
				notePeriod,
				locale,
			);
		}

		// Scoped {{note:...}}
		if (expression.startsWith("note:")) {
			return this.evaluateScopedExpression(
				"note",
				expression.slice(5).trim(),
				context,
				time,
				notePeriod,
				locale,
			);
		}

		// Obsidian Daily Notes / Core Templates compatibility: {{date}} and {{date:FORMAT}}
		if (expression === "date") {
			const date = context.fileDate ?? context.currentDate;
			const format = this.plugin.setting.dailyNoteFormat || DEFAULT_BOUNDARY_FORMAT;
			return formatPlaceholderPattern(format, this.buildDateEngineContext(date, time), locale);
		}
		if (expression.startsWith("date:")) {
			const format = expression.slice(5).trim();
			if (!format) return null;
			const date = context.fileDate ?? context.currentDate;
			return formatPlaceholderPattern(format, this.buildDateEngineContext(date, time), locale);
		}

		// Obsidian Daily Notes / Core Templates compatibility: {{time}} and {{time:FORMAT}}
		if (expression === "time") {
			return formatPlaceholderPattern(
				"HH:mm",
				this.buildDateEngineContext(context.currentDate, time),
				locale,
			);
		}
		if (expression.startsWith("time:")) {
			const format = expression.slice(5).trim();
			if (!format) return null;
			return formatPlaceholderPattern(
				format,
				this.buildDateEngineContext(context.currentDate, time),
				locale,
			);
		}

		// Obsidian Core Templates compatibility: {{title}}
		if (expression === "title") {
			return context.fileName || null;
		}

		// Bare time-only expressions (always evaluated against current Tehran time), e.g. {{HH:mm:ss}}
		return formatTimeOnlyPattern(expression, time, locale);
	}

	private resolveJalaliFromContext(ctx: TDateEngineContext): TJalali | null {
		if (this.plugin.noteService) {
			return this.plugin.noteService.resolveJalaliFromContext(ctx);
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

	public resolveNoteDate(file: TFile): CalendarDate | null {
		try {
			if (this.plugin.noteService) {
				const dailyDate = this.plugin.noteService.getDailyNoteDate(file);
				if (dailyDate) {
					return jalaliToCalendarDate(dailyDate.jy, dailyDate.jm, dailyDate.jd);
				}
			}

			const pathBuilder = new NotePathBuilder(this.plugin);
			const detectionPattern = pathBuilder.buildDetectionPattern();
			if (detectionPattern && file.path) {
				const parsed = parsePattern(detectionPattern, file.path);
				if (parsed) {
					const jDate = this.resolveJalaliFromContext(parsed);
					if (jDate) {
						return jalaliToCalendarDate(jDate.jy, jDate.jm, jDate.jd);
					}
				}
			}

			const dailyNoteFormat = this.plugin.setting.dailyNoteFormat;
			if (dailyNoteFormat && file.basename) {
				const parsed = parsePattern(dailyNoteFormat, file.basename);
				if (parsed) {
					const jDate = this.resolveJalaliFromContext(parsed);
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
					if (this.plugin.setting.dateFormat === "jalali" && checkValidJalali(y, m, d)) {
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

				const fromDash = dashToCalendarDate(file.basename, this.plugin.setting.dateFormat);
				if (fromDash) return fromDash;
			}

			return null;
		} catch {
			return null;
		}
	}

	public buildContext(file: TFile, currentDate: CalendarDate = todayTehran()): TBuildContext {
		const fileName = file.basename;
		const baseDate = this.plugin.setting.dateFormat;

		return {
			currentDate,
			fileDate: this.resolveNoteDate(file),
			fileName,
			baseDate,
		};
	}

	private getStartOfWeekDash(date: CalendarDate, dateFormat: TDateFormat): string {
		const calculator = getWeekStartCalculator(this.plugin.setting.weekCalculation);
		const { jy: jYear, weekNumber } = calculator.getWeekNumber(date, "sat");
		const { jy, jm, jd, gy, gm, gd } = calculator.getStartOfWeek(jYear, weekNumber, "sat");
		return dateFormat === "jalali" ? toDayFormat(jy, jm, jd) : toDayFormat(gy, gm, gd);
	}

	private getEndOfWeekDash(date: CalendarDate, dateFormat: TDateFormat): string {
		const calculator = getWeekStartCalculator(this.plugin.setting.weekCalculation);
		const { jy: jYear, weekNumber } = calculator.getWeekNumber(date, "sat");
		const { jy, jm, jd, gy, gm, gd } = calculator.getEndOfWeek(jYear, weekNumber, "sat");
		return dateFormat === "jalali" ? toDayFormat(jy, jm, jd) : toDayFormat(gy, gm, gd);
	}

	private getStartOfYearDash(date: CalendarDate, dateFormat: TDateFormat): string {
		const { jy } = dateToJalali(date);
		const startDate = jalaliToCalendarDate(jy, 1, 1);
		return dateToDash(startDate, dateFormat) ?? "";
	}

	private getEndOfYearDash(date: CalendarDate, dateFormat: TDateFormat): string {
		const { jy } = dateToJalali(date);
		const endDay = checkKabiseh(jy) ? 30 : 29;
		const endDate = jalaliToCalendarDate(jy, 12, endDay);
		return dateToDash(endDate, dateFormat) ?? "";
	}

	public getPlaceholderMap({
		currentDate,
		fileName,
		fileDate,
		baseDate,
	}: TBuildContext): Map<string, string | number | boolean | null | undefined> {
		const fromFile = <T>(fn: (d: CalendarDate) => T): T | null => (fileDate ? fn(fileDate) : null);
		const fromFileOrToday = <T>(fn: (d: CalendarDate) => T): T => fn(fileDate ?? currentDate);
		const weekNumber = (date: CalendarDate) =>
			getWeekStartCalculator(this.plugin.setting.weekCalculation).getWeekNumber(date).weekNumber;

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
			[
				"{{مناسبت جاری}}",
				eventsToString(
					dateToEvents(currentDate, {
						showEvents: this.plugin.setting,
						hijriBase: this.plugin.setting.hijriBase,
						customEvents: this.plugin.getAllCustomEvents?.(),
					}),
				),
			],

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
						? dateToEvents(fileDate, {
								showEvents: this.plugin.setting,
								hijriBase: this.plugin.setting.hijriBase,
								customEvents: this.plugin.getAllCustomEvents?.(),
							})
						: dashToEvents(fileName, baseDate, {
								showEvents: this.plugin.setting,
								hijriBase: this.plugin.setting.hijriBase,
								customEvents: this.plugin.getAllCustomEvents?.(),
							}),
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
					? this.getStartOfWeekDash(fileDate, baseDate)
					: dashToStartDayOfWeekDash(fileName, baseDate, {
							mode: this.plugin.setting.weekCalculation,
						}),
			],
			[
				"{{آخر هفته}}",
				fileDate
					? this.getEndOfWeekDash(fileDate, baseDate)
					: dashToEndDayOfWeekDash(fileName, baseDate, {
							mode: this.plugin.setting.weekCalculation,
						}),
			],
			[
				"{{هفته جاری}}",
				dateToJWeekDash(currentDate, undefined, { mode: this.plugin.setting.weekCalculation }),
			],
			[
				"{{هفته یادداشت}}",
				fileDate
					? dateToJWeekDash(fileDate, undefined, { mode: this.plugin.setting.weekCalculation })
					: dashToJWeekDash(fileName, baseDate, { mode: this.plugin.setting.weekCalculation }),
			],

			[
				"{{اول سال}}",
				fileDate
					? this.getStartOfYearDash(fileDate, baseDate)
					: dashToStartDayOfYearDash(fileName, baseDate),
			],
			[
				"{{آخر سال}}",
				fileDate
					? this.getEndOfYearDash(fileDate, baseDate)
					: dashToEndDayOfYearDash(fileName, baseDate),
			],
			[
				"{{اول ماه}}",
				fileDate
					? dateToDash(dateToStartDayOfJMonthCalendarDate(fileDate), baseDate)
					: dashToStartDayOfJMonthDash(fileName, baseDate),
			],
			[
				"{{آخر ماه}}",
				fileDate
					? dateToDash(dateToEndDayOfJMonthCalendarDate(fileDate), baseDate)
					: dashToEndDayOfJMonthDash(fileName, baseDate),
			],
			[
				"{{اول فصل}}",
				fileDate
					? dateToDash(dateToStartDayOfSeasonCalendarDate(fileDate), baseDate)
					: dashToStartDayOfSeasonDash(fileName, baseDate),
			],
			[
				"{{آخر فصل}}",
				fileDate
					? dateToDash(dateToEndDayOfSeasonCalendarDate(fileDate), baseDate)
					: dashToEndDayOfSeasonDash(fileName, baseDate),
			],
		]);
	}

	public toProvider(): TSuggestProvider {
		return {
			trigger: /\{\{[^}]*$/,
			getSuggestions: (query: string) => {
				const normalizedQuery = query.toLowerCase();
				return this.getAllPlaceholderKeys().filter((key) =>
					key.slice(2, -2).toLowerCase().includes(normalizedQuery),
				);
			},
			onSelect: (value: string) => value,
		};
	}
}
