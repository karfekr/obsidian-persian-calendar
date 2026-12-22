import type { ListItemCache } from "obsidian";
import { DEFAULT_SETTING } from "src/constants";
import {
	filterListMarkdown,
	newestFirst,
	visibleFilters,
	weekdayName,
} from "src/templates/DailyNotesTimeline/model";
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

	it("leaves out the buttons that are switched off, but never the one for all notes", () => {
		const none = {
			showTimelineTasks: false,
			showTimelineLists: false,
			showTimelineCallouts: false,
		};
		expect(visibleFilters(DEFAULT_SETTING)).toEqual(["all", "tasks", "lists", "callouts"]);
		expect(visibleFilters({ ...none, showTimelineLists: true })).toEqual(["all", "lists"]);
		expect(visibleFilters(none)).toEqual(["all"]);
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
