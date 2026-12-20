import { filterCalloutMarkdown } from "src/templates/DailyNotesTimeline/callouts";
import { getPresetRange, inDateRange } from "src/templates/DailyNotesTimeline/dateRange";
import { gregorianToCalendarDate, jalaliToCalendarDate } from "src/utils/dateUtils";
import { describe, expect, it } from "vitest";

describe("timeline date ranges", () => {
	it("uses Jalali month and season boundaries", () => {
		const today = jalaliToCalendarDate(1405, 6, 8);

		const month = getPresetRange("month", today, "jalali-first-week-start");
		expect(month).toEqual({
			start: { jy: 1405, jm: 6, jd: 1 },
			end: { jy: 1405, jm: 6, jd: 31 },
		});
		expect(inDateRange({ jy: 1405, jm: 6, jd: 1 }, month)).toBe(true);
		expect(inDateRange({ jy: 1405, jm: 6, jd: 31 }, month)).toBe(true);
		expect(inDateRange({ jy: 1405, jm: 5, jd: 31 }, month)).toBe(false);
		expect(inDateRange({ jy: 1405, jm: 7, jd: 1 }, month)).toBe(false);
		expect(getPresetRange("season", today, "jalali-first-week-start")).toEqual({
			start: { jy: 1405, jm: 4, jd: 1 },
			end: { jy: 1405, jm: 6, jd: 31 },
		});
	});

	it("uses the configured week calculation across the Gregorian new year", () => {
		const today = gregorianToCalendarDate(2026, 1, 1);
		const firstDay = getPresetRange("week", today, "gregorian-first-day-of-year");
		const firstWeekStart = getPresetRange("week", today, "gregorian-first-week-start");

		expect(firstDay.start).toMatchObject({ gy: 2025, gm: 12, gd: 27 });
		expect(firstDay.end).toMatchObject({ gy: 2026, gm: 1, gd: 2 });
		expect(firstWeekStart.start).toMatchObject({ gy: 2025, gm: 12, gd: 27 });
		expect(firstWeekStart.end).toMatchObject({ gy: 2026, gm: 1, gd: 2 });
		expect(inDateRange({ jy: 1404, jm: 10, jd: 11 }, firstDay)).toBe(true);
		expect(inDateRange({ jy: 1404, jm: 10, jd: 11 }, firstWeekStart)).toBe(true);
	});
});

describe("timeline callouts", () => {
	it("matches a title or a type case-insensitively and keeps complete matching callouts", () => {
		const source = [
			"> A plain quote",
			"",
			"> [!note]- Project Alpha",
			"> See [[Plan]].",
			">",
			"> - [x] Done",
			"> [!tip] Project Beta",
			"> Another item",
			"",
			"Regular paragraph",
		].join("\r\n");

		expect(filterCalloutMarkdown(source, " alpha ")).toBe(
			"> [!note]- Project Alpha\n> See [[Plan]].\n>\n> - [x] Done",
		);
		expect(filterCalloutMarkdown(source, "TIP")).toBe("> [!tip] Project Beta\n> Another item");
		expect(filterCalloutMarkdown(source, "missing")).toBe("");
	});

	it("unwraps an independently matched nested callout and avoids duplicating it under a matched parent", () => {
		const source = "> [!note] Project\n> > [!tip]+ Nested project\n> > Content";
		expect(filterCalloutMarkdown(source, "nested")).toBe("> [!tip]+ Nested project\n> Content");
		expect(filterCalloutMarkdown(source, "project")).toBe(source);
	});

	it("ignores examples inside fenced code and preserves fenced code within matching callouts", () => {
		const source = [
			"~~~md",
			"> [!note] Outside example",
			"~~~",
			"",
			"> [!note] Actual",
			"> ```md",
			"> [!note] Inside example",
			"> ```",
		].join("\n");

		expect(filterCalloutMarkdown(source, "example")).toBe("");
		expect(filterCalloutMarkdown(source, "")).toBe(
			"> [!note] Actual\n> ```md\n> [!note] Inside example\n> ```",
		);
	});
});
