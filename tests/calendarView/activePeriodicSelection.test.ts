import type { App, WorkspaceLeaf } from "obsidian";
import type * as Obsidian from "obsidian";
import { MarkdownView, TFile } from "obsidian";
import { setAdapter } from "persian-holidays";
import { DEFAULT_SETTING } from "src/constants";
import { profiles, profilePatch, kinds } from "src/services/profiles";
import type PersianCalendarPlugin from "src/main";
import CalendarView from "src/templates/CalendarView";
import type { TSetting } from "src/types";
import { dateToJalali, todayTehran } from "src/utils/dateUtils";
import { setDefaultEventAdapter } from "src/utils/eventUtils/eventAdapter";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async (importOriginal) => {
	const actual = await importOriginal<typeof Obsidian>();
	class ViewMock {
		declare containerEl: HTMLElement;
		constructor(public leaf: WorkspaceLeaf) {}
	}
	return {
		...actual,
		View: ViewMock,
	};
});

type MockNode = {
	tag: string;
	classes: Set<string>;
	textContent: string;
	attrs: Record<string, string>;
	cssProps: Record<string, string>;
	children: MockNode[];
	parent?: MockNode;
	listeners: Record<string, Array<(e?: unknown) => void>>;
	replaceChildren: () => void;
	remove: () => void;
	getBoundingClientRect?: () => { left: number; top: number; width: number; height: number };
	createDiv: (opts?: {
		cls?: string | string[];
		text?: string;
		attr?: Record<string, string>;
	}) => MockNode;
	createSpan: (opts?: {
		cls?: string | string[];
		text?: string;
		attr?: Record<string, string>;
	}) => MockNode;
	createEl: (
		tag: string,
		opts?: { cls?: string | string[]; text?: string; attr?: Record<string, string> },
	) => MockNode;
	addClass: (...cls: string[]) => void;
	setAttribute: (k: string, v: string) => void;
	setCssProps: (props: Record<string, string>) => void;
	addEventListener: (event: string, cb: () => void) => void;
	click: () => void;
	querySelector: (selector: string) => MockNode | null;
	querySelectorAll: (selector: string) => MockNode[];
	classList: { add: (...cls: string[]) => void };
};

function createMockNode(tag = "div"): MockNode {
	const node: MockNode = {
		tag,
		classes: new Set<string>(),
		textContent: "",
		attrs: {},
		cssProps: {},
		children: [],
		listeners: {},
		replaceChildren() {
			node.children = [];
		},
		remove() {
			if (!node.parent) return;
			node.parent.children = node.parent.children.filter((child) => child !== node);
			node.parent = undefined;
		},
		createDiv(opts) {
			return node.createEl("div", opts);
		},
		createSpan(opts) {
			return node.createEl("span", opts);
		},
		createEl(childTag, opts) {
			const child = createMockNode(childTag);
			if (opts?.cls) {
				const list = Array.isArray(opts.cls) ? opts.cls : opts.cls.split(/\s+/).filter(Boolean);
				child.addClass(...list);
			}
			if (opts?.text !== undefined) {
				child.textContent = opts.text;
			}
			if (opts?.attr) {
				Object.assign(child.attrs, opts.attr);
			}
			child.parent = node;
			node.children.push(child);
			return child;
		},
		addClass(...cls) {
			for (const item of cls) {
				for (const part of item.split(/\s+/).filter(Boolean)) {
					node.classes.add(part);
				}
			}
		},
		setAttribute(k, v) {
			node.attrs[k] = v;
		},
		setCssProps(props) {
			Object.assign(node.cssProps, props);
		},
		addEventListener(event, cb) {
			(node.listeners[event] ??= []).push(cb);
		},
		click() {
			for (const cb of node.listeners.click ?? []) cb();
		},
		querySelector(selector) {
			return node.querySelectorAll(selector)[0] ?? null;
		},
		querySelectorAll(selector) {
			const selectors = selector
				.split(",")
				.map((s) => s.trim().replace(/^\./, ""))
				.filter(Boolean);
			const matches: MockNode[] = [];
			const visit = (cur: MockNode) => {
				for (const child of cur.children) {
					if (selectors.some((cls) => child.classes.has(cls))) {
						matches.push(child);
					}
					visit(child);
				}
			};
			visit(node);
			return matches;
		},
		classList: {
			add(...cls) {
				node.addClass(...cls);
			},
		},
	};
	return node;
}

function makeFile(path: string): TFile {
	const file = new TFile();
	file.path = path;
	file.basename =
		path
			.split("/")
			.pop()
			?.replace(/\.[^/.]+$/, "") ?? "";
	return file;
}

function createHarness(settingOverrides: Partial<TSetting> = {}) {
	let activeMarkdownFile: TFile | null = null;
	let calendarIsActive = false;
	const workspaceListeners = new Map<string, Array<() => void>>();
	const files = new Map<string, TFile>();
	const openDailyNotesTimeline = vi.fn(async () => {});

	const app = {
		vault: {
			getAbstractFileByPath: (path: string) => files.get(path) ?? null,
		},
		workspace: {
			on: (event: string, cb: () => void) => {
				const list = workspaceListeners.get(event) ?? [];
				list.push(cb);
				workspaceListeners.set(event, list);
				return { event, cb };
			},
			getActiveViewOfType: (type: unknown) => {
				if (type === MarkdownView) {
					if (!activeMarkdownFile) return null;
					const mv = new MarkdownView({} as WorkspaceLeaf);
					mv.file = activeMarkdownFile;
					return mv;
				}
				if (type === CalendarView) {
					return calendarIsActive ? view : null;
				}
				return null;
			},
		},
	} as unknown as App;

	const setting: TSetting = {
		...DEFAULT_SETTING,
		language: "en",
		seasonalNotesEnabled: true,
		...settingOverrides,
	};

	const plugin = {
		setting,
		getAllCustomEvents: () => [],
		openDailyNotesTimeline,
	} as unknown as PersianCalendarPlugin;

	const containerEl = createMockNode("div");
	const viewPrototype = Object.getPrototypeOf(CalendarView.prototype) as { containerEl?: unknown };
	viewPrototype.containerEl = containerEl;
	const view = new CalendarView({} as WorkspaceLeaf, app, plugin) as CalendarView & {
		containerEl: HTMLElement;
		registerEvent: (ref: unknown) => void;
	};
	delete viewPrototype.containerEl;
	view.containerEl = containerEl as unknown as HTMLElement;
	view.registerEvent = vi.fn();

	vi.stubGlobal("window", {
		setInterval: vi.fn(() => 1),
		clearInterval: vi.fn(),
	});

	const trigger = (event: string) => {
		for (const cb of workspaceListeners.get(event) ?? []) {
			cb();
		}
	};

	const openMarkdownFile = (file: TFile | null) => {
		calendarIsActive = false;
		activeMarkdownFile = file;
		if (file) files.set(file.path, file);
		trigger("file-open");
	};

	const focusCalendar = () => {
		calendarIsActive = true;
		trigger("active-leaf-change");
	};

	return {
		view,
		containerEl,
		openMarkdownFile,
		focusCalendar,
		openDailyNotesTimeline,
		addVaultFile: (path: string) => {
			const file = makeFile(path);
			files.set(path, file);
			return file;
		},
	};
}

beforeAll(() => setAdapter(setDefaultEventAdapter()));
afterEach(() => {
	vi.unstubAllGlobals();
});

describe("CalendarView active periodic selection highlighting", () => {
	it("highlights the active weekly note and jumps to its month when needed", async () => {
		const { view, containerEl, openMarkdownFile } = createHarness();
		await view.onOpen();
		view["calendarState"].setJState(1405, 6);
		view.render();

		openMarkdownFile(makeFile("Journal/1405/Weekly/1405-W05.md"));

		const activeWeeks = containerEl.querySelectorAll(".persian-calendar__week-number--active");
		expect(activeWeeks).toHaveLength(1);
		expect(activeWeeks[0].textContent).toBe("5");
		expect(containerEl.querySelectorAll(".persian-calendar__day--active")).toHaveLength(0);
		expect(containerEl.querySelectorAll(".persian-calendar__season--active")).toHaveLength(0);
		expect(view["calendarState"].getJState()).toEqual({ jYearState: 1405, jMonthState: 1 });

		// Opening a non-periodic note clears the active week highlight
		openMarkdownFile(makeFile("Notes/Random.md"));
		expect(containerEl.querySelectorAll(".persian-calendar__week-number--active")).toHaveLength(0);

		await view.onClose();
	});

	it("navigates to the end-of-week month for year-boundary week 1 when needed", async () => {
		const { view, containerEl, openMarkdownFile } = createHarness({
			weekCalculation: "jalali-first-day-of-year",
		});
		await view.onOpen();
		view["calendarState"].setJState(1405, 6);
		view.render();

		// In jalali-first-day-of-year, 1404-01-01 is Friday, so 1404-W01 starts in 1403-12-25
		// (folder Journal/1403/Weekly) and is displayed in month 1404-01.
		openMarkdownFile(makeFile("Journal/1403/Weekly/1404-W01.md"));

		expect(view["calendarState"].getJState()).toEqual({ jYearState: 1404, jMonthState: 1 });
		const activeWeeks = containerEl.querySelectorAll(".persian-calendar__week-number--active");
		expect(activeWeeks).toHaveLength(1);
		expect(activeWeeks[0].textContent).toBe("1");

		await view.onClose();
	});

	it("keeps the currently displayed month when a boundary weekly note is already visible", async () => {
		const { view, containerEl, openMarkdownFile } = createHarness({
			weekCalculation: "jalali-first-day-of-year",
		});
		await view.onOpen();
		// 1405-W05 spans month 1 and month 2; start on month 1
		view["calendarState"].setJState(1405, 1);
		view.render();

		openMarkdownFile(makeFile("Journal/1405/Weekly/1405-W05.md"));

		expect(view["calendarState"].getJState()).toEqual({ jYearState: 1405, jMonthState: 1 });
		const activeWeeks = containerEl.querySelectorAll(".persian-calendar__week-number--active");
		expect(activeWeeks).toHaveLength(1);
		expect(activeWeeks[0].textContent).toBe("5");

		await view.onClose();
	});

	it("highlights the active quarterly (seasonal) note and preserves month within the same year", async () => {
		const { view, containerEl, openMarkdownFile, focusCalendar } = createHarness();
		await view.onOpen();
		view["calendarState"].setJState(1405, 5);
		view.render();

		// Opening Spring (S1) while viewing Mordad (month 5) of 1405 keeps month 5 and highlights Spring
		openMarkdownFile(makeFile("Journal/1405/Seasonal/1405-S1.md"));

		expect(view["calendarState"].getJState()).toEqual({ jYearState: 1405, jMonthState: 5 });
		const activeSeasons = containerEl.querySelectorAll(".persian-calendar__season--active");
		expect(activeSeasons).toHaveLength(1);
		expect(activeSeasons[0].textContent).toBe("Spring");
		expect(containerEl.querySelectorAll(".persian-calendar__day--active")).toHaveLength(0);
		expect(containerEl.querySelectorAll(".persian-calendar__week-number--active")).toHaveLength(0);

		// Focusing the calendar view does not clear active selection
		focusCalendar();
		expect(containerEl.querySelectorAll(".persian-calendar__season--active")).toHaveLength(1);

		// Opening a seasonal note from a different year jumps to that year and the season's first month
		openMarkdownFile(makeFile("Journal/1404/Seasonal/1404-S3.md"));
		expect(view["calendarState"].getJState()).toEqual({ jYearState: 1404, jMonthState: 7 });
		const nextActiveSeasons = containerEl.querySelectorAll(".persian-calendar__season--active");
		expect(nextActiveSeasons).toHaveLength(1);
		expect(nextActiveSeasons[0].textContent).toBe("Autumn");

		await view.onClose();
	});

	it("drops a stale selection without moving the browsed month", async () => {
		const { view, containerEl, openMarkdownFile } = createHarness();
		await view.onOpen();
		openMarkdownFile(makeFile("Journal/1405/Daily/2026-11-24.md"));
		expect(containerEl.querySelectorAll(".persian-calendar__day--active")).toHaveLength(1);
		const before = view["calendarState"].getJState();
		view.setting.dailyNoteFormat = "jYYYY-jMM-jDD";
		view.refreshCalendar(true);
		expect(containerEl.querySelectorAll(".persian-calendar__day--active")).toHaveLength(0);
		expect(view["calendarState"].getJState()).toEqual(before);
		await view.onClose();
	});

	it("switches cleanly between daily, weekly, and seasonal active highlights", async () => {
		const { view, containerEl, openMarkdownFile } = createHarness();
		await view.onOpen();

		openMarkdownFile(makeFile("Journal/1405/Daily/2026-11-24.md"));
		expect(containerEl.querySelectorAll(".persian-calendar__day--active")).toHaveLength(1);
		expect(containerEl.querySelectorAll(".persian-calendar__week-number--active")).toHaveLength(0);
		expect(containerEl.querySelectorAll(".persian-calendar__season--active")).toHaveLength(0);

		openMarkdownFile(makeFile("Journal/1405/Weekly/1405-W10.md"));
		expect(containerEl.querySelectorAll(".persian-calendar__day--active")).toHaveLength(0);
		expect(containerEl.querySelectorAll(".persian-calendar__week-number--active")).toHaveLength(1);
		expect(containerEl.querySelectorAll(".persian-calendar__season--active")).toHaveLength(0);

		openMarkdownFile(makeFile("Journal/1405/Seasonal/1405-S4.md"));
		expect(containerEl.querySelectorAll(".persian-calendar__day--active")).toHaveLength(0);
		expect(containerEl.querySelectorAll(".persian-calendar__week-number--active")).toHaveLength(0);
		expect(containerEl.querySelectorAll(".persian-calendar__season--active")).toHaveLength(1);

		await view.onClose();
	});

	it("shows Today button on current month to open today's note and swaps to go-current on other months", async () => {
		const { view, containerEl } = createHarness();
		const openDailySpy = vi
			.spyOn(view["notesService"], "openOrCreateDailyNote")
			.mockResolvedValue();
		const today = dateToJalali(todayTehran());

		await view.onOpen();

		// Current month displays Today button and hides go-current
		const todayBtns = containerEl.querySelectorAll(".persian-calendar__today-note");
		expect(todayBtns).toHaveLength(1);
		expect(todayBtns[0].textContent).toBe("Today");
		expect(containerEl.querySelectorAll(".persian-calendar__go-current")).toHaveLength(0);

		todayBtns[0].click();
		expect(openDailySpy).toHaveBeenCalledExactlyOnceWith(today.jy, today.jm, today.jd);

		// Navigating to another month hides Today button and shows go-current
		containerEl.querySelector(".persian-calendar__nav-previous")!.children[1].click();
		expect(containerEl.querySelectorAll(".persian-calendar__today-note")).toHaveLength(0);
		const goCurrentBtns = containerEl.querySelectorAll(".persian-calendar__go-current");
		expect(goCurrentBtns).toHaveLength(1);

		// Clicking go-current returns to current month and restores Today button
		goCurrentBtns[0].click();
		await vi.waitFor(() => {
			expect(view["calendarState"].getJState()).toEqual({
				jYearState: today.jy,
				jMonthState: today.jm,
			});
		});
		expect(containerEl.querySelectorAll(".persian-calendar__today-note")).toHaveLength(1);
		expect(containerEl.querySelectorAll(".persian-calendar__go-current")).toHaveLength(0);

		await view.onClose();
	});

	it("opens the timeline from beside Today", async () => {
		const { view, containerEl, openDailyNotesTimeline } = createHarness();
		await view.onOpen();

		const today = containerEl.querySelector(".persian-calendar__today-note");
		const timeline = containerEl.querySelector(".persian-calendar__open-timeline");
		expect(timeline?.parent).toBe(today?.parent);
		expect(timeline?.textContent).toBe("");
		expect(timeline?.attrs["aria-label"]).toBe("Open Timeline");
		timeline?.click();
		expect(openDailyNotesTimeline).toHaveBeenCalledOnce();

		await view.onClose();
	});

	it("marks existing daily notes, today, and dual secondary corner layout cleanly", async () => {
		const { view, containerEl, addVaultFile } = createHarness({
			showGeorgianDates: true,
			showHijriDates: true,
		});
		const today = dateToJalali(todayTehran());
		const noteFile = addVaultFile("Journal/1405/Daily/2026-11-24.md");

		await view.onOpen();
		view["calendarState"].setJState(1405, 9);
		view.render();

		// 1405-09-03 (2026-11-24) exists in vault -> has-note, other 29 days of Azar -> no-note
		expect(noteFile.path).toBe("Journal/1405/Daily/2026-11-24.md");
		const hasNoteDays = containerEl.querySelectorAll(".persian-calendar__day--has-note");
		expect(hasNoteDays).toHaveLength(1);
		expect(hasNoteDays[0].attrs["data-day"]).toBe("3");
		expect(
			containerEl.querySelectorAll(".persian-calendar__no-note").length,
		).toBeGreaterThanOrEqual(29);
		expect(containerEl.querySelectorAll(".persian-calendar__day--with-corners")).toHaveLength(30);

		// Navigating to current month marks today with --current and aria-current="date"
		view["calendarState"].setJState(today.jy, today.jm);
		view.render();
		const currentDays = containerEl.querySelectorAll(".persian-calendar__day--current");
		expect(currentDays).toHaveLength(1);
		expect(currentDays[0].attrs["data-day"]).toBe(String(today.jd));
		expect(currentDays[0].attrs["aria-current"]).toBe("date");

		await view.onClose();
	});

	it("separates grid header and body with matching week-number and day-row counts", async () => {
		const { view, containerEl } = createHarness();
		await view.onOpen();
		view["calendarState"].setJState(1405, 9);
		view.render();

		const gridHeader = containerEl.querySelector(".persian-calendar__grid-header");
		const gridBody = containerEl.querySelector(".persian-calendar__grid-body");
		expect(gridHeader).not.toBeNull();
		expect(gridBody).not.toBeNull();
		expect(gridHeader?.querySelector(".persian-calendar__refresh")).not.toBeNull();
		expect(gridHeader?.querySelector(".persian-calendar__weekday--container")).not.toBeNull();
		expect(gridBody?.querySelector(".persian-calendar__refresh")).toBeNull();

		const weekNumbers = gridBody?.querySelectorAll(".persian-calendar__week-number") ?? [];
		const days = gridBody?.querySelectorAll(".persian-calendar__day") ?? [];
		expect(weekNumbers.length).toBeGreaterThanOrEqual(5);
		expect(days).toHaveLength(weekNumbers.length * 7);

		await view.onClose();
	});

	it("preserves active daily note via workspace.getActiveFile when focus moves to another sidebar pane", async () => {
		const { view, containerEl, openMarkdownFile } = createHarness();
		const dailyFile = makeFile("Journal/1405/Daily/2026-11-24.md");

		await view.onOpen();
		openMarkdownFile(dailyFile);

		expect(containerEl.querySelectorAll(".persian-calendar__day--active")).toHaveLength(1);
		const activeDay = containerEl.querySelector(".persian-calendar__day--active");
		expect(activeDay?.attrs.role).toBe("button");
		expect(activeDay?.attrs.tabindex).toBe("0");
		expect(activeDay?.attrs["aria-pressed"]).toBe("true");

		// Simulate focusing a sidebar pane (MarkdownView is no longer active, getActiveFile keeps the open editor file)
		const workspace = view["app"].workspace as unknown as {
			getActiveViewOfType: () => null;
			getActiveFile?: () => TFile | null;
		};
		workspace.getActiveViewOfType = () => null;
		workspace.getActiveFile = () => dailyFile;
		view["handleWorkspaceActivityChange"]();

		expect(containerEl.querySelectorAll(".persian-calendar__day--active")).toHaveLength(1);

		// Closing all tabs clears getActiveFile and removes the active highlight
		workspace.getActiveFile = () => null;
		view["handleWorkspaceActivityChange"]();
		expect(containerEl.querySelectorAll(".persian-calendar__day--active")).toHaveLength(0);

		await view.onClose();
	});

	it("ignores synthesized mouseenter after touch and dismisses tooltip on touchend/click", async () => {
		const { view, containerEl } = createHarness({ showIROfficialEvents: true });
		const openDailySpy = vi
			.spyOn(view["notesService"], "openOrCreateDailyNote")
			.mockResolvedValue();
		await view.onOpen();
		// Farvardin 1 (Nowruz) always has an official event
		view["calendarState"].setJState(1405, 1);
		view.render();

		const bodyRenderer = view["calendarRenderer"]["bodyRenderer"];
		const tooltip = bodyRenderer["tooltip"];
		const showSpy = vi.spyOn(tooltip, "showTooltip").mockImplementation(() => {});
		const hideSpy = vi.spyOn(tooltip, "hideTooltip").mockImplementation(() => {});

		const firstDay = containerEl
			.querySelectorAll(".persian-calendar__day")
			.find(
				(d) => !d.classes.has("persian-calendar__no-current-month") && d.attrs["data-day"] === "1",
			);
		expect(firstDay).toBeDefined();

		const touchStartCb = firstDay!.listeners.touchstart?.[0] as ((e: unknown) => void) | undefined;
		const touchEndCb = firstDay!.listeners.touchend?.[0] as (() => void) | undefined;
		const mouseEnterCb = firstDay!.listeners.mouseenter?.[0] as ((e: unknown) => void) | undefined;
		const clickCb = firstDay!.listeners.click?.[0] as (() => void) | undefined;

		touchStartCb?.({ type: "touchstart", touches: [{ pageX: 10, pageY: 20 }] });
		expect(showSpy).toHaveBeenCalledTimes(1);

		touchEndCb?.();
		expect(hideSpy).toHaveBeenCalled();

		// Synthesized mouseenter right after touch must be ignored
		mouseEnterCb?.({
			type: "mouseenter",
			pageX: 10,
			pageY: 20,
			sourceCapabilities: { firesTouchEvents: true },
		});
		expect(showSpy).toHaveBeenCalledTimes(1);

		// Tapping/clicking also ensures tooltip is dismissed
		const hideCallsBeforeClick = hideSpy.mock.calls.length;
		clickCb?.();
		expect(hideSpy.mock.calls.length).toBeGreaterThan(hideCallsBeforeClick);
		expect(openDailySpy).toHaveBeenCalledOnce();

		await view.onClose();
	});

	it("retains holiday class alongside active and has-note classes on active holiday cells", async () => {
		const { view, containerEl, openMarkdownFile, addVaultFile } = createHarness({
			showHolidays: true,
		});
		// 1405-01-01 (2026-03-21) is Nowruz (official Iranian holiday)
		const holidayFile = addVaultFile("Journal/1405/Daily/2026-03-21.md");

		await view.onOpen();
		openMarkdownFile(holidayFile);

		const activeDay = containerEl.querySelector(".persian-calendar__day--active");
		expect(activeDay).not.toBeNull();
		expect(activeDay?.attrs["data-day"]).toBe("1");
		expect(activeDay?.attrs["aria-pressed"]).toBe("true");
		expect(activeDay?.classes.has("persian-calendar__day--has-note")).toBe(true);
		expect(activeDay?.classes.has("persian-calendar__day--holiday")).toBe(true);

		await view.onClose();
	});

	it("spawns and cleans up click-origin radial ripples on day cells", async () => {
		const { view, containerEl } = createHarness();
		await view.onOpen();
		view["calendarState"].setJState(1405, 9);
		view.render();

		const dayCell = containerEl
			.querySelectorAll(".persian-calendar__day")
			.find(
				(d) => !d.classes.has("persian-calendar__no-current-month") && d.attrs["data-day"] === "5",
			);
		expect(dayCell).toBeDefined();
		dayCell!.getBoundingClientRect = () => ({ left: 100, top: 200, width: 40, height: 40 });

		const pointerDownCb = dayCell!.listeners.pointerdown?.[0] as ((e: unknown) => void) | undefined;
		expect(pointerDownCb).toBeDefined();

		// Secondary mouse button must not spawn a ripple
		pointerDownCb?.({ pointerType: "mouse", button: 2, clientX: 110, clientY: 215 });
		expect(dayCell!.querySelectorAll(".persian-calendar__ripple")).toHaveLength(0);

		// Primary click sets origin coords and spawns a single ripple
		pointerDownCb?.({ pointerType: "mouse", button: 0, clientX: 110, clientY: 215 });
		expect(dayCell!.cssProps["--ripple-x"]).toBe("10px");
		expect(dayCell!.cssProps["--ripple-y"]).toBe("15px");
		expect(dayCell!.cssProps["--ripple-size"]).toBe("79px");

		let ripples = dayCell!.querySelectorAll(".persian-calendar__ripple");
		expect(ripples).toHaveLength(1);
		expect(ripples[0].attrs["aria-hidden"]).toBe("true");

		// Rapid second click replaces the prior ripple rather than stacking duplicates
		pointerDownCb?.({ pointerType: "touch", button: 0, clientX: 120, clientY: 220 });
		ripples = dayCell!.querySelectorAll(".persian-calendar__ripple");
		expect(ripples).toHaveLength(1);
		expect(dayCell!.cssProps["--ripple-x"]).toBe("20px");
		expect(dayCell!.cssProps["--ripple-y"]).toBe("20px");

		// Animation completion removes the ripple node cleanly
		const animEndCb = ripples[0].listeners.animationend?.[0];
		animEndCb?.();
		expect(dayCell!.querySelectorAll(".persian-calendar__ripple")).toHaveLength(0);

		// Respects prefers-reduced-motion
		const originalMatchMedia = Object.getOwnPropertyDescriptor(window, "matchMedia");
		Object.defineProperty(window, "matchMedia", {
			configurable: true,
			value: vi.fn().mockReturnValue({ matches: true }),
		});
		try {
			pointerDownCb?.({ pointerType: "mouse", button: 0, clientX: 110, clientY: 215 });
			expect(dayCell!.querySelectorAll(".persian-calendar__ripple")).toHaveLength(0);
		} finally {
			if (originalMatchMedia) {
				Object.defineProperty(window, "matchMedia", originalMatchMedia);
			} else {
				delete (window as unknown as { matchMedia?: unknown }).matchMedia;
			}
		}

		await view.onClose();
	});

	it("spawns ripples on weekly and seasonal controls and preserves in-flight ripples across re-renders", async () => {
		const { view, containerEl } = createHarness({ seasonalNotesEnabled: true });
		await view.onOpen();
		view["calendarState"].setJState(1405, 9);
		view.render();

		// Seasonal control ripple + re-render handoff
		const seasonEl = containerEl.querySelectorAll(".persian-calendar__season")[2];
		expect(seasonEl).toBeDefined();
		seasonEl.getBoundingClientRect = () => ({ left: 50, top: 10, width: 120, height: 34 });

		const seasonDownCb = seasonEl.listeners.pointerdown?.[0] as ((e: unknown) => void) | undefined;
		expect(seasonDownCb).toBeDefined();
		seasonDownCb?.({ pointerType: "mouse", button: 0, clientX: 110, clientY: 27 });

		expect(seasonEl.cssProps["--ripple-x"]).toBe("60px");
		expect(seasonEl.cssProps["--ripple-y"]).toBe("17px");
		expect(seasonEl.cssProps["--ripple-size"]).toBe("125px");
		expect(seasonEl.querySelectorAll(".persian-calendar__ripple")).toHaveLength(1);

		// Triggering a calendar re-render mid-ripple preserves the active ripple on the replacement node
		view.render();
		const rerenderedSeasonEl = containerEl.querySelectorAll(".persian-calendar__season")[2];
		expect(rerenderedSeasonEl).not.toBe(seasonEl);
		expect(rerenderedSeasonEl.cssProps["--ripple-x"]).toBe("60px");
		expect(rerenderedSeasonEl.querySelectorAll(".persian-calendar__ripple")).toHaveLength(1);

		rerenderedSeasonEl
			.querySelectorAll(".persian-calendar__ripple")[0]
			.listeners.animationend?.[0]?.();
		expect(rerenderedSeasonEl.querySelectorAll(".persian-calendar__ripple")).toHaveLength(0);

		// Weekly number control ripple + re-render handoff
		const weekEl = containerEl.querySelectorAll(".persian-calendar__week-number")[1];
		expect(weekEl).toBeDefined();
		weekEl.getBoundingClientRect = () => ({ left: 10, top: 80, width: 40, height: 50 });

		const weekDownCb = weekEl.listeners.pointerdown?.[0] as ((e: unknown) => void) | undefined;
		expect(weekDownCb).toBeDefined();
		weekDownCb?.({ pointerType: "touch", button: 0, clientX: 30, clientY: 105 });

		expect(weekEl.cssProps["--ripple-x"]).toBe("20px");
		expect(weekEl.cssProps["--ripple-y"]).toBe("25px");
		expect(weekEl.cssProps["--ripple-size"]).toBe("65px");
		expect(weekEl.querySelectorAll(".persian-calendar__ripple")).toHaveLength(1);

		view.render();
		const rerenderedWeekEl = containerEl.querySelectorAll(".persian-calendar__week-number")[1];
		expect(rerenderedWeekEl).not.toBe(weekEl);
		expect(rerenderedWeekEl.querySelectorAll(".persian-calendar__ripple")).toHaveLength(1);

		await view.onClose();
	});
});

it("marks only the selected profile's notes", async () => {
	const personal = profiles(DEFAULT_SETTING)[0];
	const work = { id: "work", name: "Work", notes: { ...personal.notes } };
	for (const k of kinds) work.notes[`${k}NotesPath`] = "Work/" + personal.notes[`${k}NotesPath`];
	const { view, containerEl, addVaultFile, openMarkdownFile } = createHarness(
		profilePatch([personal, work]),
	);
	const plugin = view["notesService"].plugin;
	plugin.noteService = view["notesService"];
	plugin.activeProfileId = "default";
	addVaultFile("Work/Journal/1405/Daily/2026-11-24.md");
	openMarkdownFile(addVaultFile("Work/Journal/1405/Daily/2026-10-01.md"));
	await view.onOpen();
	view["calendarState"].setJState(1405, 9);
	view.render();
	expect(containerEl.querySelectorAll(".persian-calendar__day--has-note")).toHaveLength(0);
	const select = vi.fn((id: string) => {
		plugin.activeProfileId = id;
		view.refreshCalendar(true);
	});
	plugin.selectProfile = select;
	const selector = containerEl.querySelector(".persian-calendar__profiles")!;
	expect(selector.parent).toBe(containerEl.querySelector(".persian-calendar__header-top"));
	Object.assign(selector, { value: "work" });
	selector.listeners.change[0]();
	expect(select).toHaveBeenCalledWith("work");
	expect(view["calendarState"].getJState().jMonthState).toBe(9);
	expect(containerEl.querySelectorAll(".persian-calendar__profiles")).toHaveLength(1);
	expect(containerEl.querySelectorAll(".persian-calendar__day--has-note")).toHaveLength(1);
	await view.onClose();
});

it("applies per-profile periodic note enablement independently when switching profiles", async () => {
	const personal = {
		...profiles(DEFAULT_SETTING)[0],
		weeklyNotesEnabled: true,
		monthlyNotesEnabled: true,
		seasonalNotesEnabled: true,
		yearlyNotesEnabled: true,
	};
	const work = {
		id: "work",
		name: "Work",
		notes: { ...personal.notes },
		weeklyNotesEnabled: true,
		monthlyNotesEnabled: false,
		seasonalNotesEnabled: false,
		yearlyNotesEnabled: true,
	};
	const focus = {
		id: "focus",
		name: "Focus",
		notes: { ...personal.notes },
		weeklyNotesEnabled: false,
		monthlyNotesEnabled: false,
		seasonalNotesEnabled: false,
		yearlyNotesEnabled: false,
	};
	for (const k of kinds) {
		work.notes[`${k}NotesPath`] = "Work/" + personal.notes[`${k}NotesPath`];
		focus.notes[`${k}NotesPath`] = "Focus/" + personal.notes[`${k}NotesPath`];
	}
	const { view, containerEl } = createHarness(profilePatch([personal, work, focus]));
	const plugin = view["notesService"].plugin;
	plugin.noteService = view["notesService"];
	plugin.activeProfileId = "default";

	await view.onOpen();
	view["calendarState"].setJState(1405, 9);
	view.render();

	// Profile 1 (default): all periodic note controls shown and interactive
	expect(containerEl.querySelector(".persian-calendar__seasons-row")).not.toBeNull();
	expect(containerEl.querySelector(".persian-calendar__week-numbers")).not.toBeNull();
	expect(containerEl.querySelector(".persian-calendar__refresh")).not.toBeNull();
	expect(containerEl.querySelector(".persian-calendar__calendar--weekless")).toBeNull();
	expect(
		containerEl
			.querySelector(".persian-calendar__jmonth")
			?.classes.has("persian-calendar__jmonth--disabled"),
	).toBe(false);
	expect(
		containerEl
			.querySelector(".persian-calendar__jyear")
			?.classes.has("persian-calendar__jyear--disabled"),
	).toBe(false);
	expect(containerEl.querySelector(".persian-calendar__jmonth")?.listeners.click).toHaveLength(1);
	expect(containerEl.querySelector(".persian-calendar__jyear")?.listeners.click).toHaveLength(1);

	// Profile 2 (work): weekly and yearly enabled; monthly and seasonal disabled
	plugin.activeProfileId = "work";
	view.refreshCalendar(true);
	expect(containerEl.querySelector(".persian-calendar__seasons-row")).toBeNull();
	expect(containerEl.querySelector(".persian-calendar__week-numbers")).not.toBeNull();
	expect(containerEl.querySelector(".persian-calendar__calendar--weekless")).toBeNull();
	expect(
		containerEl
			.querySelector(".persian-calendar__jmonth")
			?.classes.has("persian-calendar__jmonth--disabled"),
	).toBe(true);
	expect(
		containerEl.querySelector(".persian-calendar__jmonth")?.listeners.click ?? [],
	).toHaveLength(0);
	expect(
		containerEl.querySelector(".persian-calendar__jmonth")?.listeners.contextmenu ?? [],
	).toHaveLength(0);
	expect(
		containerEl
			.querySelector(".persian-calendar__jyear")
			?.classes.has("persian-calendar__jyear--disabled"),
	).toBe(false);
	expect(containerEl.querySelector(".persian-calendar__jyear")?.listeners.click).toHaveLength(1);
	expect(view["calendarState"].getJState().jMonthState).toBe(9);

	// Profile 3 (focus): daily-only; weekly, monthly, seasonal, yearly disabled
	plugin.activeProfileId = "focus";
	view.refreshCalendar(true);
	expect(containerEl.querySelector(".persian-calendar__seasons-row")).toBeNull();
	expect(containerEl.querySelector(".persian-calendar__week-numbers")).toBeNull();
	expect(containerEl.querySelector(".persian-calendar__refresh")).toBeNull();
	expect(containerEl.querySelector(".persian-calendar__calendar--weekless")).not.toBeNull();
	expect(
		containerEl
			.querySelector(".persian-calendar__jmonth")
			?.classes.has("persian-calendar__jmonth--disabled"),
	).toBe(true);
	expect(
		containerEl
			.querySelector(".persian-calendar__jyear")
			?.classes.has("persian-calendar__jyear--disabled"),
	).toBe(true);
	expect(containerEl.querySelector(".persian-calendar__jyear")?.listeners.click ?? []).toHaveLength(
		0,
	);
	expect(
		containerEl.querySelector(".persian-calendar__jyear")?.listeners.contextmenu ?? [],
	).toHaveLength(0);

	// Switching back to Profile 1 restores all controls and listeners
	plugin.activeProfileId = "default";
	view.refreshCalendar(true);
	expect(containerEl.querySelector(".persian-calendar__seasons-row")).not.toBeNull();
	expect(containerEl.querySelector(".persian-calendar__week-numbers")).not.toBeNull();
	expect(containerEl.querySelector(".persian-calendar__jmonth")?.listeners.click).toHaveLength(1);
	expect(containerEl.querySelector(".persian-calendar__jyear")?.listeners.click).toHaveLength(1);

	await view.onClose();
});

it("hides week numbers and refresh icon when weekly notes are disabled", async () => {
	const { view, containerEl } = createHarness({
		weeklyNotesEnabled: false,
		seasonalNotesEnabled: true,
	});
	await view.onOpen();
	expect(containerEl.querySelector(".persian-calendar__seasons-row")).not.toBeNull();
	expect(containerEl.querySelector(".persian-calendar__week-numbers")).toBeNull();
	expect(containerEl.querySelector(".persian-calendar__refresh")).toBeNull();
	expect(containerEl.querySelector(".persian-calendar__calendar--weekless")).not.toBeNull();
	await view.onClose();
});

it("keeps the default profile first in the calendar header dropdown and sorts remaining options alphabetically by locale", async () => {
	const baseDefault = profiles(DEFAULT_SETTING)[0];
	const personal = { ...baseDefault, id: "custom-default", name: "Zebra Default" };
	const makeProfile = (id: string, name: string) => {
		const notes = { ...baseDefault.notes };
		for (const k of kinds) notes[`${k}NotesPath`] = `${id}/${baseDefault.notes[`${k}NotesPath`]}`;
		return { ...baseDefault, id, name, notes };
	};
	const zebra = makeProfile("zebra", "Zebra");
	const archive = makeProfile("archive", "Default");
	const persianWork = makeProfile("fa-work", "کار");
	const persianProj = makeProfile("fa-proj", "پروژه");

	const { view, containerEl } = createHarness({
		language: "en",
		...profilePatch([personal, zebra, archive, persianWork, persianProj]),
	});
	const plugin = view["notesService"].plugin;
	plugin.noteService = view["notesService"];
	plugin.activeProfileId = "zebra";
	await view.onOpen();

	const getOptions = () => {
		const selector = containerEl.querySelector(".persian-calendar__profiles") as MockNode & {
			value: string;
		};
		return {
			names: selector.children.map((opt) => opt.textContent),
			value: selector.value,
		};
	};

	expect(getOptions()).toEqual({
		names: ["Zebra Default", "Default", "Zebra", "پروژه", "کار"],
		value: "zebra",
	});
	expect(profiles(plugin.setting).map((p) => p.id)).toEqual([
		personal.id,
		"zebra",
		"archive",
		"fa-work",
		"fa-proj",
	]);

	plugin.setting.language = "fa";
	view.render();
	expect(getOptions()).toEqual({
		names: ["Zebra Default", "پروژه", "کار", "Default", "Zebra"],
		value: "zebra",
	});

	await view.onClose();
});
