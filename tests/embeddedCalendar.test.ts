import fs from "node:fs";
import path from "node:path";
import { setAdapter } from "persian-holidays";
import { Platform } from "obsidian";
import { DEFAULT_SETTING } from "src/constants";
import en from "src/languages/local/en.json";
import fa from "src/languages/local/fa.json";
import { setLocal } from "src/languages";
import { isNoteKindEnabled, noteStorage, profiles } from "src/services/profiles";
import type { Profile, TCustomEvent, TSetting } from "src/types";
import {
	dateToJalali,
	getWeekdayTehran,
	jalaliMonthLength,
	jalaliMonthName,
	jalaliToCalendarDate,
	jalaliToGregorian,
	todayTehran,
} from "src/utils/dateUtils";
import { setDefaultEventAdapter } from "src/utils/eventUtils/eventAdapter";
import EmbeddedCalendar from "src/templates/EmbeddedCalendar";
import {
	CalendarConfigError,
	parseEmbeddedCalendarConfig,
	resolveEmbeddedProfile,
} from "src/templates/EmbeddedCalendar/config";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

type MockNode = {
	tag: string;
	classes: Set<string>;
	attrs: Record<string, string>;
	cssProps: Record<string, string>;
	offsetWidth: number;
	offsetHeight: number;
	textContent: string;
	value?: string;
	children: MockNode[];
	parent?: MockNode;
	listeners: Record<string, Array<(event?: unknown) => void>>;
	createEl: (
		tag: string,
		opts?: { cls?: string | string[]; text?: string; attr?: Record<string, string> },
	) => MockNode;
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
	addClass: (...cls: string[]) => void;
	removeClass: (...cls: string[]) => void;
	setAttribute: (key: string, value: string) => void;
	setCssProps: (props: Record<string, string>) => void;
	addEventListener: (event: string, cb: (payload?: unknown) => void) => void;
	remove?: () => void;
	replaceChildren: (...nodes: MockNode[]) => void;
	querySelector: (selector: string) => MockNode | null;
	querySelectorAll: (selector: string) => MockNode[];
	click: () => void;
	emit: (event: string, payload?: unknown) => void;
	classList: { add: (...cls: string[]) => void; remove: (...cls: string[]) => void };
};

function createMockNode(tag = "div"): MockNode {
	const node: MockNode = {
		tag,
		classes: new Set<string>(),
		attrs: {},
		cssProps: {},
		offsetWidth: 160,
		offsetHeight: 50,
		textContent: "",
		children: [],
		listeners: {},
		createDiv(opts) {
			return node.createEl("div", opts);
		},
		createSpan(opts) {
			return node.createEl("span", opts);
		},
		createEl(childTag, opts) {
			const child = createMockNode(childTag);
			if (opts?.cls) {
				child.addClass(...(Array.isArray(opts.cls) ? opts.cls : [opts.cls]));
			}
			if (opts?.text !== undefined) child.textContent = opts.text;
			if (opts?.attr) Object.assign(child.attrs, opts.attr);
			child.parent = node;
			node.children.push(child);
			return child;
		},
		addClass(...cls) {
			for (const item of cls) {
				for (const part of item.split(/\s+/).filter(Boolean)) node.classes.add(part);
			}
		},
		removeClass(...cls) {
			for (const item of cls) {
				for (const part of item.split(/\s+/).filter(Boolean)) node.classes.delete(part);
			}
		},
		setAttribute(key, value) {
			node.attrs[key] = value;
		},
		setCssProps(props) {
			Object.assign(node.cssProps, props);
		},
		addEventListener(event, cb) {
			(node.listeners[event] ??= []).push(cb);
		},
		remove() {
			if (!node.parent) return;
			node.parent.children = node.parent.children.filter((child) => child !== node);
			node.parent = undefined;
		},
		replaceChildren(...nodes) {
			node.children = [];
			for (const child of nodes) node.children.push(child);
		},
		querySelector(selector) {
			return node.querySelectorAll(selector)[0] ?? null;
		},
		querySelectorAll(selector) {
			const selectors = selector
				.split(",")
				.map((part) => part.trim().replace(/^\./, ""))
				.filter(Boolean);
			const matches: MockNode[] = [];
			const visit = (current: MockNode) => {
				for (const child of current.children) {
					if (selectors.some((cls) => child.classes.has(cls))) matches.push(child);
					visit(child);
				}
			};
			visit(node);
			return matches;
		},
		click() {
			node.emit("click", { stopPropagation: vi.fn() });
		},
		emit(event, payload) {
			for (const cb of node.listeners[event] ?? []) cb(payload);
		},
		classList: {
			add(...cls) {
				node.addClass(...cls);
			},
			remove(...cls) {
				node.removeClass(...cls);
			},
		},
	};
	return node;
}

function findAll(root: MockNode, predicate: (node: MockNode) => boolean): MockNode[] {
	const found: MockNode[] = [];
	const visit = (node: MockNode) => {
		if (predicate(node)) found.push(node);
		for (const child of node.children) visit(child);
	};
	visit(root);
	return found;
}

const eventsOff = {
	showIROfficialEvents: false,
	showIRHistoricalEvents: false,
	showIRAncientEvents: false,
	showGlobalEvents: false,
	showShiaEvents: false,
	showSunniEvents: false,
	showCustomEvents: false,
};

function makeSetting(overrides: Partial<TSetting> = {}): TSetting {
	return {
		...DEFAULT_SETTING,
		language: "en",
		weekendDays: { ...DEFAULT_SETTING.weekendDays },
		...overrides,
	};
}

function makeNoteService(profile?: Profile, days: number[] = []) {
	const service = {
		profile,
		all: [] as unknown[],
		current: undefined as unknown,
		plugin: undefined as unknown,
		isKindEnabled: vi.fn((kind: Parameters<typeof isNoteKindEnabled>[1]) => {
			const source = profile ?? (service.plugin as { setting?: TSetting } | undefined)?.setting;
			return isNoteKindEnabled(source, kind);
		}),
		getDaysWithNotes: vi.fn(() => days),
		getSeasonsWithNotes: vi.fn(() => [] as number[]),
		getWeeklyNoteFile: vi.fn(() => null),
		getDailyNoteFile: vi.fn(() => null),
		getMonthlyNoteFile: vi.fn(() => null),
		getSeasonalNoteFile: vi.fn(() => null),
		getYearlyNoteFile: vi.fn(() => null),
		openOrCreateDailyNote: vi.fn(async () => {}),
		openOrCreateWeeklyNote: vi.fn(async () => {}),
		openOrCreateMonthlyNote: vi.fn(async () => {}),
		openOrCreateSeasonalNote: vi.fn(async () => {}),
		openOrCreateYearlyNote: vi.fn(async () => {}),
		deleteDailyNote: vi.fn(async () => {}),
		deleteWeeklyNote: vi.fn(async () => {}),
		deleteMonthlyNote: vi.fn(async () => {}),
		deleteSeasonalNote: vi.fn(async () => {}),
		deleteYearlyNote: vi.fn(async () => {}),
	};
	service.current = service;
	return service;
}

function createPlugin(setting: TSetting, root: ReturnType<typeof makeNoteService>) {
	const dayCallbacks = new Set<() => void>();
	const registered = new Set<EmbeddedCalendar>();
	const unsubscribe = vi.fn();
	const unregister = vi.fn();
	const plugin = {
		setting,
		noteService: root,
		vaultEventService: { getEvents: vi.fn((_showCustomEvents?: boolean): TCustomEvent[] => []) },
		liveExpression: {
			subscribe: vi.fn((_cadence: string, cb: () => void) => {
				dayCallbacks.add(cb);
				return () => {
					dayCallbacks.delete(cb);
					unsubscribe();
				};
			}),
		},
		registerEmbeddedCalendar: vi.fn((calendar: EmbeddedCalendar) => {
			registered.add(calendar);
			return () => {
				registered.delete(calendar);
				unregister();
			};
		}),
	};
	root.plugin = plugin;
	if (root.all.length === 0) root.all = [root];
	return { plugin, dayCallbacks, registered, unsubscribe, unregister };
}

function mount(plugin: unknown, source: string, container = createMockNode("div")) {
	const calendar = new EmbeddedCalendar(
		container as unknown as HTMLElement,
		plugin as never,
		source,
	);
	calendar.onload();
	return { calendar, container };
}

function currentMonthDay(container: MockNode, day: number): MockNode | undefined {
	return findAll(
		container,
		(node) =>
			node.classes.has("persian-calendar__day") &&
			!node.classes.has("persian-calendar__no-current-month") &&
			node.attrs["data-day"] === String(day),
	)[0];
}

function dayWithWeekday(container: MockNode, jy: number, jm: number, weekday: number) {
	for (let day = 1; day <= jalaliMonthLength(jy, jm); day++) {
		if (getWeekdayTehran(jalaliToCalendarDate(jy, jm, day)) === weekday) {
			return currentMonthDay(container, day);
		}
	}
	return undefined;
}

beforeAll(() => {
	setAdapter(setDefaultEventAdapter());
});

afterEach(() => {
	setLocal("en");
	vi.restoreAllMocks();
});

describe("embedded calendar config", () => {
	it("keeps empty or comment-only blocks on global defaults", () => {
		for (const source of ["", "  \n\t\n", "# only a comment\n  # another"]) {
			const config = parseEmbeddedCalendarConfig(source);
			expect(config).toEqual({ overrides: {}, options: { embedded: true } });
		}
	});

	it("parses every supported property and maps display settings", () => {
		const config = parseEmbeddedCalendarConfig(`
showHolidays: false
showSeasonalNotes: false
showWeeklyNotes: false
showJalaliDates: false
showHijriDates: false
showGregorianDates: true
showIROfficialEvents: false
showIRHistoricalEvents: false
showIRAncientEvents: false
showGlobalEvents: false
showShiaEvents: true
showSunniEvents: true
showCustomEvents: false
showTooltips: false
showEvents: false
showWeekNumbers: false
showNavigation: false
interactive: false
primaryCalendar: hijri
weekendDays: [thursday, friday]
profile: "id:work"
date: "1405-09-15"
`);
		expect(config.options).toEqual({
			embedded: true,
			showTooltips: false,
			showEvents: false,
			showWeekNumbers: false,
			showNavigation: false,
			interactive: false,
		});
		expect(config.overrides).toEqual({
			showHolidays: false,
			showSeasonalNotes: false,
			showWeeklyNotes: false,
			showJalaliDates: false,
			showHijriDates: false,
			showGeorgianDates: true,
			showIROfficialEvents: false,
			showIRHistoricalEvents: false,
			showIRAncientEvents: false,
			showGlobalEvents: false,
			showShiaEvents: true,
			showSunniEvents: true,
			showCustomEvents: false,
			primaryCalendar: "hijri",
			weekendDays: {
				saturday: false,
				sunday: false,
				monday: false,
				tuesday: false,
				wednesday: false,
				thursday: true,
				friday: true,
			},
		});
		expect(config.profile).toBe("id:work");
		expect(config.initial).toEqual({ jYear: 1405, jMonth: 9 });
	});

	it("parses block-style weekend lists and named profiles", () => {
		const config = parseEmbeddedCalendarConfig(`
weekendDays:
  - friday
  - thursday
profile: Work
date: "1405-01-01"
`);
		expect(config.overrides.weekendDays?.friday).toBe(true);
		expect(config.overrides.weekendDays?.thursday).toBe(true);
		expect(config.overrides.weekendDays?.saturday).toBe(false);
		expect(config.profile).toBe("Work");
		expect(config.initial).toEqual({ jYear: 1405, jMonth: 1 });
	});

	it.each([
		["showHolidays: true\n  stray", "yaml"],
		["- just a list", "mapping"],
		["just text", "mapping"],
		["unknownKey: true", "unknown"],
		["showHolidays: yes", "boolean"],
		["showTooltips: 1", "boolean"],
		["interactive: yes", "boolean"],
		["primaryCalendar: solar", "primaryCalendar"],
		["weekendDays: friday", "weekendDays"],
		["weekendDays: [friday, funday]", "weekendDays"],
		["profile: ''", "profile"],
		["profile: 'id:'", "profile"],
		["profile: 123", "profile"],
		["date: '1405-13-01'", "date"],
		["date: '1404-12-30'", "date"],
		["date: '1405-01-01T00:00:00'", "date"],
		["date: '1405/01/01'", "date"],
	])("rejects invalid configuration %#", (source, key) => {
		expect(() => parseEmbeddedCalendarConfig(source)).toThrow(CalendarConfigError);
		try {
			parseEmbeddedCalendarConfig(source);
		} catch (error) {
			expect(error).toBeInstanceOf(CalendarConfigError);
			expect((error as CalendarConfigError).key).toBe(key);
		}
	});

	it("localizes validation messages in English and Persian", () => {
		setLocal("en");
		const enError = new CalendarConfigError("unknown", "foo");
		expect(enError.localizedMessage()).toBe("Unknown property foo.");
		setLocal("fa");
		expect(enError.localizedMessage()).toBe("ویژگی foo ناشناخته است.");
		expect(Object.keys(fa.embeddedCalendar).sort()).toEqual(
			Object.keys(en.embeddedCalendar).sort(),
		);
	});
});

describe("embedded profile resolution", () => {
	it("returns the root service for default settings and the built-in default profile", () => {
		const setting = makeSetting();
		const root = makeNoteService();
		createPlugin(setting, root);
		expect(resolveEmbeddedProfile(root as never)).toBe(root);
		expect(resolveEmbeddedProfile(root as never, "Default")).toBe(root);
		expect(resolveEmbeddedProfile(root as never, "id:default")).toBe(root);
		expect(resolveEmbeddedProfile(root as never, "Work")).toBeUndefined();
	});

	it("resolves profiles by current name or stable id and keeps root current for empty blocks", () => {
		const setting = makeSetting();
		const notes = noteStorage(setting);
		setting.profiles = {
			version: 1,
			defaultProfile: { id: "default", name: "Default" },
			additional: [{ id: "work", name: "Work", notes: { ...notes, dailyNotesPath: "Work/Daily" } }],
		};
		const [defaultProfile, workProfile] = profiles(setting);
		const root = makeNoteService();
		const defaultService = makeNoteService(defaultProfile);
		const workService = makeNoteService(workProfile);
		root.all = [defaultService, workService];
		root.current = defaultService;
		defaultService.all = root.all;
		workService.all = root.all;
		createPlugin(setting, root);

		expect(resolveEmbeddedProfile(root as never)).toBe(defaultService);
		expect(resolveEmbeddedProfile(root as never, "Default")).toBe(defaultService);
		expect(resolveEmbeddedProfile(root as never, "Work")).toBe(workService);
		expect(resolveEmbeddedProfile(root as never, "id:work")).toBe(workService);
		expect(resolveEmbeddedProfile(root as never, "id:default")).toBe(defaultService);

		setting.profiles.additional[0].name = "Office";
		workService.profile = profiles(setting).find((profile) => profile.id === "work");
		expect(resolveEmbeddedProfile(root as never, "Work")).toBeUndefined();
		expect(resolveEmbeddedProfile(root as never, "Office")).toBe(workService);
		expect(resolveEmbeddedProfile(root as never, "id:work")).toBe(workService);
	});
});

describe("EmbeddedCalendar rendering", () => {
	it("inherits global settings and isolates per-instance overrides without mutating global settings", () => {
		const setting = makeSetting({ ...eventsOff, showHolidays: true });
		const root = makeNoteService();
		const { plugin } = createPlugin(setting, root);
		const overridden = mount(
			plugin,
			`
showSeasonalNotes: false
showWeekNumbers: false
showNavigation: false
showHolidays: true
primaryCalendar: gregorian
showJalaliDates: false
showGregorianDates: false
showHijriDates: false
weekendDays:
  - thursday
  - friday
date: "1405-05-01"
`,
		);
		const inherited = mount(plugin, "");

		expect(
			findAll(overridden.container, (node) =>
				node.classes.has("persian-calendar__calendar--embedded"),
			),
		).toHaveLength(1);
		expect(
			findAll(overridden.container, (node) =>
				node.classes.has("persian-calendar__calendar--weekless"),
			),
		).toHaveLength(1);
		expect(overridden.container.querySelector(".persian-calendar__seasons-row")).toBeNull();
		expect(overridden.container.querySelector(".persian-calendar__week-numbers")).toBeNull();
		expect(overridden.container.querySelector(".persian-calendar__arrow")).toBeNull();
		expect(overridden.container.querySelector(".persian-calendar__today-note")).toBeNull();
		expect(overridden.container.querySelector(".persian-calendar__go-current")).toBeNull();
		expect(inherited.container.querySelector(".persian-calendar__seasons-row")).not.toBeNull();
		expect(inherited.container.querySelector(".persian-calendar__week-numbers")).not.toBeNull();
		expect(inherited.container.querySelectorAll(".persian-calendar__arrow").length).toBeGreaterThan(
			0,
		);
		expect(
			findAll(inherited.container, (node) =>
				node.classes.has("persian-calendar__calendar--weekless"),
			),
		).toHaveLength(0);

		expect(overridden.container.querySelector(".persian-calendar__jmonth")?.textContent).toBe(
			jalaliMonthName(5, "en"),
		);
		expect(overridden.container.querySelector(".persian-calendar__jyear")?.textContent).toBe(
			"1405",
		);
		const today = dateToJalali(todayTehran());
		expect(inherited.container.querySelector(".persian-calendar__jmonth")?.textContent).toBe(
			jalaliMonthName(today.jm, "en"),
		);
		expect(inherited.container.querySelector(".persian-calendar__jyear")?.textContent).toBe(
			String(today.jy),
		);

		const firstDay = currentMonthDay(overridden.container, 1);
		expect(firstDay).toBeDefined();
		expect(
			findAll(firstDay!, (node) => node.classes.has("persian-calendar__jalali-day"))[0]
				?.textContent,
		).toBe(String(jalaliToGregorian(1405, 5, 1).gd));
		expect(
			findAll(overridden.container, (node) =>
				node.classes.has("persian-calendar__gregorian-day--center"),
			),
		).toHaveLength(0);
		expect(
			findAll(inherited.container, (node) =>
				node.classes.has("persian-calendar__gregorian-day--corner"),
			).length,
		).toBeGreaterThan(0);

		const thursdayA = dayWithWeekday(overridden.container, 1405, 5, 4);
		const thursdayB = dayWithWeekday(inherited.container, 1405, 5, 4);
		expect(thursdayA?.classes.has("persian-calendar__day--holiday")).toBe(true);
		expect(thursdayB?.classes.has("persian-calendar__day--holiday")).toBe(false);

		expect(setting.weekendDays).toEqual({
			saturday: false,
			sunday: false,
			monday: false,
			tuesday: false,
			wednesday: false,
			thursday: false,
			friday: true,
		});
		const first = overridden.calendar as unknown as {
			setting?: TSetting;
		};
		expect(first.setting?.weekendDays).toEqual({
			saturday: false,
			sunday: false,
			monday: false,
			tuesday: false,
			wednesday: false,
			thursday: true,
			friday: true,
		});
	});

	it("keeps navigation state independent between instances", () => {
		const setting = makeSetting(eventsOff);
		const root = makeNoteService();
		const { plugin } = createPlugin(setting, root);
		const first = mount(plugin, 'date: "1405-05-01"');
		const second = mount(plugin, 'date: "1405-05-01"');

		const firstNext = first.container.querySelector(".persian-calendar__nav-next");
		expect(firstNext).not.toBeNull();
		const arrow = firstNext!.children[0];
		expect(arrow.attrs["aria-label"]).toBeTruthy();
		const season = first.container.querySelector(".persian-calendar__season")!;
		expect(season.attrs.role).toBe("button");
		season.emit("keydown", { key: " ", preventDefault: vi.fn() });
		expect(root.openOrCreateSeasonalNote).toHaveBeenCalledExactlyOnceWith(1405, 1);
		arrow.emit("keydown", { key: "Enter", preventDefault: vi.fn() });

		expect(first.container.querySelector(".persian-calendar__jmonth")?.textContent).toBe(
			jalaliMonthName(6, "en"),
		);
		expect(second.container.querySelector(".persian-calendar__jmonth")?.textContent).toBe(
			jalaliMonthName(5, "en"),
		);
	});

	it("honors tooltip, event visibility, and holiday toggles", () => {
		const setting = makeSetting({
			...eventsOff,
			showCustomEvents: true,
			showHolidays: true,
			weekendDays: {
				saturday: false,
				sunday: false,
				monday: false,
				tuesday: false,
				wednesday: false,
				thursday: false,
				friday: false,
			},
		});
		const root = makeNoteService();
		const { plugin } = createPlugin(setting, root);
		plugin.vaultEventService.getEvents.mockReturnValue([
			{
				id: "holiday",
				title: "Holiday",
				calendar: "jalali",
				month: 5,
				day: 2,
				isHoliday: true,
				enabled: true,
			},
		]);
		const defaultCalendar = mount(plugin, 'date: "1405-05-01"');
		const defaultDay = currentMonthDay(defaultCalendar.container, 1);
		expect(defaultDay?.listeners.mouseenter?.length).toBeGreaterThan(0);
		expect(
			currentMonthDay(defaultCalendar.container, 2)?.classes.has("persian-calendar__day--holiday"),
		).toBe(true);

		const noTooltips = mount(plugin, 'date: "1405-05-01"\nshowTooltips: false');
		expect(currentMonthDay(noTooltips.container, 1)?.listeners.mouseenter).toBeUndefined();

		const noEvents = mount(plugin, 'date: "1405-05-01"\nshowEvents: false');
		expect(currentMonthDay(noEvents.container, 1)?.listeners.mouseenter).toBeUndefined();

		const noHolidays = mount(plugin, 'date: "1405-05-01"\nshowHolidays: false');
		expect(
			currentMonthDay(noHolidays.container, 2)?.classes.has("persian-calendar__day--holiday"),
		).toBe(false);
	});

	it("applies per-instance event category overrides", () => {
		const setting = makeSetting({
			...eventsOff,
			weekendDays: {
				saturday: false,
				sunday: false,
				monday: false,
				tuesday: false,
				wednesday: false,
				thursday: false,
				friday: false,
			},
		});
		const root = makeNoteService();
		const { plugin } = createPlugin(setting, root);
		const inherited = mount(plugin, 'date: "1404-01-01"');
		expect(
			currentMonthDay(inherited.container, 1)?.classes.has("persian-calendar__day--holiday"),
		).toBe(false);

		setting.showIROfficialEvents = true;
		const enabled = mount(plugin, 'date: "1404-01-01"');
		expect(
			currentMonthDay(enabled.container, 1)?.classes.has("persian-calendar__day--holiday"),
		).toBe(true);

		const disabled = mount(plugin, 'date: "1404-01-01"\nshowIROfficialEvents: false');
		expect(
			currentMonthDay(disabled.container, 1)?.classes.has("persian-calendar__day--holiday"),
		).toBe(false);
	});

	it("uses the requested or inherited profile for indicators and note actions", () => {
		const setting = makeSetting(eventsOff);
		const notes = noteStorage(setting);
		setting.profiles = {
			version: 1,
			defaultProfile: { id: "default", name: "Default" },
			additional: [{ id: "work", name: "Work", notes: { ...notes, dailyNotesPath: "Work/Daily" } }],
		};
		const [defaultProfile, workProfile] = profiles(setting);
		const root = makeNoteService();
		const defaultService = makeNoteService(defaultProfile, []);
		const workService = makeNoteService(workProfile, [1]);
		root.all = [defaultService, workService];
		root.current = defaultService;
		defaultService.all = root.all;
		workService.all = root.all;
		const { plugin } = createPlugin(setting, root);

		const explicit = mount(plugin, 'profile: Work\ndate: "1405-05-01"');
		expect(workService.getDaysWithNotes).toHaveBeenCalledWith(1405, 5);
		expect(defaultService.getDaysWithNotes).not.toHaveBeenCalled();
		expect(explicit.container.querySelector(".persian-calendar__profiles")).toBeNull();
		expect(
			currentMonthDay(explicit.container, 1)?.classes.has("persian-calendar__day--has-note"),
		).toBe(true);

		const inherited = mount(plugin, 'date: "1405-05-01"');
		expect(defaultService.getDaysWithNotes).toHaveBeenCalledWith(1405, 5);
		expect(currentMonthDay(inherited.container, 1)?.classes.has("persian-calendar__no-note")).toBe(
			true,
		);

		currentMonthDay(explicit.container, 1)?.click();
		expect(workService.openOrCreateDailyNote).toHaveBeenCalledWith(1405, 5, 1);
		expect(defaultService.openOrCreateDailyNote).not.toHaveBeenCalled();

		const before = workService.getDaysWithNotes.mock.calls.length;
		const byId = mount(plugin, 'profile: "id:work"\ndate: "1405-05-01"');
		expect(workService.getDaysWithNotes.mock.calls.length).toBeGreaterThan(before);
		expect(currentMonthDay(byId.container, 1)?.classes.has("persian-calendar__day--has-note")).toBe(
			true,
		);
	});

	it("renders localized inline errors and recovers when a referenced profile is added", async () => {
		const setting = makeSetting(eventsOff);
		const root = makeNoteService();
		const { plugin } = createPlugin(setting, root);

		const invalid = mount(plugin, "showHolidays: true\n  stray");
		const invalidError = invalid.container.querySelector(".persian-calendar__render-error");
		expect(invalidError?.textContent).toContain("Invalid calendar configuration.");
		expect(invalidError?.textContent).toContain("Invalid YAML.");
		setLocal("fa");
		invalid.calendar.requestRefresh();
		await Promise.resolve();
		const localizedError = invalid.container.querySelector(".persian-calendar__render-error");
		expect(localizedError?.textContent).toContain("تنظیمات تقویم نامعتبر است.");
		expect(localizedError?.textContent).toContain("ساختار YAML نامعتبر است.");
		setLocal("en");

		const missing = mount(plugin, 'profile: "id:work"');
		expect(
			missing.container.querySelector(".persian-calendar__render-error")?.textContent,
		).toContain("Profile «id:work» was not found.");
		expect(missing.container.querySelector(".persian-calendar__calendar")).toBeNull();

		const notes = noteStorage(setting);
		setting.profiles = {
			version: 1,
			defaultProfile: { id: "default", name: "Default" },
			additional: [{ id: "work", name: "Work", notes: { ...notes, dailyNotesPath: "Work/Daily" } }],
		};
		const workService = makeNoteService(profiles(setting)[1], [1]);
		workService.all = [workService];
		root.all = [workService];
		root.current = workService;
		missing.calendar.requestRefresh();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(missing.container.querySelector(".persian-calendar__render-error")).toBeNull();
		expect(missing.container.querySelector(".persian-calendar__calendar")).not.toBeNull();
		expect(workService.getDaysWithNotes).toHaveBeenCalled();
	});

	it.each(["en", "fa"] as const)(
		"renders an accessible %s compact dashboard and handles mobile touch",
		(language) => {
			const platform = { ...Platform };
			Object.assign(Platform, { isMobile: true, isMobileApp: true });
			setLocal(language);
			const setting = makeSetting({ ...eventsOff, language, showCustomEvents: true });
			const root = makeNoteService(undefined, [1]);
			const { plugin } = createPlugin(setting, root);
			plugin.vaultEventService.getEvents.mockReturnValue([
				{
					id: "event",
					title: "Event",
					calendar: "jalali",
					month: 5,
					day: 1,
					isHoliday: false,
					enabled: true,
				},
			]);
			const { calendar, container } = mount(plugin, 'date: "1405-05-01"\nshowWeekNumbers: false');
			try {
				const grid = container.querySelector(".persian-calendar__calendar--embedded");
				expect(grid?.classes.has("persian-calendar__calendar--weekless")).toBe(true);
				expect(grid?.attrs.dir).toBe(language === "fa" ? "rtl" : "ltr");
				expect(container.querySelector(".persian-calendar__week-numbers")).toBeNull();
				const day = currentMonthDay(container, 1)!;
				expect(day.attrs.role).toBe("button");
				expect(day.attrs.tabindex).toBe("0");
				expect(day.classes.has("persian-calendar__day--has-note")).toBe(true);

				// Supply viewport and tooltip measurements for the positioning logic;
				// the mock does not apply actual browser CSS or container queries.
				const body = createMockNode("body");
				const doc = {
					body,
					visibilityState: "visible",
					addEventListener: vi.fn(),
					removeEventListener: vi.fn(),
				};
				const win = {
					innerWidth: 280,
					innerHeight: 400,
					scrollY: 0,
					addEventListener: vi.fn(),
					removeEventListener: vi.fn(),
					setTimeout: vi.fn(() => 1),
					clearTimeout: vi.fn(),
				};
				day.emit("touchstart", {
					doc,
					win,
					type: "touchstart",
					touches: [{ pageX: 5, pageY: 380 }],
				});
				const tooltip = body.querySelector(".persian-calendar__tooltip")!;
				expect(tooltip.classes.has("is-visible")).toBe(true);
				expect(tooltip.cssProps["--persian-calendar-tooltip-left"]).toBe("15px");
				expect(tooltip.cssProps["--persian-calendar-tooltip-top"]).toBe("320px");
				day.emit("touchmove");
				expect(tooltip.classes.has("is-visible")).toBe(false);
				expect(win.clearTimeout).toHaveBeenCalledWith(1);

				// The compatibility mouse event following a touch must not reopen the tooltip.
				day.emit("mouseenter", {
					doc,
					win,
					pageX: 5,
					pageY: 380,
					sourceCapabilities: { firesTouchEvents: true },
				});
				expect(tooltip.classes.has("is-visible")).toBe(false);
				day.click();
				expect(root.openOrCreateDailyNote).toHaveBeenCalledExactlyOnceWith(1405, 5, 1);
			} finally {
				calendar.onunload();
				Object.assign(Platform, platform);
			}
		},
	);

	it("unsubscribes, unregisters, and removes tooltip wrappers on unload", () => {
		const setting = makeSetting({ showHolidays: true, showIROfficialEvents: true });
		const root = makeNoteService();
		const { plugin, dayCallbacks, registered, unsubscribe, unregister } = createPlugin(
			setting,
			root,
		);
		const calendar = mount(plugin, 'date: "1405-01-01"\nshowHolidays: true');
		expect(dayCallbacks.size).toBe(1);
		expect(registered.has(calendar.calendar)).toBe(true);
		expect(calendar.container.children.length).toBeGreaterThan(0);

		const body = createMockNode("body");
		const doc = {
			body,
			visibilityState: "visible",
			querySelector: () => null,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
		};
		const win = {
			innerWidth: 500,
			innerHeight: 500,
			scrollY: 0,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			setTimeout: vi.fn(),
			clearTimeout: vi.fn(),
		};
		const day = currentMonthDay(calendar.container, 1);
		day?.emit("mouseenter", {
			doc,
			win,
			pageX: 20,
			pageY: 20,
			type: "mouseenter",
			sourceCapabilities: { firesTouchEvents: false },
		});
		expect(
			findAll(body, (node) => node.classes.has("persian-calendar--tooltip-wrapper")),
		).toHaveLength(1);

		calendar.calendar.onunload();
		expect(unsubscribe).toHaveBeenCalledTimes(1);
		expect(unregister).toHaveBeenCalledTimes(1);
		expect(dayCallbacks.size).toBe(0);
		expect(registered.size).toBe(0);
		expect(calendar.container.children).toHaveLength(0);
		expect(body.children).toHaveLength(0);

		calendar.calendar.onunload();
		expect(unsubscribe).toHaveBeenCalledTimes(1);
		expect(unregister).toHaveBeenCalledTimes(1);
	});

	it("opens periodic notes in a new tab on middle-click across all targets and prevents autoscroll", () => {
		const today = dateToJalali(todayTehran());
		const setting = makeSetting({ seasonalNotesEnabled: true });
		const notes = noteStorage(setting);
		setting.profiles = {
			version: 1,
			defaultProfile: { id: "default", name: "Default" },
			additional: [{ id: "work", name: "Work", notes: { ...notes, dailyNotesPath: "Work/Daily" } }],
		};
		const [defaultProfile, workProfile] = profiles(setting);
		const root = makeNoteService();
		const defaultService = makeNoteService(defaultProfile);
		const workService = makeNoteService(workProfile);
		root.all = [defaultService, workService];
		root.current = defaultService;
		defaultService.all = root.all;
		workService.all = root.all;
		const { plugin } = createPlugin(setting, root);
		defaultService.plugin = plugin;
		workService.plugin = plugin;
		const { calendar, container } = mount(
			plugin,
			`profile: "Work"\ndate: "${today.jy}-${String(today.jm).padStart(2, "0")}-01"`,
		);

		try {
			const makeEvent = (button: number) => ({
				button,
				preventDefault: vi.fn(),
				stopPropagation: vi.fn(),
			});

			const targets = [
				{
					name: "daily",
					el: currentMonthDay(container, 5)!,
					assert: () =>
						expect(workService.openOrCreateDailyNote).toHaveBeenCalledExactlyOnceWith(
							today.jy,
							today.jm,
							5,
							"tab",
						),
				},
				{
					name: "weekly",
					el: container.querySelector(".persian-calendar__week-number")!,
					assert: () =>
						expect(workService.openOrCreateWeeklyNote).toHaveBeenCalledWith(
							expect.any(Number),
							expect.any(Number),
							"tab",
						),
				},
				{
					name: "monthly",
					el: container.querySelector(".persian-calendar__jmonth")!,
					assert: () =>
						expect(workService.openOrCreateMonthlyNote).toHaveBeenCalledExactlyOnceWith(
							today.jy,
							today.jm,
							"tab",
						),
				},
				{
					name: "seasonal",
					el: container.querySelector(".persian-calendar__season")!,
					assert: () =>
						expect(workService.openOrCreateSeasonalNote).toHaveBeenCalledExactlyOnceWith(
							today.jy,
							1,
							"tab",
						),
				},
				{
					name: "yearly",
					el: container.querySelector(".persian-calendar__jyear")!,
					assert: () =>
						expect(workService.openOrCreateYearlyNote).toHaveBeenCalledExactlyOnceWith(
							today.jy,
							"tab",
						),
				},
				{
					name: "today",
					el: container.querySelector(".persian-calendar__today-note")!,
					assert: () =>
						expect(workService.openOrCreateDailyNote).toHaveBeenLastCalledWith(
							today.jy,
							today.jm,
							today.jd,
							"tab",
						),
				},
			];

			for (const target of targets) {
				expect(target.el).toBeDefined();

				// Left and right button auxclick/mousedown should not trigger tab opening
				const leftMouseDown = makeEvent(0);
				target.el.emit("mousedown", leftMouseDown);
				expect(leftMouseDown.preventDefault).not.toHaveBeenCalled();

				const rightAux = makeEvent(2);
				target.el.emit("auxclick", rightAux);
				expect(rightAux.preventDefault).not.toHaveBeenCalled();

				// Middle mouse button suppresses autoscroll on mousedown and opens in tab on auxclick
				const middleMouseDown = makeEvent(1);
				target.el.emit("mousedown", middleMouseDown);
				expect(middleMouseDown.preventDefault).toHaveBeenCalledOnce();
				expect(middleMouseDown.stopPropagation).toHaveBeenCalledOnce();

				const middleAux = makeEvent(1);
				target.el.emit("auxclick", middleAux);
				expect(middleAux.preventDefault).toHaveBeenCalledOnce();
				expect(middleAux.stopPropagation).toHaveBeenCalledOnce();
				target.assert();
			}
		} finally {
			calendar.onunload();
		}
	});

	it("inherits per-profile enablement and prevents block overrides from re-enabling disabled note types", () => {
		const setting = makeSetting({
			...eventsOff,
			weeklyNotesEnabled: true,
			seasonalNotesEnabled: true,
		});
		const notes = noteStorage(setting);
		setting.profiles = {
			version: 1,
			defaultProfile: { id: "default", name: "Default" },
			additional: [
				{
					id: "work",
					name: "Work",
					notes: { ...notes, dailyNotesPath: "Work/Daily" },
					weeklyNotesEnabled: false,
					seasonalNotesEnabled: false,
				},
			],
		};
		const [defaultProfile, workProfile] = profiles(setting);
		const root = makeNoteService();
		const defaultService = makeNoteService(defaultProfile);
		const workService = makeNoteService(workProfile);
		root.all = [defaultService, workService];
		root.current = defaultService;
		defaultService.all = root.all;
		workService.all = root.all;
		const { plugin } = createPlugin(setting, root);

		const inheritedWork = mount(plugin, 'profile: Work\ndate: "1405-05-01"');
		expect(inheritedWork.container.querySelector(".persian-calendar__seasons-row")).toBeNull();
		expect(inheritedWork.container.querySelector(".persian-calendar__week-numbers")).toBeNull();
		expect(
			inheritedWork.container.querySelector(".persian-calendar__calendar--weekless"),
		).not.toBeNull();

		// Block override cannot re-enable weekly/seasonal disabled in the profile
		const overriddenWork = mount(
			plugin,
			'profile: Work\ndate: "1405-05-01"\nshowSeasonalNotes: true\nshowWeeklyNotes: true',
		);
		expect(overriddenWork.container.querySelector(".persian-calendar__seasons-row")).toBeNull();
		expect(overriddenWork.container.querySelector(".persian-calendar__week-numbers")).toBeNull();
		expect(
			overriddenWork.container.querySelector(".persian-calendar__calendar--weekless"),
		).not.toBeNull();

		// Block override can still visually hide weekly/seasonal when enabled in the profile
		const narrowedDefault = mount(
			plugin,
			'profile: Default\ndate: "1405-05-01"\nshowSeasonalNotes: false\nshowWeeklyNotes: false',
		);
		expect(narrowedDefault.container.querySelector(".persian-calendar__seasons-row")).toBeNull();
		expect(narrowedDefault.container.querySelector(".persian-calendar__week-numbers")).toBeNull();
		expect(
			narrowedDefault.container.querySelector(".persian-calendar__calendar--weekless"),
		).not.toBeNull();
	});

	it("renders a read-only calendar without note indicators or note actions when interactive is false", () => {
		const today = dateToJalali(todayTehran());
		const setting = makeSetting({
			...eventsOff,
			seasonalNotesEnabled: true,
			weeklyNotesEnabled: true,
			showIROfficialEvents: true,
			showHolidays: true,
			showCustomEvents: true,
		});
		const root = makeNoteService(undefined, [1, today.jd]);
		root.getSeasonsWithNotes.mockReturnValue([1]);
		const { plugin } = createPlugin(setting, root);
		plugin.vaultEventService.getEvents.mockReturnValue([
			{
				id: "custom",
				title: "Custom Event",
				calendar: "jalali",
				month: today.jm,
				day: today.jd,
				isHoliday: false,
				enabled: true,
			},
		]);

		const { calendar, container } = mount(
			plugin,
			`date: "${today.jy}-${String(today.jm).padStart(2, "0")}-01"\ninteractive: false`,
		);
		try {
			const rootEl = container.querySelector(".persian-calendar__calendar--embedded");
			expect(rootEl?.classes.has("persian-calendar__calendar--non-interactive")).toBe(true);

			// Does not query or render note existence indicators
			expect(root.getDaysWithNotes).not.toHaveBeenCalled();
			expect(root.getSeasonsWithNotes).not.toHaveBeenCalled();
			expect(root.getWeeklyNoteFile).not.toHaveBeenCalled();
			expect(container.querySelectorAll(".persian-calendar__day--has-note")).toHaveLength(0);
			expect(container.querySelectorAll(".persian-calendar__no-note")).toHaveLength(0);
			expect(container.querySelectorAll(".persian-calendar__season--no-note")).toHaveLength(0);
			expect(container.querySelectorAll(".persian-calendar__day--active")).toHaveLength(0);

			// Hides Today note button, while keeping month/year browsing arrows
			expect(container.querySelector(".persian-calendar__today-note")).toBeNull();
			expect(container.querySelector(".persian-calendar__go-current")).toBeNull();
			expect(container.querySelectorAll(".persian-calendar__arrow").length).toBeGreaterThan(0);

			// Still highlights today and current season
			const todayCell = currentMonthDay(container, today.jd)!;
			expect(todayCell.classes.has("persian-calendar__day--current")).toBe(true);
			expect(todayCell.attrs["aria-current"]).toBe("date");
			expect(todayCell.attrs["aria-pressed"]).toBeUndefined();
			expect(container.querySelector(".persian-calendar__season--current")).not.toBeNull();

			// Days, weeks, seasons, month, and year are not interactive buttons and do not open/create notes
			const season = container.querySelector(".persian-calendar__season")!;
			const week = container.querySelector(".persian-calendar__week-number")!;
			const month = container.querySelector(".persian-calendar__jmonth")!;
			const year = container.querySelector(".persian-calendar__jyear")!;
			for (const el of [todayCell, season, week, month, year]) {
				expect(el.attrs.role).toBeUndefined();
				expect(el.attrs.tabindex).toBeUndefined();
				expect(el.listeners.click).toBeUndefined();
				expect(el.listeners.auxclick).toBeUndefined();
				expect(el.listeners.contextmenu).toBeUndefined();
				expect(el.listeners.pointerdown).toBeUndefined();
				el.click();
			}
			expect(root.openOrCreateDailyNote).not.toHaveBeenCalled();
			expect(root.openOrCreateWeeklyNote).not.toHaveBeenCalled();
			expect(root.openOrCreateMonthlyNote).not.toHaveBeenCalled();
			expect(root.openOrCreateSeasonalNote).not.toHaveBeenCalled();
			expect(root.openOrCreateYearlyNote).not.toHaveBeenCalled();

			// Event tooltips still work on hover
			const body = createMockNode("body");
			const doc = {
				body,
				visibilityState: "visible",
				querySelector: () => null,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn(),
			};
			const win = {
				innerWidth: 500,
				innerHeight: 500,
				scrollY: 0,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn(),
				setTimeout: vi.fn(),
				clearTimeout: vi.fn(),
			};
			todayCell.emit("mouseenter", {
				doc,
				win,
				pageX: 20,
				pageY: 20,
				type: "mouseenter",
				sourceCapabilities: { firesTouchEvents: false },
			});
			expect(body.querySelector(".persian-calendar__tooltip")?.classes.has("is-visible")).toBe(
				true,
			);

			// Navigation arrows can still switch months and show go-current button (without creating notes)
			const nextArrow = container.querySelector(".persian-calendar__nav-next")!.children[0];
			nextArrow.click();
			expect(container.querySelector(".persian-calendar__go-current")).not.toBeNull();
			expect(container.querySelector(".persian-calendar__today-note")).toBeNull();

			// Non-interactive CSS rules exist for cursor/hover/readability
			for (const file of ["calendar.css", "day.css", "header.css"]) {
				const css = fs.readFileSync(
					path.resolve(process.cwd(), "src/styles/sections", file),
					"utf8",
				);
				expect(css).toContain(".persian-calendar__calendar--non-interactive");
			}
		} finally {
			calendar.onunload();
		}
	});
});
