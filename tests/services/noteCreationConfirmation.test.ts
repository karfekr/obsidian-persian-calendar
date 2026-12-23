import { setAdapter } from "persian-holidays";
import type { App, TAbstractFile } from "obsidian";
import type * as Obsidian from "obsidian";
import { TFile } from "obsidian";
import { DEFAULT_SETTING } from "src/constants";
import { setLocal } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import NoteService from "src/services/NoteService";
import { profilePatch, profiles } from "src/services/profiles";
import CalendarBodyRender from "src/templates/CalendarView/CalendarRenderer/CalendarBody";
import CalendarHeaderRender from "src/templates/CalendarView/CalendarRenderer/CalendarHeader";
import CalendarNavigation from "src/templates/CalendarView/CalendarRenderer/CalendarNavigation";
import CalendarState from "src/templates/CalendarView/CalendarState";
import type { TSetting } from "src/types";
import { dateToJalali, todayTehran } from "src/utils/dateUtils";
import { setDefaultEventAdapter } from "src/utils/eventUtils/eventAdapter";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const confirmModalMock = vi.fn<(...args: unknown[]) => Promise<boolean>>();
const noticeMock = vi.fn<(...args: unknown[]) => void>();

vi.mock("src/components", () => ({
	createNoteModal: (...args: unknown[]) => confirmModalMock(...args),
	Notice: (...args: unknown[]) => noticeMock(...args),
}));

vi.mock("obsidian", async (importOriginal) => {
	const actual = await importOriginal<typeof Obsidian>();
	return actual;
});

function createHarness(settingOverrides: Partial<TSetting> = {}) {
	const files = new Map<string, TAbstractFile>();
	const activeLeafOpenFile = vi.fn(async () => {});
	const newTabOpenFile = vi.fn(async () => {});
	const activeLeaf = { openFile: activeLeafOpenFile };
	const tabLeaf = { openFile: newTabOpenFile };
	const getLeaf = vi.fn(() => tabLeaf);
	const setActiveLeaf = vi.fn();
	const create = vi.fn(async (path: string) => {
		const file = Object.assign(new TFile(), {
			path,
			basename: path.split("/").pop()?.replace(/\.md$/, "") ?? "",
		});
		files.set(path, file);
		return file;
	});

	const app = {
		vault: {
			getAbstractFileByPath: (path: string) => files.get(path) ?? null,
			getFolderByPath: () => ({}),
			createFolder: vi.fn(async () => {}),
			create,
		},
		workspace: {
			getLeavesOfType: () => [],
			getActiveViewOfType: () => ({ leaf: activeLeaf }),
			getMostRecentLeaf: () => activeLeaf,
			getLeaf,
			setActiveLeaf,
		},
	} as unknown as App;

	const setting: TSetting = {
		...DEFAULT_SETTING,
		language: "en",
		askForCreateNote: true,
		dailyNotesPath: "Daily",
		weeklyNotesPath: "Weekly",
		monthlyNotesPath: "Monthly",
		seasonalNotesPath: "Seasonal",
		yearlyNotesPath: "Yearly",
		dailyNoteFormat: "jYYYY-jMM-jDD",
		...settingOverrides,
	};
	setLocal(setting.language);

	const plugin = {
		app,
		setting,
		activeProfileId: "default",
		refreshViews: vi.fn(),
		placeholder: { insertPersianDate: vi.fn(async () => true) },
	} as unknown as PersianCalendarPlugin;
	const noteService = new NoteService(app, plugin);
	plugin.noteService = noteService;

	return {
		app,
		files,
		openFile: activeLeafOpenFile,
		newTabOpenFile,
		getLeaf,
		setActiveLeaf,
		create,
		setting,
		plugin,
		noteService,
	};
}

function createFakeContainer() {
	type FakeNode = {
		classes: string[];
		text: string;
		attrs: Record<string, string>;
		listeners: Record<string, Array<(...args: unknown[]) => void>>;
		children: FakeNode[];
		createDiv: (opts?: { cls?: string | string[]; text?: string }) => FakeNode;
		addClass: (cls: string) => void;
		setAttribute: (k: string, v: string) => void;
		addEventListener: (name: string, fn: (...args: unknown[]) => void) => void;
		click: () => void;
	};
	const make = (cls: string[] = [], text = ""): FakeNode => {
		const node: FakeNode = {
			classes: cls,
			text,
			attrs: {},
			listeners: {},
			children: [],
			createDiv(opts) {
				const list = Array.isArray(opts?.cls) ? opts.cls : opts?.cls ? [opts.cls] : [];
				const child = make(list, opts?.text ?? "");
				node.children.push(child);
				return child;
			},
			addClass(name) {
				node.classes.push(name);
			},
			setAttribute(k, v) {
				node.attrs[k] = v;
			},
			addEventListener(name, fn) {
				(node.listeners[name] ??= []).push(fn);
			},
			click() {
				for (const fn of node.listeners.click ?? []) fn();
			},
		};
		return node;
	};
	return make();
}

beforeAll(() => {
	setAdapter(setDefaultEventAdapter());
});

afterEach(() => {
	confirmModalMock.mockReset();
	noticeMock.mockReset();
	setLocal("en");
});

describe("periodic note creation confirmation", () => {
	it.each([
		{
			kind: "daily",
			invoke: (service: NoteService) => service.openOrCreateDailyNote(1405, 1, 2),
			expectedTitle: "Create daily note «1405-01-02»?",
			expectedPath: "Daily/1405-01-02.md",
		},
		{
			kind: "weekly",
			invoke: (service: NoteService) => service.openOrCreateWeeklyNote(1405, 3),
			expectedTitle: "Create weekly note «1405-W03»?",
			expectedPath: "Weekly/1405-W03.md",
		},
		{
			kind: "monthly",
			invoke: (service: NoteService) => service.openOrCreateMonthlyNote(1405, 4),
			expectedTitle: "Create monthly note «1405-04»?",
			expectedPath: "Monthly/1405-04.md",
		},
		{
			kind: "seasonal",
			invoke: (service: NoteService) => service.openOrCreateSeasonalNote(1405, 2),
			expectedTitle: "Create seasonal note «1405-S2»?",
			expectedPath: "Seasonal/1405-S2.md",
		},
		{
			kind: "yearly",
			invoke: (service: NoteService) => service.openOrCreateYearlyNote(1405),
			expectedTitle: "Create yearly note «1405»?",
			expectedPath: "Yearly/1405.md",
		},
	])(
		"prompts before creating a $kind note when askForCreateNote is enabled and respects confirm/cancel",
		async ({ invoke, expectedTitle, expectedPath }) => {
			const h = createHarness({ askForCreateNote: true });
			confirmModalMock.mockResolvedValueOnce(false);
			await invoke(h.noteService);
			expect(confirmModalMock).toHaveBeenCalledWith(h.app, {
				title: expectedTitle,
				confirmText: "Create",
				message: "",
			});
			expect(h.create).not.toHaveBeenCalled();

			confirmModalMock.mockResolvedValueOnce(true);
			await invoke(h.noteService);
			expect(confirmModalMock).toHaveBeenCalledTimes(2);
			expect(h.create).toHaveBeenCalledWith(expectedPath, "");
			expect(h.newTabOpenFile.mock.calls.length + h.openFile.mock.calls.length).toBe(1);
		},
	);

	it("prompts for periodic note creation in Persian and under named profiles using the target filename", async () => {
		const base = createHarness({ language: "fa", askForCreateNote: true });
		const [defaultProfile] = profiles(base.setting);
		const work = {
			id: "work",
			name: "Work",
			notes: {
				...defaultProfile.notes,
				dailyNotesPath: "Work/Daily",
				weeklyNotesPath: "Work/Weekly",
				monthlyNotesPath: "Work/Monthly",
				seasonalNotesPath: "Work/Seasonal",
				yearlyNotesPath: "Work/Yearly",
			},
		};
		const h = createHarness({
			language: "fa",
			askForCreateNote: true,
			...profilePatch([defaultProfile, work]),
		});
		h.plugin.activeProfileId = "work";

		confirmModalMock.mockResolvedValueOnce(true);
		await h.noteService.current.openOrCreateDailyNote(1405, 1, 2);
		expect(confirmModalMock).toHaveBeenCalledWith(h.app, {
			title: "روزنوشت «\u202A1405-01-02\u202C» ایجاد شود؟",
			confirmText: "ایجاد",
			message: "",
		});

		confirmModalMock.mockResolvedValueOnce(true);
		await h.noteService.current.openOrCreateWeeklyNote(1405, 3);
		expect(confirmModalMock).toHaveBeenLastCalledWith(h.app, {
			title: "هفته‌نوشت «\u202A1405-W03\u202C» ایجاد شود؟",
			confirmText: "ایجاد",
			message: "",
		});

		confirmModalMock.mockResolvedValueOnce(true);
		await h.noteService.current.openOrCreateMonthlyNote(1405, 4);
		expect(confirmModalMock).toHaveBeenLastCalledWith(h.app, {
			title: "ماه‌نوشت «\u202A1405-04\u202C» ایجاد شود؟",
			confirmText: "ایجاد",
			message: "",
		});

		confirmModalMock.mockResolvedValueOnce(true);
		await h.noteService.current.openOrCreateSeasonalNote(1405, 1);
		expect(confirmModalMock).toHaveBeenLastCalledWith(h.app, {
			title: "فصل‌نوشت «\u202A1405-S1\u202C» ایجاد شود؟",
			confirmText: "ایجاد",
			message: "",
		});
		expect(h.create).toHaveBeenCalledWith("Work/Seasonal/1405-S1.md", "");

		confirmModalMock.mockResolvedValueOnce(true);
		await h.noteService.current.openOrCreateYearlyNote(1405);
		expect(confirmModalMock).toHaveBeenLastCalledWith(h.app, {
			title: "سال‌نوشت «\u202A1405\u202C» ایجاد شود؟",
			confirmText: "ایجاد",
			message: "",
		});
	});

	it("displays the actual target filename when Gregorian monthly/yearly naming or custom daily format is configured", async () => {
		const h = createHarness({
			askForCreateNote: true,
			dailyNoteFormat: "[Journal-]YYYY-MM-DD",
			monthlyNoteNaming: "gregorian",
			yearlyNoteNaming: "gregorian",
		});

		confirmModalMock.mockResolvedValueOnce(false);
		await h.noteService.openOrCreateDailyNote(1405, 1, 2);
		expect(confirmModalMock).toHaveBeenLastCalledWith(h.app, {
			title: "Create daily note «Journal-2026-03-22»?",
			confirmText: "Create",
			message: "",
		});

		confirmModalMock.mockResolvedValueOnce(false);
		await h.noteService.openOrCreateMonthlyNote(1405, 4);
		expect(confirmModalMock).toHaveBeenLastCalledWith(h.app, {
			title: "Create monthly note «2026-06»?",
			confirmText: "Create",
			message: "",
		});

		confirmModalMock.mockResolvedValueOnce(false);
		await h.noteService.openOrCreateYearlyNote(1405);
		expect(confirmModalMock).toHaveBeenLastCalledWith(h.app, {
			title: "Create yearly note «2026»?",
			confirmText: "Create",
			message: "",
		});
	});

	it("creates seasonal notes without prompting when askForCreateNote is disabled or note exists", async () => {
		const h = createHarness({ askForCreateNote: false });
		await h.noteService.openOrCreateSeasonalNote(1405, 3);
		expect(confirmModalMock).not.toHaveBeenCalled();
		expect(h.create).toHaveBeenCalledWith("Seasonal/1405-S3.md", "");

		h.setting.askForCreateNote = true;
		await h.noteService.openOrCreateSeasonalNote(1405, 3);
		expect(confirmModalMock).not.toHaveBeenCalled();
		expect(h.openFile).toHaveBeenCalledTimes(2);
	});

	it("opens existing and confirmed periodic notes in a new tab on middle-click across header and body", async () => {
		type FakeEl = {
			classes: string[];
			text: string;
			attrs: Record<string, string>;
			listeners: Record<string, Array<(e?: unknown) => void>>;
			children: FakeEl[];
			createDiv: (opts?: {
				cls?: string | string[];
				text?: string;
				attr?: Record<string, string>;
			}) => FakeEl;
			createSpan: (opts?: {
				cls?: string | string[];
				text?: string;
				attr?: Record<string, string>;
			}) => FakeEl;
			createEl: (
				tag: string,
				opts?: { cls?: string | string[]; text?: string; attr?: Record<string, string> },
			) => FakeEl;
			addClass: (...cls: string[]) => void;
			setAttribute: (k: string, v: string) => void;
			setCssProps: () => void;
			replaceChildren: () => void;
			addEventListener: (name: string, fn: (e?: unknown) => void) => void;
			emit: (name: string, payload?: unknown) => void;
			querySelector: (selector: string) => FakeEl | null;
			querySelectorAll: (selector: string) => FakeEl[];
		};
		const makeNode = (cls: string | string[] = [], text = ""): FakeEl => {
			const node: FakeEl = {
				classes: Array.isArray(cls) ? [...cls] : cls ? cls.split(/\s+/).filter(Boolean) : [],
				text,
				attrs: {},
				listeners: {},
				children: [],
				createDiv(opts) {
					return node.createEl("div", opts);
				},
				createSpan(opts) {
					return node.createEl("span", opts);
				},
				createEl(_tag, opts) {
					const child = makeNode(opts?.cls ?? [], opts?.text ?? "");
					if (opts?.attr) Object.assign(child.attrs, opts.attr);
					node.children.push(child);
					return child;
				},
				addClass(...names) {
					for (const name of names) {
						for (const part of name.split(/\s+/).filter(Boolean)) node.classes.push(part);
					}
				},
				setAttribute(k, v) {
					node.attrs[k] = v;
				},
				setCssProps() {},
				replaceChildren() {
					node.children = [];
				},
				addEventListener(name, fn) {
					(node.listeners[name] ??= []).push(fn);
				},
				emit(name, payload) {
					for (const fn of node.listeners[name] ?? []) fn(payload);
				},
				querySelector(selector) {
					return node.querySelectorAll(selector)[0] ?? null;
				},
				querySelectorAll(selector) {
					const target = selector.replace(/^\./, "");
					const out: FakeEl[] = [];
					const visit = (cur: FakeEl) => {
						for (const child of cur.children) {
							if (child.classes.includes(target)) out.push(child);
							visit(child);
						}
					};
					visit(node);
					return out;
				},
			};
			return node;
		};

		const today = dateToJalali(todayTehran());
		const h = createHarness({ language: "fa", askForCreateNote: true });
		const [defaultProfile] = profiles(h.setting);
		const work = {
			id: "work",
			name: "Work",
			notes: {
				...defaultProfile.notes,
				dailyNotesPath: "Work/Daily",
				weeklyNotesPath: "Work/Weekly",
				monthlyNotesPath: "Work/Monthly",
				seasonalNotesPath: "Work/Seasonal",
				yearlyNotesPath: "Work/Yearly",
			},
		};
		Object.assign(h.setting, profilePatch([defaultProfile, work]));
		h.plugin.activeProfileId = "work";
		const activeNotes = h.noteService.current;

		// Pre-create today's daily note so we cover both existing and nonexistent-with-confirm flows
		const existingTodayPath = activeNotes.pathFor({
			mode: "daily",
			jy: today.jy,
			jm: today.jm,
			jd: today.jd,
		});
		const existingTodayFile = Object.assign(new TFile(), { path: existingTodayPath });
		h.files.set(existingTodayPath, existingTodayFile);

		const state = new CalendarState({ jYear: today.jy, jMonth: today.jm });
		const nav = new CalendarNavigation(state, vi.fn());
		const header = new CalendarHeaderRender(state, h.setting, nav);
		const body = new CalendarBodyRender(state, h.setting, vi.fn(), nav);

		const root = makeNode();
		header.render(root as unknown as HTMLElement, activeNotes);
		body.renderSeasonalNotesRow(root as unknown as HTMLElement, activeNotes, "fa");
		const content = root.createDiv();
		body.renderContent(content as unknown as HTMLElement, activeNotes);

		const middleClick = (el: FakeEl) => {
			const down = { button: 1, preventDefault: vi.fn(), stopPropagation: vi.fn() };
			el.emit("mousedown", down);
			expect(down.preventDefault).toHaveBeenCalledOnce();
			expect(down.stopPropagation).toHaveBeenCalledOnce();
			const aux = { button: 1, preventDefault: vi.fn(), stopPropagation: vi.fn() };
			el.emit("auxclick", aux);
			expect(aux.preventDefault).toHaveBeenCalledOnce();
			expect(aux.stopPropagation).toHaveBeenCalledOnce();
		};

		// 1. Existing Today button opens in new tab without confirmation or replacing active leaf
		const todayBtn = root.querySelector(".persian-calendar__today-note")!;
		middleClick(todayBtn);
		await vi.waitFor(() => expect(h.newTabOpenFile).toHaveBeenCalledTimes(1));
		expect(confirmModalMock).not.toHaveBeenCalled();
		expect(h.getLeaf).toHaveBeenCalledWith("tab");
		expect(h.newTabOpenFile).toHaveBeenLastCalledWith(existingTodayFile, { active: true });
		expect(h.openFile).not.toHaveBeenCalled();

		// 2. Nonexistent monthly note prompts confirmation; canceling does not create or open tab
		const monthEl = root.querySelector(".persian-calendar__jmonth")!;
		confirmModalMock.mockResolvedValueOnce(false);
		middleClick(monthEl);
		await vi.waitFor(() => expect(confirmModalMock).toHaveBeenCalledTimes(1));
		expect(h.create).not.toHaveBeenCalled();
		expect(h.newTabOpenFile).toHaveBeenCalledTimes(1);

		// 3. Confirming nonexistent weekly, seasonal, yearly, and daily notes creates under active profile and opens in new tab
		const weekEl = content.querySelector(".persian-calendar__week-number")!;
		const seasonEl = root.querySelector(".persian-calendar__season")!;
		const yearEl = root.querySelector(".persian-calendar__jyear")!;
		const dayEl = content
			.querySelectorAll(".persian-calendar__day")
			.find((node) => !node.classes.includes("persian-calendar__no-current-month"))!;

		let createdCount = 0;
		for (const [el, prefix] of [
			[weekEl, "Work/Weekly/"],
			[seasonEl, "Work/Seasonal/"],
			[yearEl, "Work/Yearly/"],
			[dayEl, "Work/Daily/"],
		] as const) {
			confirmModalMock.mockResolvedValueOnce(true);
			middleClick(el);
			createdCount += 1;
			await vi.waitFor(() => expect(h.create).toHaveBeenCalledTimes(createdCount));
			expect(h.create.mock.calls.at(-1)?.[0]).toMatch(new RegExp(`^${prefix}`));
			await vi.waitFor(() => expect(h.newTabOpenFile).toHaveBeenCalledTimes(createdCount + 1));
		}

		expect(h.openFile).not.toHaveBeenCalled();
		expect(h.newTabOpenFile).toHaveBeenCalledTimes(5);
	});

	it("shows the confirmation modal when clicking a seasonal cell in the calendar view", async () => {
		const h = createHarness({ askForCreateNote: true });
		const state = new CalendarState({ jYear: 1405, jMonth: 1 });
		const nav = new CalendarNavigation(state, vi.fn());
		const body = new CalendarBodyRender(state, h.setting, vi.fn(), nav);
		const container = createFakeContainer();

		body.renderSeasonalNotesRow(container as unknown as HTMLElement, h.noteService, "en");
		const seasonsRow = container.children[0];
		const springCell = seasonsRow.children[0];

		confirmModalMock.mockResolvedValueOnce(false);
		springCell.click();
		await vi.waitFor(() =>
			expect(confirmModalMock).toHaveBeenCalledWith(h.app, {
				title: "Create seasonal note «1405-S1»?",
				confirmText: "Create",
				message: "",
			}),
		);
		expect(h.create).not.toHaveBeenCalled();
	});
});
