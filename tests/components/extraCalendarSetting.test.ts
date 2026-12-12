import { getExtraCalendarSettings } from "src/templates/Setting/sections/ExtraCalendarSection";
import { getGeneralSettings } from "src/templates/Setting/sections/GeneralSection";
import { describe, expect, it } from "vitest";

describe("extra calendar settings", () => {
	it("places primaryCalendar as the first setting with jalali, gregorian, and hijri options", () => {
		const [group] = getExtraCalendarSettings("jalali");
		if (!("items" in group) || group.type !== "group") {
			throw new Error("Extra calendar settings group is missing");
		}

		const first = group.items?.[0];
		if (!first || !("control" in first) || first.control?.type !== "dropdown") {
			throw new Error("Primary calendar dropdown is missing");
		}

		expect(first.control.key).toBe("primaryCalendar");
		expect(Object.keys(first.control.options)).toEqual(["jalali", "gregorian", "hijri"]);
	});

	it("removes primaryCalendar from General settings", () => {
		const groups = getGeneralSettings();
		const keys = groups
			.flatMap((group) => ("items" in group ? (group.items ?? []) : []))
			.map((item) => ("control" in item ? item.control?.key : undefined))
			.filter(Boolean);

		expect(keys).not.toContain("primaryCalendar");
	});

	it("hides the secondary toggle matching the selected primary calendar", () => {
		const getKeys = (primary: "jalali" | "gregorian" | "hijri") => {
			const [group] = getExtraCalendarSettings(primary);
			if (!("items" in group) || group.type !== "group") {
				throw new Error("Extra calendar settings group is missing");
			}
			return (group.items ?? [])
				.map((item) => ("control" in item ? item.control?.key : undefined))
				.filter(Boolean);
		};

		expect(getKeys("jalali")).toEqual([
			"primaryCalendar",
			"showGeorgianDates",
			"showHijriDates",
			"hijriBase",
		]);
		expect(getKeys("gregorian")).toEqual([
			"primaryCalendar",
			"showJalaliDates",
			"showHijriDates",
			"hijriBase",
		]);
		expect(getKeys("hijri")).toEqual([
			"primaryCalendar",
			"showJalaliDates",
			"showGeorgianDates",
			"hijriBase",
		]);
	});
});
