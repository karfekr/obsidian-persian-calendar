import { formatPattern, parsePattern } from "@karfekr/date-engine";

describe("daily note compatibility", () => {
	const context = { jy: 1404, jm: 1, jd: 1, gy: 2025, gm: 3, gd: 21 };
	it("keeps folder literals and handles both calendars", () => {
		const folder = "Journal/[jYYYY]/[MMMM]";
		expect(formatPattern(folder, context, "bracketed")).toBe("Journal/1404/March");
		expect(parsePattern(folder, "Journal/1404/March", "bracketed")).toEqual({ jy: 1404, gm: 3 });
	});
	it("escapes filename literals", () => {
		const pattern = "[Day] jYYYY-jMM-jDD YYYY-MM-DD";
		const name = "Day 1404-01-01 2025-03-21";
		expect(formatPattern(pattern, context)).toBe(name);
		expect(parsePattern(pattern, name)).toEqual(context);
	});
});
