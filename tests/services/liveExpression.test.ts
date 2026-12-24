import type { Editor, MarkdownRenderChild } from "obsidian";
import { TFile } from "obsidian";
import { setAdapter } from "persian-holidays";
import { DEFAULT_SETTING, GREGORIAN_MONTHS_NAME } from "src/constants";
import type PersianCalendarPlugin from "src/main";
import LiveExpression, {
	LIVE_EXPRESSION_KEYS,
	LIVE_EXPRESSION_PATTERN,
} from "src/services/LiveExpression";
import { Text } from "@codemirror/state";
import {
	createLiveExpressionEditorExtension,
	LiveExpressionWidget,
} from "src/services/LiveExpression/livePreviewExtension";
import Suggestion from "src/services/Suggestion";
import type { TSetting } from "src/types";
import { setDefaultEventAdapter } from "src/utils/eventUtils/eventAdapter";

beforeAll(() => {
	setAdapter(setDefaultEventAdapter());
});

function makeWindow() {
	const document = Object.assign(new EventTarget(), { visibilityState: "visible" });
	return Object.assign(new EventTarget(), {
		document,
		setTimeout,
		clearTimeout,
		setInterval,
		clearInterval,
	});
}

function createMockEnv(
	settingOverrides: Partial<TSetting> = {},
	existingWindows: ReturnType<typeof makeWindow>[] = [],
) {
	const mainWindow = makeWindow();
	const workspaceEvents = new Map<string, (_workspaceWindow: unknown, win: Window) => void>();
	const mainDoc = new FakeDocument();
	vi.stubGlobal("window", mainWindow);
	vi.stubGlobal("createFragment", () => new FakeFragment(mainDoc));
	vi.stubGlobal("createSpan", (options: SpanOptions) => mainDoc.makeSpan(options));
	const plugin = {
		app: {
			workspace: {
				iterateAllLeaves: (visit: (leaf: unknown) => void) => {
					for (const win of existingWindows) visit({ view: { containerEl: { win } } });
				},
				on: (event: string, callback: (_workspaceWindow: unknown, win: Window) => void) => {
					workspaceEvents.set(event, callback);
					return event;
				},
				offref: (event: string) => workspaceEvents.delete(event),
			},
		},
		setting: { ...DEFAULT_SETTING, ...settingOverrides },
		getAllCustomEvents: () => [],
	} as unknown as PersianCalendarPlugin;

	const liveExpression = new LiveExpression(plugin);
	plugin.liveExpression = liveExpression;

	return { plugin, liveExpression, mainWindow, workspaceEvents };
}

type FakeNode = FakeElement | FakeText;
type SpanOptions = { cls: string; attr: { "data-key": string }; text: string };

class FakeText {
	parentElement: FakeElement | null = null;
	parentNode: FakeElement | null = null;

	constructor(public nodeValue: string) {}
}

class FakeFragment {
	children: FakeNode[] = [];

	constructor(public ownerDocument: FakeDocument) {}

	appendText(text: string): void {
		this.children.push(new FakeText(text));
	}

	createSpan(options: SpanOptions): FakeElement {
		const span = this.ownerDocument.makeSpan(options);
		this.children.push(span);
		return span;
	}
}

class FakeElement {
	childNodes: FakeNode[] = [];
	className = "";
	dataset: Record<string, string> = {};
	parentElement: FakeElement | null = null;
	parentNode: FakeElement | null = null;
	textContent = "";
	readonly tagName = "DIV";
	readonly classList = { contains: (_token: string) => false };

	constructor(public ownerDocument: FakeDocument) {}

	appendChild(node: FakeNode): FakeNode {
		node.parentElement = this;
		node.parentNode = this;
		this.childNodes.push(node);
		return node;
	}

	replaceChild(replacement: FakeFragment, previous: FakeNode): void {
		const index = this.childNodes.indexOf(previous);
		for (const node of replacement.children) {
			node.parentElement = this;
			node.parentNode = this;
		}
		this.childNodes.splice(index, 1, ...replacement.children);
	}

	getTextNodes(): FakeText[] {
		return this.childNodes.flatMap((node) =>
			node instanceof FakeText ? [node] : node.getTextNodes(),
		);
	}
}

class FakeDocument {
	createTreeWalker(root: FakeElement) {
		const textNodes = root.getTextNodes();
		let index = 0;
		return { nextNode: () => textNodes[index++] ?? null };
	}

	adoptNode<T extends FakeElement | FakeFragment>(node: T): T {
		node.ownerDocument = this;
		return node;
	}

	makeSpan({ cls, attr, text }: SpanOptions): FakeElement {
		const span = new FakeElement(this);
		span.className = cls;
		span.dataset.key = attr["data-key"];
		span.textContent = text;
		return span;
	}
}

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});
describe("LiveExpression service", () => {
	it("defaults Live Expression output to English", () => {
		expect(DEFAULT_SETTING.liveExpressionOutputLanguage).toBe("en");
	});

	it("exposes one readable, alias-free canonical name for each expression", () => {
		expect(LIVE_EXPRESSION_KEYS).toHaveLength(39);
		expect(LIVE_EXPRESSION_KEYS).toEqual(
			expect.arrayContaining(["HH", "now:jMM", "now:jDD", "now:events", "now:day.progress"]),
		);
		expect(LIVE_EXPRESSION_KEYS.every((key) => /^(?:HH|mm|ss|now:[A-Za-z.]+)$/.test(key))).toBe(
			true,
		);
		expect(new Set(LIVE_EXPRESSION_KEYS).size).toBe(39);
	});

	it.each([
		["ثانیه", "second"],
		["دقیقه", "minute"],
		["درصد روز", "minute"],
		["سال شمسی", "day"],
		["مناسبت", "day"],
	] as const)("refreshes %s at %s cadence", (key, cadence) => {
		const { liveExpression } = createMockEnv();
		expect(liveExpression.getCadence(key)).toBe(cadence);
	});

	describe("live countdowns", () => {
		beforeEach(() => {
			vi.useFakeTimers();
			// Midnight in Tehran at the start of 1404, with a fractional second.
			vi.setSystemTime(new Date("2025-03-20T20:30:00.500Z"));
		});

		it.each([
			["1404-01-01", "Now"],
			["1404-01-02", "1 day, 00:00:00 remaining"],
			["1404-01-02 01:02", "1 day, 01:02:00 remaining"],
			["1404-01-02 01:02:03", "1 day, 01:02:03 remaining"],
			["1403-12-30 23:59:59", "00:00:01 elapsed"],
			["1403-12-29 22:59:00", "1 day, 01:01:00 elapsed"],
			["01-02", "1 day, 00:00:00 remaining"],
			["01-01 00:01", "00:01:00 remaining"],
			["01-01 00:00:02", "00:00:02 remaining"],
			["01-01", "365 days, 00:00:00 remaining"],
			["12-30", "1825 days, 00:00:00 remaining"],
		])("evaluates %s at second cadence", (key, expected) => {
			const { liveExpression } = createMockEnv({ liveExpressionOutputLanguage: "en" });
			expect(liveExpression.calculateValue(key)).toBe(expected);
			expect(liveExpression.getCadence(key)).toBe("second");
		});

		it.each([
			["1404-01-07 10:40:30", "6 روز و 10:40:30 مانده"],
			["1403-12-24 13:19:30", "6 روز و 10:40:30 گذشته"],
			["1404-01-01 02:15:08", "02:15:08 مانده"],
		])("uses the compact Persian clock for %s", (key, expected) => {
			const { liveExpression } = createMockEnv({ liveExpressionOutputLanguage: "fa" });
			expect(liveExpression.calculateValue(key)).toBe(expected);
		});

		it.each([
			["fa", "fa", "۶ روز و ۱۰:۴۰:۳۰ مانده"],
			["fa", "en", "6 روز و 10:40:30 مانده"],
			["en", "fa", "۶ days, ۱۰:۴۰:۳۰ remaining"],
			["en", "en", "6 days, 10:40:30 remaining"],
		] as const)(
			"keeps countdown text %s and numerals %s independent",
			(outputLanguage, numeralLanguage, expected) => {
				const { liveExpression } = createMockEnv({
					liveExpressionOutputLanguage: outputLanguage,
					liveExpressionNumeralLanguage: numeralLanguage,
				});
				expect(liveExpression.calculateValue("1404-01-07 10:40:30")).toBe(expected);
			},
		);

		it("resolves each target with the Tehran offset in effect on that date", () => {
			const { liveExpression } = createMockEnv({ liveExpressionOutputLanguage: "en" });
			vi.setSystemTime(new Date("2021-03-20T20:30:00Z")); // 1400-01-01 midnight
			expect(liveExpression.calculateValue("1400-01-02 00:15")).toBeNull();
			expect(liveExpression.calculateValue("1400-01-03")).toBe("1 day, 23:00:00 remaining");
		});

		it("counts down to Esfand 30 during a leap year and rolls over after its time", () => {
			const { liveExpression } = createMockEnv({ liveExpressionOutputLanguage: "en" });
			vi.setSystemTime(new Date("2025-03-19T20:29:59Z"));
			expect(liveExpression.calculateValue("12-30")).toBe("00:00:01 remaining");
			vi.advanceTimersByTime(2000);
			expect(liveExpression.calculateValue("12-30")).toBe(
				liveExpression.calculateValue("1408-12-30"),
			);
		});

		it.each([
			"0000-01-01",
			"9999-01-01",
			"1404-12-30",
			"07-31",
			"12-31",
			"00-01",
			"13-01",
			"01-00",
			"1404-1-01",
			"1-01",
			"01-1",
			"۱۴۰۴-01-01",
			"٠١-٠١",
			"01-01 ۱۲:۰۰",
			"01-01 24:00",
			"01-01 23:60",
			"01-01 23:59:60",
			"01-01 1:00",
			"01-01 12",
			"01-01 12:00:0",
			"01-01T12:00",
			"01-01  12:00",
			" 01-01",
			"01-01 ",
			"01-01\n",
			"01-01 00:00Z",
		])("leaves invalid target %j unresolved", (key) => {
			expect(createMockEnv().liveExpression.calculateValue(key)).toBeNull();
		});

		it("updates both views through one timer and preserves invalid text", () => {
			const { plugin, liveExpression } = createMockEnv({ liveExpressionOutputLanguage: "fa" });
			const doc = new FakeDocument();
			const root = new FakeElement(doc);
			const key = "1404-01-01 00:00:01";
			root.appendChild(new FakeText(`{+${key}} / {+1404-12-30}`));
			liveExpression.handlePostProcess(
				root as never,
				{ addChild: (child: { onload(): void }) => child.onload() } as never,
			);
			const rendered = root.childNodes[0] as FakeElement;
			expect(rendered.textContent).toBe("00:00:01 مانده");
			expect(rendered.ownerDocument).toBe(doc);
			expect(rendered.dataset.key).toBe(key);
			expect((root.childNodes[1] as FakeText).nodeValue).toBe(" / {+1404-12-30}");
			const previewDoc = new FakeDocument();
			const widget = new LiveExpressionWidget(
				key,
				rendered.textContent,
				liveExpression.getCadence(key),
				liveExpression,
			);
			const preview = widget.toDOM({ dom: { doc: previewDoc } } as never);
			expect(preview.ownerDocument).toBe(previewDoc);
			expect(preview.dataset.key).toBe(key);
			expect(vi.getTimerCount()).toBe(1);
			vi.advanceTimersByTime(1000);
			expect(rendered.textContent).toBe("اکنون");
			expect(preview.textContent).toBe("اکنون");
			plugin.setting.liveExpressionNumeralLanguage = "fa";
			vi.advanceTimersByTime(1000);
			expect(rendered.textContent).toBe("۰۰:۰۰:۰۱ گذشته");
			plugin.setting.liveExpressionOutputLanguage = "en";
			liveExpression.refresh();
			expect(preview.textContent).toBe("۰۰:۰۰:۰۱ elapsed");
			widget.destroy(preview);
			liveExpression.destroy();
			expect(vi.getTimerCount()).toBe(0);
		});
	});

	describe("demand-driven timer scheduler", () => {
		it("starts and stops second-cadence timer only while subscribed", () => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date("2025-03-21T08:35:09Z"));

			const { liveExpression } = createMockEnv();
			const onTick = vi.fn();

			expect(liveExpression.getActiveListenerCount()).toBe(0);
			const unsubscribe = liveExpression.subscribe("second", onTick);
			expect(liveExpression.getActiveListenerCount("second")).toBe(1);

			vi.advanceTimersByTime(3000);
			expect(onTick).toHaveBeenCalledTimes(3);

			unsubscribe();
			vi.advanceTimersByTime(5000);
			expect(onTick).toHaveBeenCalledTimes(3);
		});

		it("aligns minute-cadence timer to a minute boundary and stops on unsubscribe", () => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date("2025-03-21T08:35:45Z"));

			const { liveExpression } = createMockEnv();
			const onTick = vi.fn();
			const unsubscribe = liveExpression.subscribe("minute", onTick);

			vi.advanceTimersByTime(14_000);
			expect(onTick).not.toHaveBeenCalled();
			vi.advanceTimersByTime(1_000);
			expect(onTick).toHaveBeenCalledTimes(1);

			unsubscribe();
			vi.advanceTimersByTime(60_000);
			expect(onTick).toHaveBeenCalledTimes(1);
		});

		it("updates padded date components on the shared Tehran day tick", () => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date("2025-03-21T20:29:58Z"));

			const { liveExpression } = createMockEnv();
			const day = "روز ماه شمسی";
			const onDay = vi.fn(() => liveExpression.calculateValue(day));
			const unsubscribe = liveExpression.subscribe(liveExpression.getCadence(day), onDay);

			vi.advanceTimersByTime(2100);
			expect(onDay).toHaveReturnedWith("02");

			unsubscribe();
			expect(vi.getTimerCount()).toBe(0);
		});

		it("recalculates from the current Tehran time on resume and removes resume listeners", () => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date("2025-03-20T20:29:58Z"));
			const existingPopout = makeWindow();
			const { liveExpression, mainWindow, workspaceEvents } = createMockEnv({}, [existingPopout]);
			const popout = makeWindow();
			const popoutWindow = popout as unknown as Window;
			workspaceEvents.get("window-open")?.(null, popoutWindow);
			const onSecond = vi.fn(() => liveExpression.calculateValue("ثانیه"));
			const onMinute = vi.fn(() => liveExpression.calculateValue("دقیقه"));
			const onDay = vi.fn(() => liveExpression.calculateValue("روز ماه شمسی"));
			const unsubscribeSecond = liveExpression.subscribe("second", onSecond);
			const unsubscribeMinute = liveExpression.subscribe("minute", onMinute);
			const unsubscribeDay = liveExpression.subscribe("day", onDay);
			vi.setSystemTime(new Date("2025-03-20T20:30:05Z"));
			existingPopout.document.dispatchEvent(new Event("visibilitychange"));

			expect(onSecond).toHaveReturnedWith("05");
			expect(onMinute).toHaveReturnedWith("00");
			expect(onDay).toHaveReturnedWith("01");
			mainWindow.dispatchEvent(new Event("focus"));
			expect(onSecond).toHaveBeenCalledOnce();
			expect(onMinute).toHaveBeenCalledOnce();
			expect(onDay).toHaveBeenCalledOnce();
			vi.setSystemTime(new Date("2025-03-20T20:30:06Z"));
			popout.dispatchEvent(new Event("focus"));
			expect(onSecond).toHaveReturnedWith("06");
			expect(onSecond).toHaveBeenCalledTimes(2);

			workspaceEvents.get("window-close")?.(null, popoutWindow);
			vi.setSystemTime(new Date("2025-03-20T20:30:07Z"));
			popout.dispatchEvent(new Event("focus"));
			expect(onSecond).toHaveBeenCalledTimes(2);
			vi.advanceTimersByTime(1000);
			expect(onSecond).toHaveReturnedWith("08");

			const removeFocus = vi.spyOn(mainWindow, "removeEventListener");
			const removeVisibility = vi.spyOn(existingPopout.document, "removeEventListener");
			liveExpression.destroy();
			expect(removeFocus).toHaveBeenCalledWith("focus", expect.any(Function));
			expect(removeVisibility).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
			expect(workspaceEvents.size).toBe(0);
			expect(vi.getTimerCount()).toBe(0);
			unsubscribeSecond();
			unsubscribeMinute();
			unsubscribeDay();
		});
	});

	describe("expression values", () => {
		beforeEach(() => {
			vi.useFakeTimers();
			// Friday, 1 Farvardin 1404, 12:05:09 in Tehran.
			vi.setSystemTime(new Date("2025-03-21T08:35:09Z"));
		});

		it("composes live date and time tokens using Tehran time", () => {
			const { liveExpression } = createMockEnv();
			expect(liveExpression.calculateValue("now:jYYYY-jMM-jDD HH:mm")).toBe("1404-01-01 12:05");
			expect(liveExpression.calculateValue("HH:mm:ss")).toBe("12:05:09");
			expect(liveExpression.calculateValue("now:events")).toBe(
				liveExpression.calculateValue("مناسبت"),
			);
			expect(liveExpression.calculateValue("note:jYYYY")).toBeNull();
			expect(liveExpression.calculateValue("note:events")).toBeNull();
			expect(liveExpression.getCadence("now:jYYYY-jMM-jDD")).toBe("day");
			expect(liveExpression.getCadence("now:[ss] HH:mm")).toBe("minute");
			expect(liveExpression.getCadence("HH:mm:ss")).toBe("second");
		});

		it.each([
			["ss", "ثانیه", "09"],
			["now:jYYYY", "سال شمسی", "1404"],
			["now:day.progress", "درصد روز", "50.3"],
			["now:events", "مناسبت", null],
		])("preserves values and refresh timing for %s and %s", (key, legacy, expected) => {
			const { liveExpression } = createMockEnv();
			const value = liveExpression.calculateValue(key);
			if (expected !== null) expect(value).toBe(expected);
			expect(value).toBe(liveExpression.calculateValue(legacy));
			expect(liveExpression.getCadence(key)).toBe(liveExpression.getCadence(legacy));
		});

		it("uses padded English date and time components by default", () => {
			const { liveExpression } = createMockEnv();
			const value = (key: string) => liveExpression.calculateValue(key);

			for (const key of LIVE_EXPRESSION_KEYS) {
				expect(value(key), key).not.toBeNull();
				expect(String(value(key)), key).not.toMatch(/[۰-۹٠-٩]/);
			}

			expect(value("ساعت")).toBe("12");
			expect(value("دقیقه")).toBe("05");
			expect(value("ثانیه")).toBe("09");
			expect(value("شماره ماه شمسی")).toBe("01");
			expect(value("روز ماه شمسی")).toBe("01");
			expect(value("شماره ماه میلادی")).toBe("03");
			expect(value("روز ماه میلادی")).toBe("21");
			expect(value("شماره ماه قمری")).toMatch(/^\d{2}$/);
			expect(value("روز ماه قمری")).toMatch(/^\d{2}$/);
		});

		it("accepts only exact canonical names and has no placeholder fallback", () => {
			const { liveExpression } = createMockEnv();

			for (const key of [
				"ساعت عدد",
				"ساعت ۲رقم",
				"دقیقه ۲رقم",
				"زمان ۱۲ساعته",
				"زمان یونیکس",
				"برج",
				"برج فارسی",
				"تا نوروز",
				"تا_نوروز_روز",
				"نام_ماه",
				"مناسبت_امروز",
				"تاریخ شمسی جاری",
			]) {
				expect(liveExpression.calculateValue(key), key).toBeNull();
			}

			expect(liveExpression.calculateValue(" شماره ماه ")).toBeNull();
		});

		it.each([
			["fa", "fa", "فروردین", "مارس", "جمعه", "بله", "۱۴۰۴", "۱۲", "رویداد ۱۲۳"],
			["fa", "en", "فروردین", "مارس", "جمعه", "بله", "1404", "12", "رویداد 123"],
			["en", "fa", "Farvardin", "March", "Friday", "Yes", "۱۴۰۴", "۱۲", "رویداد ۱۲۳"],
			["en", "en", "Farvardin", "March", "Friday", "Yes", "1404", "12", "رویداد 123"],
		] as const)(
			"keeps output text %s and numerals %s independent",
			(
				outputLanguage,
				numeralLanguage,
				month,
				gregorianMonth,
				weekday,
				holiday,
				year,
				hour,
				eventTitle,
			) => {
				const { plugin, liveExpression } = createMockEnv({
					liveExpressionOutputLanguage: outputLanguage,
					liveExpressionNumeralLanguage: numeralLanguage,
				});
				plugin.getAllCustomEvents = () => [
					{
						id: "mixed-digits",
						title: "رویداد ۱۲٣",
						calendar: "jalali",
						month: 1,
						day: 1,
						enabled: true,
						isHoliday: false,
					},
				];

				expect(liveExpression.calculateValue("نام ماه شمسی")).toBe(month);
				expect(liveExpression.calculateValue("نام ماه میلادی")).toBe(gregorianMonth);
				expect(liveExpression.calculateValue("نام روز")).toBe(weekday);
				expect(liveExpression.calculateValue("تعطیل")).toBe(holiday);
				expect(liveExpression.calculateValue("سال شمسی")).toBe(year);
				expect(liveExpression.calculateValue("ساعت")).toBe(hour);
				expect(liveExpression.calculateValue("مناسبت")).toEqual(
					expect.stringContaining(eventTitle),
				);
			},
		);

		it.each(["fa", "en"] as const)(
			"resolves the Gregorian month name from the shared %s data",
			(locale) => {
				const { liveExpression } = createMockEnv({ liveExpressionOutputLanguage: locale });
				expect(liveExpression.calculateValue("نام ماه میلادی")).toBe(
					GREGORIAN_MONTHS_NAME[locale][3],
				);
			},
		);

		it.each([
			["fa", "بدون مناسبت"],
			["en", "No events"],
		] as const)(
			"localizes the empty event value in %s",
			(liveExpressionOutputLanguage, expected) => {
				const { liveExpression } = createMockEnv({
					liveExpressionOutputLanguage,
					showIROfficialEvents: false,
					showIRHistoricalEvents: false,
					showIRAncientEvents: false,
					showShiaEvents: false,
					showSunniEvents: false,
					showGlobalEvents: false,
				});

				expect(liveExpression.calculateValue("مناسبت")).toBe(expected);
			},
		);
	});

	describe("syntax and suggestions", () => {
		it("creates the Live Preview extension from the shared parser", () => {
			const { liveExpression } = createMockEnv();
			expect(liveExpression.createEditorExtension()).toBeDefined();
		});

		it("refreshes a mounted Reading View expression without modifying Markdown", () => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date("2025-03-21T08:35:09Z"));

			const { plugin, liveExpression } = createMockEnv({
				liveExpressionOutputLanguage: "fa",
				showIROfficialEvents: false,
				showIRHistoricalEvents: false,
				showIRAncientEvents: false,
				showShiaEvents: false,
				showSunniEvents: false,
				showGlobalEvents: false,
			});
			const document = new FakeDocument();
			const root = new FakeElement(document);
			root.appendChild(new FakeText("اکنون {+now:events} / {#مناسبت}"));
			const addChild = vi.fn((child: MarkdownRenderChild) => child.onload());

			liveExpression.handlePostProcess(root as never, { addChild } as never);

			expect(root.childNodes).toHaveLength(3);
			expect((root.childNodes[0] as FakeText).nodeValue).toBe("اکنون ");
			expect((root.childNodes[1] as FakeElement).textContent).toBe("بدون مناسبت");
			expect((root.childNodes[2] as FakeText).nodeValue).toBe(" / {#مناسبت}");
			expect(addChild).toHaveBeenCalledTimes(1);

			plugin.getAllCustomEvents = () => [
				{
					id: "today",
					title: "جلسه",
					calendar: "jalali",
					month: 1,
					day: 1,
					enabled: true,
					isHoliday: false,
				},
			];
			liveExpression.refresh();
			expect((root.childNodes[1] as FakeElement).textContent).toBe("جلسه");
		});

		it("refreshes a mounted Live Preview widget and cleans up its subscription", () => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date("2025-03-21T08:35:09Z"));
			const { plugin, liveExpression } = createMockEnv({
				showIROfficialEvents: false,
				showIRHistoricalEvents: false,
				showIRAncientEvents: false,
				showShiaEvents: false,
				showSunniEvents: false,
				showGlobalEvents: false,
			});
			const widget = new LiveExpressionWidget(
				"now:events",
				liveExpression.calculateValue("now:events") ?? "",
				liveExpression.getCadence("now:events"),
				liveExpression,
			);
			const span = widget.toDOM();
			plugin.getAllCustomEvents = () => [
				{
					id: "today",
					title: "جلسه",
					calendar: "jalali",
					month: 1,
					day: 1,
					enabled: true,
					isHoliday: false,
				},
			];
			liveExpression.refresh();
			expect(span.textContent).toBe("جلسه");

			widget.destroy(span);
			expect(liveExpression.getActiveListenerCount()).toBe(0);
		});

		it("matches only the new syntax with Unicode names", () => {
			const source = "{+نام ماه شمسی} {+شماره ماه شمسی} {#نام_ماه}";
			const pattern = new RegExp(LIVE_EXPRESSION_PATTERN.source, "g");
			expect(Array.from(source.matchAll(pattern), (match) => match[1])).toEqual([
				"نام ماه شمسی",
				"شماره ماه شمسی",
			]);
			expect("{#نام ماه}".match(new RegExp(LIVE_EXPRESSION_PATTERN.source))).toBeNull();
		});

		it("suggests and inserts exactly the canonical new-syntax expression", () => {
			const { liveExpression, plugin } = createMockEnv();
			const provider = liveExpression.toProvider();
			const file = new TFile();
			plugin.app.workspace.getActiveFile = () => file;
			const suggestion = new Suggestion(plugin.app, [provider]);
			const line = "متن {+now:jM";
			const replaceRange = vi.fn();
			const editor = { getLine: () => line, getRange: () => "", replaceRange } as unknown as Editor;
			const end = { line: 0, ch: line.length };
			const start = { line: 0, ch: line.indexOf("{") };
			expect(suggestion.onTrigger(end, editor)).toMatchObject({ start, end, query: "now:jM" });
			suggestion.selectSuggestion("{+now:jMM}");
			expect(replaceRange).toHaveBeenCalledWith("{+now:jMM}", start, end);

			expect("{+now:jM".match(provider.trigger)?.[1]).toBe("{+now:jM");
			expect("متن {{+now:jM".match(provider.trigger)).toBeNull();
			expect("متن {#now:jM".match(provider.trigger)).toBeNull();
			expect(provider.getSuggestions("now:jM")).toContain("{+now:jMM}");
			expect(provider.getSuggestions("")).toEqual(LIVE_EXPRESSION_KEYS.map((key) => `{+${key}}`));
			expect(provider.getSuggestions("شماره ماه شمسی")).toEqual([]);
			expect(provider.getSuggestions("نوروز")).toEqual([]);
			expect(provider.onSelect("{+now:events}", {} as never)).toBe("{+now:events}");
		});
	});
});

it.each([
	["@ا", 0],
	["@/ا", 0],
	["{+x", 1],
	["{{x", 2],
] as const)("limits paired closers for %s", (trigger, count) => {
	const { plugin } = createMockEnv();
	const suggestion = new Suggestion(plugin.app, [
		{ trigger: /@.*$|\{[+{].*$/, onSelect: () => "selected", getSuggestions: () => [] },
	]);
	const replaceRange = vi.fn();
	const line = "(" + trigger + "}})";
	const end = 1 + trigger.length;
	suggestion.onTrigger(
		{ line: 0, ch: end },
		{ getLine: () => line, replaceRange } as unknown as Editor,
		new TFile(),
	);
	suggestion.selectSuggestion("selected");
	expect(replaceRange).toHaveBeenCalledWith(
		"selected",
		{ line: 0, ch: 1 },
		{ line: 0, ch: end + count },
	);
});
it("keeps mixed fences literal and reuses the unchanged 10000-line prefix on cursor movement", () => {
	const { liveExpression } = createMockEnv();
	const plugin = createLiveExpressionEditorExtension(liveExpression) as unknown as {
		create: (view: unknown) => { decorations: { size: number }; update: (update: unknown) => void };
	};
	const doc = Text.of([
		...Array<string>(10000).fill("text"),
		"  ````md",
		"~~~",
		"{+now:jMM}",
		"```",
		"{+now:jMM}",
		"`````",
		"{+now:jMM} `{+now:jMM}`",
	]);
	const line = vi.spyOn(doc, "line");
	const ranges = [{ from: 0, to: 0 }];
	const view = {
		state: { field: () => true, selection: { ranges }, doc },
		visibleRanges: [{ from: doc.line(10003).from, to: doc.length }],
	};
	line.mockClear();
	const instance = plugin.create(view);
	expect(instance.decorations.size).toBe(1);
	expect(line).toHaveBeenCalledTimes(10007);
	ranges[0] = { from: doc.length - 17, to: doc.length - 17 };
	line.mockClear();
	instance.update({ view, selectionSet: true });
	expect(instance.decorations.size).toBe(0);
	expect(line).toHaveBeenCalledTimes(5);
	view.state.doc = Text.of(["outside", "{+now:jMM}"]);
	view.visibleRanges = [{ from: 8, to: view.state.doc.length }];
	instance.update({ view, docChanged: true });
	expect(instance.decorations.size).toBe(1);
});
