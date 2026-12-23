import type { ListItemCache } from "obsidian";
import {
	compareTimelineNotes,
	filterListMarkdown,
	formatTimelineNoteHeader,
	newestFirst,
	periodicNoteTarget,
	periodStartDate,
	weekdayName,
} from "src/templates/DailyNotesTimeline/model";
import type { TPeriodicNoteInfo } from "src/types";
import { describe, expect, it } from "vitest";

function item(line: number, parent: number, task?: string, end = line): ListItemCache {
	return {
		parent,
		task,
		position: {
			start: { line, col: 0, offset: 0 },
			end: { line: end, col: 0, offset: 0 },
		},
	};
}

describe("daily notes timeline", () => {
	it("names the weekday of a note date in both languages", () => {
		expect(weekdayName({ jy: 1405, jm: 1, jd: 1 }, "fa")).toBe("شنبه");
		expect(weekdayName({ jy: 1405, jm: 1, jd: 1 }, "en")).toBe("Saturday");
		expect(weekdayName({ jy: 1405, jm: 10, jd: 1 }, "fa")).toBe("سه‌شنبه");
		expect(weekdayName({ jy: 1404, jm: 12, jd: 29 }, "en")).toBe("Friday");
		expect(weekdayName({ jy: 1403, jm: 12, jd: 30 }, "fa")).toBe("پنج‌شنبه");
	});

	it("sorts dates newest first across Jalali year, month, and day boundaries", () => {
		const lastYear = { jy: 1404, jm: 12, jd: 29 };
		const firstDay = { jy: 1405, jm: 1, jd: 1 };
		const secondDay = { jy: 1405, jm: 1, jd: 2 };
		const nextMonth = { jy: 1405, jm: 2, jd: 1 };

		expect([firstDay, nextMonth, lastYear, secondDay].sort(newestFirst)).toEqual([
			nextMonth,
			secondDay,
			firstDay,
			lastYear,
		]);
	});

	it("computes period start dates and navigation targets for all five periodic note types", () => {
		const yearly: TPeriodicNoteInfo = { type: "yearly", jy: 1405 };
		const spring: TPeriodicNoteInfo = { type: "seasonal", jy: 1405, seasonNumber: 1 };
		const summer: TPeriodicNoteInfo = { type: "seasonal", jy: 1405, seasonNumber: 2 };
		const monthly: TPeriodicNoteInfo = { type: "monthly", jy: 1405, jm: 2 };
		const weekly: TPeriodicNoteInfo = {
			type: "weekly",
			weekYear: 1405,
			weekNumber: 1,
			anchor: { jy: 1404, jm: 12, jd: 28 },
		};
		const daily: TPeriodicNoteInfo = { type: "daily", jy: 1405, jm: 1, jd: 8 };

		expect(periodStartDate(yearly)).toEqual({ jy: 1405, jm: 1, jd: 1 });
		expect(periodStartDate(spring)).toEqual({ jy: 1405, jm: 1, jd: 1 });
		expect(periodStartDate(summer)).toEqual({ jy: 1405, jm: 4, jd: 1 });
		expect(periodStartDate(monthly)).toEqual({ jy: 1405, jm: 2, jd: 1 });
		expect(periodStartDate(weekly)).toEqual({ jy: 1404, jm: 12, jd: 28 });
		expect(periodStartDate(daily)).toEqual({ jy: 1405, jm: 1, jd: 8 });

		expect(periodicNoteTarget(yearly)).toEqual({ mode: "yearly", jy: 1405 });
		expect(periodicNoteTarget(spring)).toEqual({ mode: "seasonal", jy: 1405, seasonNumber: 1 });
		expect(periodicNoteTarget(monthly)).toEqual({ mode: "monthly", jy: 1405, jm: 2 });
		expect(periodicNoteTarget(weekly)).toEqual({ mode: "weekly", weekYear: 1405, weekNumber: 1 });
		expect(periodicNoteTarget(daily)).toEqual({ mode: "daily", jy: 1405, jm: 1, jd: 8 });
	});

	it("formats timeline note headers without redundant type labels or weekly dates", () => {
		const yearly: TPeriodicNoteInfo = { type: "yearly", jy: 1405 };
		const seasonal: TPeriodicNoteInfo = { type: "seasonal", jy: 1405, seasonNumber: 1 };
		const monthly: TPeriodicNoteInfo = { type: "monthly", jy: 1405, jm: 1 };
		const weekly: TPeriodicNoteInfo = {
			type: "weekly",
			weekYear: 1405,
			weekNumber: 1,
			anchor: { jy: 1405, jm: 1, jd: 1 },
		};
		const daily: TPeriodicNoteInfo = { type: "daily", jy: 1405, jm: 1, jd: 1 };

		expect(formatTimelineNoteHeader(yearly, "fa")).toEqual({ weekday: "", date: "۱۴۰۵" });
		expect(formatTimelineNoteHeader(seasonal, "fa")).toEqual({ weekday: "", date: "بهار ۱۴۰۵" });
		expect(formatTimelineNoteHeader(monthly, "fa")).toEqual({ weekday: "", date: "فروردین ۱۴۰۵" });
		expect(formatTimelineNoteHeader(weekly, "fa")).toEqual({ weekday: "", date: "" });
		expect(formatTimelineNoteHeader(daily, "fa")).toEqual({
			weekday: "شنبه",
			date: "۱ فروردین ۱۴۰۵",
		});

		expect(formatTimelineNoteHeader(yearly, "en")).toEqual({ weekday: "", date: "1405" });
		expect(formatTimelineNoteHeader(seasonal, "en")).toEqual({ weekday: "", date: "Spring 1405" });
		expect(formatTimelineNoteHeader(monthly, "en")).toEqual({
			weekday: "",
			date: "Farvardin 1405",
		});
		expect(formatTimelineNoteHeader(weekly, "en")).toEqual({ weekday: "", date: "" });
		expect(formatTimelineNoteHeader(daily, "en")).toEqual({
			weekday: "Saturday",
			date: "1 Farvardin 1405",
		});
	});

	it("orders descending as the exact reverse of ascending across all five periodic note types", () => {
		const entry = (label: string, info: TPeriodicNoteInfo) => ({
			label,
			info,
			date: periodStartDate(info),
		});
		const entries = [
			entry("day-1", { type: "daily", jy: 1405, jm: 1, jd: 1 }),
			entry("week-1", {
				type: "weekly",
				weekYear: 1405,
				weekNumber: 1,
				anchor: { jy: 1405, jm: 1, jd: 1 },
			}),
			entry("month-1", { type: "monthly", jy: 1405, jm: 1 }),
			entry("season-1", { type: "seasonal", jy: 1405, seasonNumber: 1 }),
			entry("year", { type: "yearly", jy: 1405 }),
			entry("day-2", { type: "daily", jy: 1405, jm: 1, jd: 2 }),
			entry("day-8", { type: "daily", jy: 1405, jm: 1, jd: 8 }),
			entry("week-2", {
				type: "weekly",
				weekYear: 1405,
				weekNumber: 2,
				anchor: { jy: 1405, jm: 1, jd: 8 },
			}),
			entry("month-2", { type: "monthly", jy: 1405, jm: 2 }),
			entry("month-4", { type: "monthly", jy: 1405, jm: 4 }),
			entry("season-2", { type: "seasonal", jy: 1405, seasonNumber: 2 }),
		];

		const ascending = [...entries]
			.sort((a, b) => compareTimelineNotes(a, b, true))
			.map((e) => e.label);
		const descending = [...entries]
			.sort((a, b) => compareTimelineNotes(a, b, false))
			.map((e) => e.label);

		expect(ascending).toEqual([
			"year",
			"season-1",
			"month-1",
			"week-1",
			"day-1",
			"day-2",
			"week-2",
			"day-8",
			"month-2",
			"season-2",
			"month-4",
		]);
		expect(descending).toEqual([...ascending].reverse());
	});

	it("reverses boundary-crossing weeks across month, quarter, and year boundaries exactly", () => {
		const entry = (label: string, info: TPeriodicNoteInfo) => ({
			label,
			info,
			date: periodStartDate(info),
		});

		const yearEndEntries = [
			entry("year-1404", { type: "yearly", jy: 1404 }),
			entry("season-1404-4", { type: "seasonal", jy: 1404, seasonNumber: 4 }),
			entry("month-1404-12", { type: "monthly", jy: 1404, jm: 12 }),
			entry("week-1404-53", {
				type: "weekly",
				weekYear: 1404,
				weekNumber: 53,
				anchor: { jy: 1404, jm: 12, jd: 27 },
			}),
			entry("1404-12-27", { type: "daily", jy: 1404, jm: 12, jd: 27 }),
			entry("1404-12-29", { type: "daily", jy: 1404, jm: 12, jd: 29 }),
			entry("year-1405", { type: "yearly", jy: 1405 }),
			entry("season-1405-1", { type: "seasonal", jy: 1405, seasonNumber: 1 }),
			entry("month-1405-01", { type: "monthly", jy: 1405, jm: 1 }),
			entry("1405-01-01", { type: "daily", jy: 1405, jm: 1, jd: 1 }),
			entry("1405-01-04", { type: "daily", jy: 1405, jm: 1, jd: 4 }),
		];

		const yearEndAscending = [...yearEndEntries]
			.sort((a, b) => compareTimelineNotes(a, b, true))
			.map((e) => e.label);
		const yearEndDescending = [...yearEndEntries]
			.sort((a, b) => compareTimelineNotes(a, b, false))
			.map((e) => e.label);

		expect(yearEndAscending).toEqual([
			"year-1404",
			"season-1404-4",
			"month-1404-12",
			"week-1404-53",
			"1404-12-27",
			"1404-12-29",
			"year-1405",
			"season-1405-1",
			"month-1405-01",
			"1405-01-01",
			"1405-01-04",
		]);
		expect(yearEndDescending).toEqual([...yearEndAscending].reverse());

		const monthQuarterEntries = [
			entry("season-1405-1", { type: "seasonal", jy: 1405, seasonNumber: 1 }),
			entry("month-1405-03", { type: "monthly", jy: 1405, jm: 3 }),
			entry("week-1405-14", {
				type: "weekly",
				weekYear: 1405,
				weekNumber: 14,
				anchor: { jy: 1405, jm: 3, jd: 29 },
			}),
			entry("1405-03-29", { type: "daily", jy: 1405, jm: 3, jd: 29 }),
			entry("season-1405-2", { type: "seasonal", jy: 1405, seasonNumber: 2 }),
			entry("month-1405-04", { type: "monthly", jy: 1405, jm: 4 }),
			entry("1405-04-04", { type: "daily", jy: 1405, jm: 4, jd: 4 }),
		];

		const monthQuarterAscending = [...monthQuarterEntries]
			.sort((a, b) => compareTimelineNotes(a, b, true))
			.map((e) => e.label);
		const monthQuarterDescending = [...monthQuarterEntries]
			.sort((a, b) => compareTimelineNotes(a, b, false))
			.map((e) => e.label);

		expect(monthQuarterAscending).toEqual([
			"season-1405-1",
			"month-1405-03",
			"week-1405-14",
			"1405-03-29",
			"season-1405-2",
			"month-1405-04",
			"1405-04-04",
		]);
		expect(monthQuarterDescending).toEqual([...monthQuarterAscending].reverse());
	});

	it("keeps checked and unchecked tasks with their continuations and nesting", () => {
		const source = [
			"- [ ] Plan",
			"  More about the [[plan]]",
			"  - [x] Done",
			"  - Plain child",
			"- [/] In progress",
			"\x60\x60\x60md",
			"- [ ] Example",
			"\x60\x60\x60",
		].join("\r\n");
		const items = [item(0, 0, " ", 3), item(2, 0, "x"), item(3, 0), item(4, 0, "/")];

		expect(filterListMarkdown(source, items, "tasks")).toBe(
			"- [ ] Plan\n  More about the [[plan]]\n  - [x] Done\n- [/] In progress",
		);
	});

	it("shows ordered and unordered list items under a filtered-out task", () => {
		const source = "- [ ] Task\n  1. [[First]]\n     - Nested\n- Sibling\n\nText";
		const items = [item(0, 0, " ", 2), item(1, 0, undefined, 2), item(2, 1), item(3, 0)];

		expect(filterListMarkdown(source, items, "lists")).toBe("1. [[First]]\n   - Nested\n- Sibling");
	});
});
