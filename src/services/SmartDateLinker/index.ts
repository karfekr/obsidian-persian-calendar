import type { CalendarDate } from "@internationalized/date";
import type { EditorSuggestContext } from "obsidian";
import { SMART_DATE_LINKS, WEEKDAYS_NAME } from "src/constants";
import type NoteService from "../NoteService";
import type { TNoteNavTarget } from "src/types";
import { jalaliToSeason } from "src/utils/dateUtils";
import type PersianCalendarPlugin from "src/main";
import NotePathBuilder from "src/services/NotePathBuilder";
import type { TLocale, TSuggestProvider } from "src/types";
import {
	dateToDash,
	dateToJMonthDash,
	dateToJWeekDash,
	dateToJYearDash,
	dateToSeasonDash,
} from "src/utils/dashUtils";
import {
	dateToJalali,
	getWeekdayTehran,
	getWeekStartCalculator,
	todayTehran,
} from "src/utils/dateUtils";

export default class SmartDateLinker {
	plugin: PersianCalendarPlugin;
	private readonly pathBuilder: NotePathBuilder;

	constructor(plugin: PersianCalendarPlugin) {
		this.plugin = plugin;
		this.pathBuilder = new NotePathBuilder(plugin);
	}

	private makeOutput(dash: string | null, label: string, link = true): string {
		if (!dash) return label;
		return link ? `[[${dash}|${label}]]` : dash;
	}

	private dateToDashByFormat(date: CalendarDate) {
		return dateToDash(date, this.plugin.setting.dateFormat);
	}

	private scopedLink(service: NoteService, target: TNoteNavTarget, label: string) {
		if (!service.available(target)) return "@" + label;
		return this.makeOutput(service.pathFor(target).slice(0, -3), label);
	}
	private makeDailyOutput(
		date: CalendarDate,
		label: string,
		link: boolean,
		service?: NoteService,
	): string {
		const display = this.dateToDashByFormat(date);
		if (!link) return display ?? label;
		const { jy, jm, jd } = dateToJalali(date);
		if (service) return this.scopedLink(service, { mode: "daily", jy, jm, jd }, label);
		const { filePath } = this.pathBuilder.buildDailyNotePath(jy, jm, jd);
		return `[[${filePath.slice(0, -3)}|${label}]]`;
	}

	private adjustedDate(base: CalendarDate, days = 0, months = 0, years = 0): CalendarDate {
		// Match the existing Gregorian overflow semantics without introducing timestamps.
		let d = base.add({ days });
		if (months)
			d = d
				.set({ day: 1 })
				.add({ months })
				.add({ days: d.day - 1 });
		if (years)
			d = d
				.set({ day: 1 })
				.add({ years })
				.add({ days: d.day - 1 });
		return d;
	}

	formatSmartDate(
		keyword: string,
		date: CalendarDate,
		local: TLocale = "fa",
		link = true,
		service = this.plugin.setting.profiles ? this.plugin.noteService.current : undefined,
	): string {
		const now = date;
		const ERROR_LINK = "تاریخ شناسایی نشد";

		const weekdaysName = WEEKDAYS_NAME[local];
		const regex = /(دوشنبه|یکشنبه|سه‌شنبه|چهارشنبه|پنج‌شنبه|شنبه|جمعه)( بعد| قبل)?/;
		const match = keyword.match(regex);

		if (match) {
			const [, weekdayName, specifier = ""] = match;
			const weekdayEntry = Object.entries(weekdaysName).find(([, name]) => name === weekdayName);
			if (!weekdayEntry) return ERROR_LINK;

			const weekdayIndex = Number(weekdayEntry[0]);
			const todayIndex = getWeekdayTehran(now) === 6 ? 1 : getWeekdayTehran(now) + 2;
			const daysOffset = (weekdayIndex - todayIndex + 7) % 7;
			const extraWeeks = specifier.includes("بعد") ? 7 : specifier.includes("قبل") ? -7 : 0;

			const target = now.add({ days: daysOffset + extraWeeks });

			const label = weekdayName + (specifier ? ` ${specifier.trim()}` : "");
			return this.makeDailyOutput(target, label, link, service);
		}

		const dayOffsets: Record<string, number> = {
			امروز: 0,
			فردا: 1,
			دیروز: -1,
			پریروز: -2,
			پس‌فردا: 2,
		};

		if (keyword in dayOffsets) {
			return this.makeDailyOutput(
				this.adjustedDate(now, dayOffsets[keyword]),
				keyword,
				link,
				service,
			);
		}

		type PeriodConfig = {
			fn: (d: CalendarDate) => string;
			days?: number;
			months?: number;
			years?: number;
		};

		const weekDashFn = (d: CalendarDate) =>
			dateToJWeekDash(d, undefined, { mode: this.plugin.setting.weekCalculation });
		const weekOffsets: Record<string, number> = { "این هفته": 0, "هفته قبل": -7, "هفته بعد": 7 };
		if (keyword in weekOffsets) {
			const target = this.adjustedDate(now, weekOffsets[keyword]);
			if (!link) return weekDashFn(target);
			const { jy, weekNumber } = getWeekStartCalculator(
				this.plugin.setting.weekCalculation,
			).getWeekNumber(target);
			if (service)
				return this.scopedLink(service, { mode: "weekly", weekYear: jy, weekNumber }, keyword);
			const filePath =
				this.plugin.noteService?.getWeeklyNoteFile(jy, weekNumber)?.path ??
				this.pathBuilder.buildWeeklyNotePath(jy, weekNumber).filePath;
			return this.makeOutput(filePath.slice(0, -3), keyword);
		}

		const periodMap: Partial<Record<string, PeriodConfig>> = {
			"این ماه": { fn: dateToJMonthDash },
			"ماه قبل": { fn: dateToJMonthDash, months: -1 },
			"ماه بعد": { fn: dateToJMonthDash, months: 1 },
			"این فصل": { fn: dateToSeasonDash },
			"فصل قبل": { fn: dateToSeasonDash, months: -3 },
			"فصل بعد": { fn: dateToSeasonDash, months: 3 },
			امسال: { fn: dateToJYearDash },
			"سال قبل": { fn: dateToJYearDash, years: -1 },
			"سال بعد": { fn: dateToJYearDash, years: 1 },
		};

		const period = periodMap[keyword];

		if (period) {
			const { fn, days, months, years } = period;

			const adjusted = this.adjustedDate(now, days, months, years);
			if (service && link) {
				const { jy, jm } = dateToJalali(adjusted);
				return this.scopedLink(
					service,
					fn === dateToJMonthDash
						? { mode: "monthly", jy, jm }
						: fn === dateToSeasonDash
							? { mode: "seasonal", jy, seasonNumber: jalaliToSeason(jm) }
							: { mode: "yearly", jy },
					keyword,
				);
			}
			return this.makeOutput(fn(adjusted), keyword, link);
		}

		return ERROR_LINK;
	}

	public toProvider(): TSuggestProvider {
		return {
			trigger: /@\/?[^@\s]*$/,

			getSuggestions: (query: string) => {
				const normalized = query.startsWith("/") ? query.slice(1) : query;
				return SMART_DATE_LINKS.filter((s) => s.startsWith(normalized));
			},

			onSelect: (value: string, ctx: EditorSuggestContext) => {
				const query = typeof ctx === "string" ? ctx : ctx.query;
				const isPlain = query.startsWith("/");

				const owner =
					this.plugin.setting.profiles && !isPlain ? this.plugin.noteService.owner(ctx.file) : null;
				if (typeof owner === "string") return "@" + ctx.query;
				return this.formatSmartDate(value, todayTehran(), "fa", !isPlain, owner?.service);
			},
		};
	}
}
