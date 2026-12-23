import type { ListItemCache } from "obsidian";
import { SEASONS_NAME, WEEKDAYS_NAME } from "src/constants";
import type { TJalali, TLocale, TNoteNavTarget, TPeriodicNoteInfo } from "src/types";
import { getWeekdayTehran, jalaliMonthName, jalaliToCalendarDate } from "src/utils/dateUtils";
import { toFaNumber } from "src/utils/formatters";

export const TIMELINE_FILTERS = ["all", "tasks", "lists", "callouts", "media"] as const;
export type TimelineFilter = (typeof TIMELINE_FILTERS)[number];
type ListFilter = Extract<TimelineFilter, "tasks" | "lists">;

const PERIOD_RANK: Record<TPeriodicNoteInfo["type"], number> = {
	yearly: 0,
	seasonal: 1,
	monthly: 2,
	weekly: 3,
	daily: 4,
};

export function newestFirst(a: TJalali, b: TJalali): number {
	return b.jy - a.jy || b.jm - a.jm || b.jd - a.jd;
}

export function periodStartDate(info: TPeriodicNoteInfo): TJalali {
	switch (info.type) {
		case "yearly":
			return { jy: info.jy, jm: 1, jd: 1 };
		case "seasonal":
			return { jy: info.jy, jm: (info.seasonNumber - 1) * 3 + 1, jd: 1 };
		case "monthly":
			return { jy: info.jy, jm: info.jm, jd: 1 };
		case "weekly":
			return { jy: info.anchor.jy, jm: info.anchor.jm, jd: info.anchor.jd };
		case "daily":
			return { jy: info.jy, jm: info.jm, jd: info.jd };
	}
}

export function periodicNoteTarget(info: TPeriodicNoteInfo): TNoteNavTarget {
	switch (info.type) {
		case "yearly":
			return { mode: "yearly", jy: info.jy };
		case "seasonal":
			return { mode: "seasonal", jy: info.jy, seasonNumber: info.seasonNumber };
		case "monthly":
			return { mode: "monthly", jy: info.jy, jm: info.jm };
		case "weekly":
			return { mode: "weekly", weekYear: info.weekYear, weekNumber: info.weekNumber };
		case "daily":
			return { mode: "daily", jy: info.jy, jm: info.jm, jd: info.jd };
	}
}

export function compareTimelineNotes(
	a: { date: TJalali; info: TPeriodicNoteInfo },
	b: { date: TJalali; info: TPeriodicNoteInfo },
	oldestFirst: boolean,
): number {
	const order = -newestFirst(a.date, b.date) || PERIOD_RANK[a.info.type] - PERIOD_RANK[b.info.type];
	return oldestFirst ? order : -order;
}

export function formatTimelineNoteHeader(
	info: TPeriodicNoteInfo,
	locale: TLocale,
): { weekday: string; date: string } {
	const format = (text: string) => (locale === "fa" ? toFaNumber(text) : text);
	switch (info.type) {
		case "yearly":
			return { weekday: "", date: format(String(info.jy)) };
		case "seasonal":
			return { weekday: "", date: format(`${SEASONS_NAME[locale][info.seasonNumber]} ${info.jy}`) };
		case "monthly":
			return { weekday: "", date: format(`${jalaliMonthName(info.jm, locale)} ${info.jy}`) };
		case "weekly":
			return { weekday: "", date: "" };
		case "daily":
			return {
				weekday: weekdayName(info, locale),
				date: format(`${info.jd} ${jalaliMonthName(info.jm, locale)} ${info.jy}`),
			};
	}
}

/** The weekday name of a daily note's date, Saturday first as in WEEKDAYS_NAME. */
export function weekdayName({ jy, jm, jd }: TJalali, locale: TLocale): string {
	const fromSaturday = (getWeekdayTehran(jalaliToCalendarDate(jy, jm, jd)) + 1) % 7;
	return WEEKDAYS_NAME[locale][fromSaturday + 1] ?? "";
}

export function matchesFilter(item: ListItemCache, filter: ListFilter): boolean {
	return (item.task !== undefined) === (filter === "tasks");
}

export function filterListMarkdown(
	markdown: string,
	items: readonly ListItemCache[],
	filter: ListFilter,
): string {
	const lines = markdown.split(/\r?\n/);
	const sorted = [...items].sort((a, b) => a.position.start.line - b.position.start.line);
	const included = new Map<number, { prefix: number; childIndent: string }>();
	const output: string[] = [];

	for (const [index, item] of sorted.entries()) {
		if (!matchesFilter(item, filter)) continue;

		const { start, end } = item.position;
		// A parent's cached range may also cover its nested items.
		const nextStart = sorted[index + 1]?.position.start.line ?? lines.length;
		const itemLines = lines.slice(start.line, Math.min(end.line + 1, nextStart));
		const firstLine = itemLines[0];
		const marker = firstLine?.match(/^[\t >]*([-+*]|\d+[.)])([\t ]+)/);
		if (!marker) continue;

		const prefix = marker[0].length - marker[1].length - marker[2].length;
		const parent = item.parent < start.line ? included.get(item.parent) : undefined;
		// A top-level list starting at line zero can also report zero as its parent.
		const indent = parent && prefix > parent.prefix ? parent.childIndent : "";
		included.set(start.line, {
			prefix,
			childIndent: indent + " ".repeat(marker[0].length - prefix),
		});

		output.push(
			indent + firstLine.slice(prefix),
			...itemLines.slice(1).map((line) => {
				if (!line.trim()) return "";
				const leading = line.match(/^[\t >]*/)?.[0].length ?? 0;
				return indent + line.slice(Math.min(prefix, leading));
			}),
		);
	}

	return output.join("\n");
}
