import { t } from "src/languages";
import type { CalendarDate } from "@internationalized/date";
import {
	GREGORIAN_MONTHS_NAME,
	JALALI_MONTHS_NAME,
	SEASONS_NAME,
	WEEKDAYS_NAME,
} from "src/constants";
import type {
	TJalali,
	TLocale,
	TNoteNavTarget,
	TPeriodicNoteInfo,
	TPrimaryCalendar,
	TWeekCalculationMode,
} from "src/types";
import {
	addCalendarDays,
	dateToJalali,
	getWeekdayTehran,
	getWeekStartCalculator,
	jalaliToCalendarDate,
	jalaliToSeason,
} from "src/utils/dateUtils";
import { toFaNumber } from "src/utils/formatters";

export type TNoteNavSideSlot = {
	kicker?: string;
	main: string;
	target: TNoteNavTarget;
};

export type TNoteNavModel = {
	mode: TNoteNavTarget["mode"];
	locale: TLocale;
	year: string;
	isCurrent: boolean;
	noteTypeLabel: string;
	currentButtonLabel: string;
	prevLabel: string;
	nextLabel: string;
	todayTarget: TNoteNavTarget;
	prev: TNoteNavSideSlot;
	center?: { kicker?: string; main: string };
	next: TNoteNavSideSlot;
};

const EN_WEEKDAYS_SHORT = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"];

function formatNum(value: number, locale: TLocale): string {
	return locale === "fa" ? toFaNumber(value) : String(value);
}

function formatDay({ jm, jd }: TJalali, locale: TLocale): string {
	return `${formatNum(jd, locale)} ${JALALI_MONTHS_NAME[locale][jm]}`;
}

function formatGregorianDay(date: CalendarDate, locale: TLocale): string {
	return `${formatNum(date.day, locale)} ${GREGORIAN_MONTHS_NAME[locale][date.month]}`;
}

export function buildNoteNavigationModel(
	info: TPeriodicNoteInfo,
	weekCalculation: TWeekCalculationMode,
	today: CalendarDate,
	locale: TLocale = "fa",
	primaryCalendar: TPrimaryCalendar = "jalali",
): TNoteNavModel {
	const todayJalali = dateToJalali(today);
	const isFa = locale === "fa";
	const isGregorian = primaryCalendar === "gregorian";
	const common = {
		mode: info.type,
		locale,
		prevLabel: t("noteNavigation.previous", locale),
		nextLabel: t("noteNavigation.next", locale),
	};

	if (info.type === "daily") {
		const { jy, jm, jd } = info;
		const selectedDate = jalaliToCalendarDate(jy, jm, jd);
		const prevDate = addCalendarDays(selectedDate, -1);
		const nextDate = addCalendarDays(selectedDate, 1);
		const weekday = (date: CalendarDate) => {
			const index = (getWeekdayTehran(date) + 1) % 7;
			return isFa ? WEEKDAYS_NAME.fa[index + 1] : EN_WEEKDAYS_SHORT[index];
		};

		const jp = dateToJalali(prevDate);
		const jn = dateToJalali(nextDate);
		const dayLabel = (date: CalendarDate, jalali: TJalali) =>
			isGregorian ? formatGregorianDay(date, locale) : formatDay(jalali, locale);

		return {
			...common,
			year: formatNum(isGregorian ? selectedDate.year : jy, locale),
			isCurrent: selectedDate.compare(today) === 0,
			noteTypeLabel: t("noteNavigation.daily.label", locale),
			currentButtonLabel: t("noteNavigation.daily.current", locale),
			todayTarget: { mode: "daily", ...todayJalali },
			prev: {
				kicker: weekday(prevDate),
				main: dayLabel(prevDate, jp),
				target: { mode: "daily", ...jp },
			},
			center: { kicker: weekday(selectedDate), main: dayLabel(selectedDate, info) },
			next: {
				kicker: weekday(nextDate),
				main: dayLabel(nextDate, jn),
				target: { mode: "daily", ...jn },
			},
		};
	}

	if (info.type === "weekly") {
		const { weekYear, weekNumber, anchor: weekStart } = info;
		const calculator = getWeekStartCalculator(weekCalculation);
		const todayWeek = calculator.getWeekNumber(today);
		const weekStartDate = jalaliToCalendarDate(weekStart.jy, weekStart.jm, weekStart.jd);
		const weekEndDate = addCalendarDays(weekStartDate, 6);
		const weekEnd = dateToJalali(weekEndDate);
		const prevWeek = calculator.getWeekNumber(addCalendarDays(weekStartDate, -1));
		// The last day resolves the next week's naming year when its first day is in Esfand.
		const nextWeek = calculator.getWeekNumber(addCalendarDays(weekEndDate, 7));
		const jalaliWeeks = weekCalculation.startsWith("jalali-");
		const weekLabel = (number: number) =>
			t("noteNavigation.weekly.number", locale).replace("{number}", formatNum(number, locale));
		const endLabel = isGregorian
			? formatGregorianDay(weekEndDate, locale)
			: formatDay(weekEnd, locale);
		const sameMonth = isGregorian
			? weekStartDate.month === weekEndDate.month
			: weekStart.jm === weekEnd.jm;
		const startLabel = sameMonth
			? formatNum(isGregorian ? weekStartDate.day : weekStart.jd, locale)
			: isGregorian
				? formatGregorianDay(weekStartDate, locale)
				: formatDay(weekStart, locale);
		const separator = isFa ? " تا " : sameMonth ? "–" : " – ";

		return {
			...common,
			year: formatNum(
				isGregorian ? weekStartDate.year : jalaliWeeks ? weekYear : weekStart.jy,
				locale,
			),
			isCurrent: weekYear === todayWeek.jy && weekNumber === todayWeek.weekNumber,
			noteTypeLabel: t("noteNavigation.weekly.label", locale),
			currentButtonLabel: t("noteNavigation.weekly.current", locale),
			todayTarget: { mode: "weekly", weekYear: todayWeek.jy, weekNumber: todayWeek.weekNumber },
			prev: {
				main: jalaliWeeks
					? weekLabel(prevWeek.weekNumber)
					: t("noteNavigation.weekly.prev", locale),
				target: { mode: "weekly", weekYear: prevWeek.jy, weekNumber: prevWeek.weekNumber },
			},
			center: {
				kicker: jalaliWeeks ? weekLabel(weekNumber) : undefined,
				main: startLabel + separator + endLabel,
			},
			next: {
				main: jalaliWeeks
					? weekLabel(nextWeek.weekNumber)
					: t("noteNavigation.weekly.next", locale),
				target: { mode: "weekly", weekYear: nextWeek.jy, weekNumber: nextWeek.weekNumber },
			},
		};
	}

	if (info.type === "monthly") {
		const { jy, jm } = info;
		const pm = jm === 1 ? 12 : jm - 1;
		const py = jm === 1 ? jy - 1 : jy;
		const nm = jm === 12 ? 1 : jm + 1;
		const ny = jm === 12 ? jy + 1 : jy;
		const months = JALALI_MONTHS_NAME[locale];

		return {
			...common,
			year: formatNum(jy, locale),
			isCurrent: jy === todayJalali.jy && jm === todayJalali.jm,
			noteTypeLabel: t("noteNavigation.monthly.label", locale),
			currentButtonLabel: t("noteNavigation.monthly.current", locale),
			todayTarget: { mode: "monthly", jy: todayJalali.jy, jm: todayJalali.jm },
			prev: { main: months[pm], target: { mode: "monthly", jy: py, jm: pm } },
			center: { main: months[jm] },
			next: { main: months[nm], target: { mode: "monthly", jy: ny, jm: nm } },
		};
	}

	if (info.type === "seasonal") {
		const { jy, seasonNumber } = info;
		const currentSeason = jalaliToSeason(todayJalali.jm);
		const prevSeason = seasonNumber === 1 ? 4 : seasonNumber - 1;
		const nextSeason = seasonNumber === 4 ? 1 : seasonNumber + 1;
		const seasons = SEASONS_NAME[locale];

		return {
			...common,
			year: formatNum(jy, locale),
			isCurrent: jy === todayJalali.jy && seasonNumber === currentSeason,
			noteTypeLabel: t("noteNavigation.seasonal.label", locale),
			currentButtonLabel: t("noteNavigation.seasonal.current", locale),
			todayTarget: { mode: "seasonal", jy: todayJalali.jy, seasonNumber: currentSeason },
			prev: {
				main: seasons[prevSeason],
				target: {
					mode: "seasonal",
					jy: seasonNumber === 1 ? jy - 1 : jy,
					seasonNumber: prevSeason,
				},
			},
			center: { main: seasons[seasonNumber] },
			next: {
				main: seasons[nextSeason],
				target: {
					mode: "seasonal",
					jy: seasonNumber === 4 ? jy + 1 : jy,
					seasonNumber: nextSeason,
				},
			},
		};
	}

	const { jy } = info;
	return {
		...common,
		year: formatNum(jy, locale),
		isCurrent: jy === todayJalali.jy,
		noteTypeLabel: t("noteNavigation.yearly.label", locale),
		currentButtonLabel: t("noteNavigation.yearly.current", locale),
		todayTarget: { mode: "yearly", jy: todayJalali.jy },
		prev: { main: formatNum(jy - 1, locale), target: { mode: "yearly", jy: jy - 1 } },
		next: { main: formatNum(jy + 1, locale), target: { mode: "yearly", jy: jy + 1 } },
	};
}
