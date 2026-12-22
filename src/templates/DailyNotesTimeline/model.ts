import type { ListItemCache } from "obsidian";
import { WEEKDAYS_NAME } from "src/constants";
import type { TJalali, TLocale, TSetting } from "src/types";
import { getWeekdayTehran, jalaliToCalendarDate } from "src/utils/dateUtils";

export const TIMELINE_FILTERS = ["all", "tasks", "lists", "callouts"] as const;
export type TimelineFilter = (typeof TIMELINE_FILTERS)[number];

const FILTER_SETTINGS = {
	tasks: "showTimelineTasks",
	lists: "showTimelineLists",
	callouts: "showTimelineCallouts",
} as const;

/** The filters whose buttons the user wants to see. "All" always stays, as the way back to every note. */
export function visibleFilters(
	setting: Pick<TSetting, (typeof FILTER_SETTINGS)[keyof typeof FILTER_SETTINGS]>,
): TimelineFilter[] {
	return TIMELINE_FILTERS.filter((filter) => filter === "all" || setting[FILTER_SETTINGS[filter]]);
}

type ListFilter = Extract<TimelineFilter, "tasks" | "lists">;

export function newestFirst(a: TJalali, b: TJalali): number {
	return b.jy - a.jy || b.jm - a.jm || b.jd - a.jd;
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
