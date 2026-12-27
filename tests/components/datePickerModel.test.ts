import { CalendarDate } from "@internationalized/date";
import fs from "node:fs";
import path from "node:path";
import * as obsidian from "obsidian";
import DatePicker from "src/components/DatePicker";
import {
	buildMonthChoices,
	buildMonthMatrix,
	buildYearGrid,
	computePopoverPosition,
	formatGregorianSummary,
	formatPickerNumber,
	getWeekdayLabels,
	getYearRangeStart,
	mergeDateWithTimeSuffix,
	parseInitialDate,
	PERSIAN_CALENDAR,
	splitDateTimeValue,
} from "src/components/DatePicker/model";
import { DEFAULT_SETTING } from "src/constants";
import { setLocal, t } from "src/languages";
import { describe, expect, it, vi } from "vitest";

describe("DatePicker model", () => {
	it("uses the true previous Jalali month length for leading overflow cells", () => {
		// 1404 is non-leap (Esfand has 29 days), so Farvardin 1405 leading days must end with 29.
		const selected1405 = new CalendarDate(PERSIAN_CALENDAR, 1405, 1, 1);
		const farvardin1405 = buildMonthMatrix(1405, 1, selected1405);
		expect(farvardin1405).toHaveLength(42);
		const leading1405 = farvardin1405.filter((cell) => !cell.isCurrentMonth && cell.year === 1404);
		if (leading1405.length > 0) {
			expect(leading1405.at(-1)?.day).toBe(29);
		}

		// 1403 is leap (Esfand has 30 days), so Farvardin 1404 leading days must end with 30.
		const selected1404 = new CalendarDate(PERSIAN_CALENDAR, 1404, 1, 1);
		const farvardin1404 = buildMonthMatrix(1404, 1, selected1404);
		const leading1404 = farvardin1404.filter((cell) => !cell.isCurrentMonth && cell.year === 1403);
		if (leading1404.length > 0) {
			expect(leading1404.at(-1)?.day).toBe(30);
		}

		// Mehr 1404 follows Shahrivar 1404 (31 days), so leading days must end with 31 (not 30).
		const mehr1404 = buildMonthMatrix(1404, 7, new CalendarDate(PERSIAN_CALENDAR, 1404, 7, 1));
		const leadingMehr = mehr1404.filter((cell) => !cell.isCurrentMonth && cell.month === 6);
		expect(leadingMehr.length).toBeGreaterThan(0);
		expect(leadingMehr.at(-1)?.day).toBe(31);
	});

	it("marks weekends on Friday (column 6) and flags the selected date", () => {
		const selected = new CalendarDate(PERSIAN_CALENDAR, 1405, 10, 6);
		const matrix = buildMonthMatrix(1405, 10, selected);
		expect(matrix).toHaveLength(42);
		expect(matrix.filter((cell) => cell.isSelected)).toHaveLength(1);
		expect(matrix.find((cell) => cell.isSelected)?.day).toBe(6);
		expect(matrix.filter((cell) => cell.isWeekend)).toHaveLength(6);
		for (let row = 0; row < 6; row++) {
			expect(matrix[row * 7 + 6].isWeekend).toBe(true);
			expect(matrix[row * 7].isWeekend).toBe(false);
		}
	});

	it("parses Gregorian, Jalali, clamped, and empty initial values", () => {
		const greg = parseInitialDate("2026-12-27");
		expect(greg.outputMode).toBe("gregorian");
		expect(greg.date).toMatchObject({ year: 1405, month: 10, day: 6 });

		const jal = parseInitialDate("1405-02-31");
		expect(jal.outputMode).toBe("jalali");
		expect(jal.date).toMatchObject({ year: 1405, month: 2, day: 31 });

		const clamped = parseInitialDate("1404-12-30");
		expect(clamped.outputMode).toBe("jalali");
		expect(clamped.date).toMatchObject({ year: 1404, month: 12, day: 29 });

		const fallback = parseInitialDate(null);
		expect(fallback.outputMode).toBe("gregorian");
		expect(fallback.date).toBeInstanceOf(CalendarDate);
	});

	it("splits, preserves, and parses datetime values without timezone shifts", () => {
		expect(splitDateTimeValue("2026-12-27")).toEqual({
			datePart: "2026-12-27",
			timeSuffix: "",
		});
		expect(splitDateTimeValue("2026-12-27T14:35")).toEqual({
			datePart: "2026-12-27",
			timeSuffix: "T14:35",
		});
		expect(splitDateTimeValue("2026-12-27T14:35:22")).toEqual({
			datePart: "2026-12-27",
			timeSuffix: "T14:35:22",
		});
		expect(splitDateTimeValue("2026-12-27T00:15:00Z")).toEqual({
			datePart: "2026-12-27",
			timeSuffix: "T00:15:00Z",
		});
		expect(splitDateTimeValue("2026-12-27T00:30:45.123+03:30")).toEqual({
			datePart: "2026-12-27",
			timeSuffix: "T00:30:45.123+03:30",
		});
		expect(splitDateTimeValue("2026-12-27T23:59:59-05:00")).toEqual({
			datePart: "2026-12-27",
			timeSuffix: "T23:59:59-05:00",
		});
		expect(splitDateTimeValue("2026-12-27 09:05:01")).toEqual({
			datePart: "2026-12-27",
			timeSuffix: " 09:05:01",
		});
		expect(splitDateTimeValue("2026-12-27t08:15:30z")).toEqual({
			datePart: "2026-12-27",
			timeSuffix: "t08:15:30z",
		});
		expect(splitDateTimeValue("2026-12-27T25:00:00")).toBeNull();
		expect(splitDateTimeValue("not-a-date")).toBeNull();
		expect(splitDateTimeValue("   ")).toBeNull();
		expect(splitDateTimeValue(null)).toBeNull();

		expect(mergeDateWithTimeSuffix("2026-12-31", "2026-12-27T14:35:22+03:30")).toBe(
			"2026-12-31T14:35:22+03:30",
		);
		expect(mergeDateWithTimeSuffix("1405-02-31", "2026-12-27T09:15:00Z")).toBe(
			"1405-02-31T09:15:00Z",
		);
		expect(mergeDateWithTimeSuffix("2026-12-31", "2026-12-27")).toBe("2026-12-31");
		expect(mergeDateWithTimeSuffix("2026-12-31", null)).toBe("2026-12-31");

		const gregDateTime = parseInitialDate("2026-12-27T00:05:00Z");
		expect(gregDateTime.outputMode).toBe("gregorian");
		expect(gregDateTime.date).toMatchObject({ year: 1405, month: 10, day: 6 });

		const offsetDateTime = parseInitialDate("2026-12-27T23:55:00-05:00");
		expect(offsetDateTime.outputMode).toBe("gregorian");
		expect(offsetDateTime.date).toMatchObject({ year: 1405, month: 10, day: 6 });

		const jalaliDateTime = parseInitialDate("1405-02-31T14:20:30+03:30");
		expect(jalaliDateTime.outputMode).toBe("jalali");
		expect(jalaliDateTime.date).toMatchObject({ year: 1405, month: 2, day: 31 });

		const clampedJalaliDateTime = parseInitialDate("1404-12-30T08:00:00");
		expect(clampedJalaliDateTime.outputMode).toBe("jalali");
		expect(clampedJalaliDateTime.date).toMatchObject({ year: 1404, month: 12, day: 29 });
	});

	it("provides distinct English 2-letter and Persian 1-letter weekday labels and localized digits", () => {
		const enWeekdays = getWeekdayLabels("en");
		expect(enWeekdays.map((w) => w.short)).toEqual(["Sa", "Su", "Mo", "Tu", "We", "Th", "Fr"]);
		expect(enWeekdays[6].isWeekend).toBe(true);

		const faWeekdays = getWeekdayLabels("fa");
		expect(faWeekdays).toHaveLength(7);
		expect(faWeekdays[0].full).toBe("شنبه");
		expect(faWeekdays[6].isWeekend).toBe(true);

		expect(formatPickerNumber(1405, "fa")).toBe("۱۴۰۵");
		expect(formatPickerNumber(1405, "en")).toBe("1405");
		expect(formatGregorianSummary({ gy: 2026, gm: 12, gd: 27 }, "en")).toBe("27 December 2026");
		expect(formatGregorianSummary({ gy: 2026, gm: 12, gd: 27 }, "fa")).toBe("۲۷ دسامبر ۲۰۲۶");
	});

	it("builds 12-month and 12-year selection grids", () => {
		const selected = new CalendarDate(PERSIAN_CALENDAR, 1405, 10, 6);
		const months = buildMonthChoices(1405, selected, "en");
		expect(months).toHaveLength(12);
		expect(months[9]).toMatchObject({ month: 10, name: "Dey", isSelected: true });

		const start = getYearRangeStart(1405);
		expect(start).toBe(1404);
		const years = buildYearGrid(start, selected);
		expect(years).toHaveLength(12);
		expect(years[0].year).toBe(1404);
		expect(years[11].year).toBe(1415);
		expect(years.find((y) => y.isSelected)?.year).toBe(1405);
	});

	it("positions popovers within viewport bounds and flips above when space below is tight", () => {
		const viewport = { width: 400, height: 500 };
		const popover = { width: 272, height: 340 };

		const below = computePopoverPosition(
			{ top: 40, right: 120, bottom: 60, left: 100, width: 20, height: 20 },
			popover,
			viewport,
			false,
		);
		expect(below.placement).toBe("bottom");
		expect(below.top).toBe(66);
		expect(below.left).toBe(100);

		const above = computePopoverPosition(
			{ top: 430, right: 390, bottom: 450, left: 370, width: 20, height: 20 },
			popover,
			viewport,
			false,
		);
		expect(above.placement).toBe("top");
		expect(above.top).toBe(84);
		expect(above.left).toBe(120);

		const rtl = computePopoverPosition(
			{ top: 50, right: 60, bottom: 70, left: 40, width: 20, height: 20 },
			popover,
			viewport,
			true,
		);
		expect(rtl.left).toBe(8);
	});

	it("uses native Obsidian tokens with no hardcoded colors and respects reduced motion", () => {
		const css = fs.readFileSync(
			path.resolve(process.cwd(), "src/styles/sections/date-picker.css"),
			"utf8",
		);
		expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
		expect(css).toContain("prefers-reduced-motion: reduce");
		expect(css).toContain("pointer: coarse");
		expect(css).toContain("var(--interactive-accent)");
		expect(css).toContain("var(--background-modifier-hover)");
		expect(css).toContain("var(--background-modifier-border-focus)");
		expect(css).toMatch(
			/\.persian-calendar__output-option\.active\s*\{[^}]*var\(--interactive-accent\)[^}]*var\(--text-on-accent\)/,
		);
		expect(css).toContain(".persian-calendar__datepicker .persian-calendar__go-current");
		expect(css).not.toMatch(
			/(?<!\.persian-calendar__datepicker )\.persian-calendar__go-current\s*\{/,
		);
	});

	it("renders localized output toggle and icon-only go-to-today button in the footer", () => {
		type MiniNode = {
			tag: string;
			cls: string[];
			text: string;
			attrs: Record<string, string>;
			children: MiniNode[];
			onclick?: () => void;
			createDiv: (opts?: {
				cls?: string | string[];
				text?: string;
				attr?: Record<string, string>;
			}) => MiniNode;
			createEl: (
				tag: string,
				opts?: {
					cls?: string | string[];
					text?: string;
					type?: string;
					attr?: Record<string, string>;
				},
			) => MiniNode;
		};
		const makeNode = (tag: string, cls?: string | string[], text = "", attr = {}): MiniNode => {
			const node: MiniNode = {
				tag,
				cls: Array.isArray(cls) ? cls : cls ? cls.split(" ") : [],
				text,
				attrs: { ...attr },
				children: [],
				createDiv: (opts) => {
					const child = makeNode("div", opts?.cls, opts?.text, opts?.attr);
					node.children.push(child);
					return child;
				},
				createEl: (childTag, opts) => {
					const child = makeNode(childTag, opts?.cls, opts?.text, opts?.attr);
					node.children.push(child);
					return child;
				},
			};
			return node;
		};

		const iconSpy = vi.spyOn(obsidian, "setIcon").mockImplementation(() => {});
		const tooltipSpy = vi.spyOn(obsidian, "setTooltip").mockImplementation(() => {});
		try {
			for (const locale of ["en", "fa"] as const) {
				iconSpy.mockClear();
				tooltipSpy.mockClear();
				setLocal(locale);
				const picker = new DatePicker(
					{} as obsidian.App,
					{ ...DEFAULT_SETTING, language: locale },
					"2026-12-27",
					() => {},
				);
				const internal = picker as unknown as {
					renderFooter: (container: HTMLElement) => void;
					goToCurrent: () => void;
				};
				const goToCurrentSpy = vi.spyOn(internal, "goToCurrent").mockImplementation(() => {});
				const host = makeNode("div");
				internal.renderFooter(host as unknown as HTMLElement);

				const footer = host.children[0];
				const [toggle, todayBtn] = footer.children;
				expect(toggle.attrs.role).toBe("radiogroup");
				expect(toggle.attrs["aria-label"]).toBe(t("modal.datePicker.outputFormat"));
				expect(toggle.attrs.title).toBe(t("modal.datePicker.outputFormat"));
				expect(toggle.children).toHaveLength(2);
				expect(toggle.children[0].attrs["aria-checked"]).toBe("false");
				expect(toggle.children[1].attrs["aria-checked"]).toBe("true");
				expect(toggle.children[1].cls).toContain("active");

				expect(todayBtn.tag).toBe("button");
				expect(todayBtn.cls).toContain("clickable-icon");
				expect(todayBtn.cls).toContain("persian-calendar__go-current");
				expect(todayBtn.text).toBe("");
				expect(todayBtn.attrs["aria-label"]).toBe(t("modal.datePicker.goToToday"));
				expect(iconSpy).toHaveBeenCalledOnce();
				expect(iconSpy).toHaveBeenCalledWith(todayBtn, "locate-fixed");
				expect(tooltipSpy).toHaveBeenCalledOnce();
				expect(tooltipSpy).toHaveBeenCalledWith(todayBtn, t("modal.datePicker.goToToday"));

				todayBtn.onclick?.();
				expect(goToCurrentSpy).toHaveBeenCalledOnce();
				goToCurrentSpy.mockRestore();
			}
		} finally {
			iconSpy.mockRestore();
			tooltipSpy.mockRestore();
			setLocal("en");
		}
	});

	it("closes popovers without restoring focus into the property container when selecting a date", () => {
		const selected: string[] = [];
		const picker = new DatePicker(
			{} as obsidian.App,
			{ ...DEFAULT_SETTING, language: "en" },
			"2026-12-27",
			(val) => selected.push(val),
		);
		const internal = picker as unknown as {
			isPopoverOpen: boolean;
			closePopover: (restoreFocus: boolean) => void;
			selectDate: (date: CalendarDate) => void;
		};
		const callOrder: string[] = [];
		const closePopoverSpy = vi
			.spyOn(internal, "closePopover")
			.mockImplementation((restoreFocus) => {
				callOrder.push(`closePopover:${restoreFocus}`);
				internal.isPopoverOpen = false;
			});
		const onSelectSpy = (picker as unknown as { onSelect: (val: string) => void }).onSelect;
		(picker as unknown as { onSelect: (val: string) => void }).onSelect = (val) => {
			callOrder.push(`onSelect:${val}`);
			onSelectSpy(val);
		};

		internal.isPopoverOpen = true;
		internal.selectDate(new CalendarDate(PERSIAN_CALENDAR, 1405, 10, 6));

		expect(closePopoverSpy).toHaveBeenCalledWith(false);
		expect(callOrder).toEqual(["closePopover:false", "onSelect:2026-12-27"]);
		expect(selected).toEqual(["2026-12-27"]);
	});
});
