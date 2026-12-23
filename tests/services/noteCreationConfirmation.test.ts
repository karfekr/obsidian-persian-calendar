import type { App, TAbstractFile } from "obsidian";
import type * as Obsidian from "obsidian";
import { TFile } from "obsidian";
import { DEFAULT_SETTING } from "src/constants";
import { setLocal } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import NoteService from "src/services/NoteService";
import { profilePatch, profiles } from "src/services/profiles";
import CalendarBodyRender from "src/templates/CalendarView/CalendarRenderer/CalendarBody";
import CalendarNavigation from "src/templates/CalendarView/CalendarRenderer/CalendarNavigation";
import CalendarState from "src/templates/CalendarView/CalendarState";
import type { TSetting } from "src/types";
import { afterEach, describe, expect, it, vi } from "vitest";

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
	const openFile = vi.fn(async () => {});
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
			getActiveViewOfType: () => null,
			getMostRecentLeaf: () => ({ openFile }),
			getLeaf: () => ({ openFile }),
			setActiveLeaf: vi.fn(),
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

	return { app, files, openFile, create, setting, plugin, noteService };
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
			expect(h.openFile).toHaveBeenCalledOnce();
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
