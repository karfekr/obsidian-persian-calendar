import type { TCustomEvent, THijriBase, TSetting } from "src/types";
import {
	calendarDateFromDate,
	calendarDateToDate,
	dateToGregorian,
	dateToHijri,
	dateToJalali,
	gregorianToCalendarDate,
	gregorianToHijri,
	gregorianToJalali,
	hijriMonthLength,
	hijriToCalendarDate,
	hijriToGregorian,
	hijriToJalali,
	jalaliMonthLength,
	jalaliMonthName,
	jalaliToCalendarDate,
	jalaliToGregorian,
	jalaliToHijri,
	seasonName,
} from "src/utils/dateUtils";
import { checkHoliday, dateToEvents } from "src/utils/eventUtils";
import { toEnNumber, toFaNumber } from "src/utils/formatters";

import { noteStorage, profiles } from "../profiles";

export default class ApiService {
	constructor(
		private readonly getSetting?: () => TSetting,
		private readonly getCustomEvents?: () => TCustomEvent[],
		private readonly activeId?: () => string,
	) {}

	private noteSettings() {
		const setting = this.getSetting?.();
		if (!setting) return;
		const list = profiles(setting).map(({ id, name, notes }) => ({
			id,
			name,
			notes: noteStorage(notes),
		}));
		const selected = this.activeId?.();
		const activeProfile = list.find(({ id }) => id === selected) ?? list[0];
		const { dailyNoteFormat, weekCalculation, monthlyNoteNaming, yearlyNoteNaming } = setting;
		return {
			dailyNoteFormat,
			weekCalculation,
			monthlyNoteNaming,
			yearlyNoteNaming,
			weeklyNoteFormat: "YYYY-[W]WW",
			monthlyNoteFormat: monthlyNoteNaming === "gregorian" ? "YYYY-MM" : "jYYYY-jMM",
			profiles: list,
			activeProfile,
		};
	}

	build() {
		return Object.freeze({
			getNoteSettings: () => this.noteSettings(),
			getActiveProfile: () => this.noteSettings()?.activeProfile,
			toEnNumber,
			toFaNumber,
			dateToGregorian: (date: Date) => dateToGregorian(calendarDateFromDate(date)),
			gregorianToDate: (gy: number, gm: number, gd: number) =>
				calendarDateToDate(gregorianToCalendarDate(gy, gm, gd)),
			gregorianToJalali,
			gregorianToHijri,
			dateToJalali: (date: Date) => dateToJalali(calendarDateFromDate(date)),
			jalaliToDate: (jy: number, jm: number, jd: number) =>
				calendarDateToDate(jalaliToCalendarDate(jy, jm, jd)),
			jalaliToGregorian,
			jalaliToHijri,
			jalaliMonthLength,
			dateToHijri: (date: Date, options?: { base?: THijriBase }) =>
				dateToHijri(calendarDateFromDate(date), options),
			hijriToDate: (hy: number, hm: number, hd: number, options?: { base?: THijriBase }) =>
				calendarDateToDate(hijriToCalendarDate(hy, hm, hd, options)),
			hijriToGregorian,
			hijriToJalali,
			hijriMonthLength,
			jalaliMonthName,
			seasonName,
			checkHoliday: (date: Date) => {
				const setting = this.getSetting?.();
				return checkHoliday(calendarDateFromDate(date), {
					hijriBase: setting?.hijriBase,
					customEvents: this.getCustomEvents?.(),
					showCustomEvents: setting?.showCustomEvents,
				});
			},
			dateToEvents: (date: Date, options?: { base?: THijriBase }) => {
				const setting = this.getSetting?.();
				return dateToEvents(calendarDateFromDate(date), {
					showEvents: {
						showIROfficialEvents: true,
						showIRHistoricalEvents: true,
						showIRAncientEvents: true,
						showGlobalEvents: true,
						showShiaEvents: true,
						showSunniEvents: true,
						showCustomEvents: setting?.showCustomEvents ?? true,
					},
					hijriBase: options?.base ?? setting?.hijriBase ?? "iran",
					customEvents: this.getCustomEvents?.(),
				});
			},
		});
	}
}
