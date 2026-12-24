import { deferred } from "../helpers/deferred";
import type { App, TAbstractFile } from "obsidian";
import type * as Obsidian from "obsidian";
import { Platform, TFile } from "obsidian";
import { DEFAULT_SETTING } from "src/constants";
import { setLocal } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import NoteService from "src/services/NoteService";
import { kinds, profilePatch, profiles } from "src/services/profiles";
import CalendarBodyRender from "src/templates/CalendarView/CalendarRenderer/CalendarBody";
import { openNoteContextMenu } from "src/templates/CalendarView/CalendarRenderer/noteContextMenu";
import type { TSetting } from "src/types";

const confirmModalMock = vi.fn<(...args: unknown[]) => Promise<boolean>>();
const noticeMock = vi.fn<(...args: unknown[]) => void>();

vi.mock("src/components", () => ({
	createNoteModal: (...args: unknown[]) => confirmModalMock(...args),
	Notice: (...args: unknown[]) => noticeMock(...args),
}));

const menuItems: Array<{
	title?: string;
	icon?: string;
	warning?: boolean;
	onClick?: () => void;
}> = [];
const separatorCalls = vi.fn();
const showAtMouseEventMock = vi.fn();

vi.mock("obsidian", async (importOriginal) => {
	const actual = await importOriginal<typeof Obsidian>();

	class MenuItemMock {
		private record: (typeof menuItems)[number] = {};
		constructor() {
			menuItems.push(this.record);
		}
		setTitle(title: string) {
			this.record.title = title;
			return this;
		}
		setIcon(icon: string) {
			this.record.icon = icon;
			return this;
		}
		setWarning(warning: boolean) {
			this.record.warning = warning;
			return this;
		}
		onClick(cb: () => void) {
			this.record.onClick = cb;
			return this;
		}
	}

	class MenuMock {
		setUseNativeMenu() {
			return this;
		}
		addItem(cb: (item: MenuItemMock) => void) {
			cb(new MenuItemMock());
			return this;
		}
		addSeparator() {
			separatorCalls();
			return this;
		}
		showAtMouseEvent(event: MouseEvent) {
			showAtMouseEventMock(event);
		}
	}

	return {
		...actual,
		Menu: MenuMock,
	};
});

function createHarness(settingOverrides: Partial<TSetting> = {}) {
	const files = new Map<string, TAbstractFile>();
	const addFile = (path: string) => {
		const file = Object.assign(new TFile(), {
			path,
			basename: path.split("/").pop()?.replace(/\.md$/, "") ?? "",
		});
		files.set(path, file);
		return file;
	};

	const trashFile = vi.fn(async (file: TAbstractFile) => {
		files.delete(file.path);
	});

	const app = {
		vault: {
			getAbstractFileByPath: (path: string) => files.get(path) ?? null,
		},
		fileManager: {
			trashFile,
		},
	} as unknown as App;

	const setting: TSetting = {
		...DEFAULT_SETTING,
		language: "en",
		askForDeleteNote: true,
		dailyNotesPath: "Daily",
		weeklyNotesPath: "Weekly",
		monthlyNotesPath: "Monthly",
		seasonalNotesPath: "Seasonal",
		yearlyNotesPath: "Yearly",
		...settingOverrides,
	};
	setLocal(setting.language);

	const refreshViews = vi.fn();
	const plugin = {
		app,
		setting,
		refreshViews,
	} as unknown as PersianCalendarPlugin;

	const service = new NoteService(app, plugin);
	return { service, plugin, files, addFile, trashFile, refreshViews };
}

beforeEach(() => {
	confirmModalMock.mockReset();
	noticeMock.mockReset();
	menuItems.length = 0;
	separatorCalls.mockReset();
	showAtMouseEventMock.mockReset();
});

describe("profile-aware asynchronous note deletion", () => {
	it.each([false, true])(
		"revalidates a delayed confirmation after profile switch (edit: %s)",
		async (edit) => {
			const { plugin, service, addFile, files, trashFile } = createHarness({
				dailyNoteFormat: "jYYYY-jMM-jDD",
			});
			plugin.noteService = service;
			const personal = profiles(plugin.setting)[0];
			const work = { id: "work", name: "Work", notes: { ...personal.notes } };
			for (const kind of kinds)
				work.notes[`${kind}NotesPath`] = "Work/" + personal.notes[`${kind}NotesPath`];
			Object.assign(plugin.setting, profilePatch([personal, work]));
			const [personalService, workService] = service.all;
			const target = { mode: "daily", jy: 1405, jm: 9, jd: 1 } as const;
			const personalFile = addFile(personalService.pathFor(target));
			const workFile = addFile(workService.pathFor(target));
			const confirmation = deferred<boolean>();
			confirmModalMock.mockReturnValueOnce(confirmation.promise);
			plugin.activeProfileId = "work";

			const deletion = service.current.deleteDailyNote(1405, 9, 1);
			expect(confirmModalMock).toHaveBeenCalledOnce();
			plugin.activeProfileId = personal.id;
			if (edit) {
				const list = profiles(plugin.setting);
				list[1] = { ...list[1], notes: { ...list[1].notes, dailyNotesPath: "Moved/Daily" } };
				Object.assign(plugin.setting, profilePatch(list));
			}
			confirmation.resolve(true);
			await deletion;

			expect(files.get(personalFile.path)).toBe(personalFile);
			if (edit) {
				expect(trashFile).not.toHaveBeenCalled();
				expect(files.get(workFile.path)).toBe(workFile);
			} else {
				expect(trashFile).toHaveBeenCalledExactlyOnceWith(workFile);
				expect(files.has(workFile.path)).toBe(false);
			}
		},
	);
});

describe("NoteService periodic note deletion", () => {
	it.each([
		{
			kind: "daily",
			path: "Daily/1403-01-02.md",
			invoke: (service: NoteService) => service.deleteDailyNote(1403, 1, 2),
			expectedTitle: "Delete daily note «1403-01-02»?",
		},
		{
			kind: "weekly",
			path: "Weekly/1403-W05.md",
			invoke: (service: NoteService) => service.deleteWeeklyNote(1403, 5),
			expectedTitle: "Delete weekly note «1403-W05»?",
		},
		{
			kind: "monthly",
			path: "Monthly/1403-01.md",
			invoke: (service: NoteService) => service.deleteMonthlyNote(1403, 1),
			expectedTitle: "Delete monthly note «1403-01»?",
		},
		{
			kind: "seasonal",
			path: "Seasonal/1403-S2.md",
			invoke: (service: NoteService) => service.deleteSeasonalNote(1403, 2),
			expectedTitle: "Delete seasonal note «1403-S2»?",
		},
		{
			kind: "yearly",
			path: "Yearly/1403.md",
			invoke: (service: NoteService) => service.deleteYearlyNote(1403),
			expectedTitle: "Delete yearly note «1403»?",
		},
	])(
		"finds and deletes a $kind note after confirmation using consistent destructive modal options",
		async ({ path, invoke, expectedTitle }) => {
			const { service, plugin, addFile, trashFile, refreshViews } = createHarness({
				dailyNoteFormat: "jYYYY-jMM-jDD",
			});
			const file = addFile(path);
			confirmModalMock.mockResolvedValue(true);

			await invoke(service);

			expect(confirmModalMock).toHaveBeenCalledWith(plugin.app, {
				title: expectedTitle,
				confirmText: "Delete",
				message: "",
				destructive: true,
			});
			expect(trashFile).toHaveBeenCalledWith(file);
			expect(refreshViews).toHaveBeenCalledTimes(1);
		},
	);

	it("prompts with the actual target filename in Persian and under named profiles without profile name or full path", async () => {
		const base = createHarness({ language: "fa", dailyNoteFormat: "jYYYY-jMM-jDD" });
		const [personal] = profiles(base.plugin.setting);
		const work = {
			id: "work",
			name: "Work",
			notes: {
				...personal.notes,
				dailyNotesPath: "Work/Daily",
				weeklyNotesPath: "Work/Weekly",
				monthlyNotesPath: "Work/Monthly",
				seasonalNotesPath: "Work/Seasonal",
				yearlyNotesPath: "Work/Yearly",
			},
		};
		const { plugin, service, addFile, trashFile } = createHarness({
			language: "fa",
			dailyNoteFormat: "jYYYY-jMM-jDD",
			...profilePatch([personal, work]),
		});
		plugin.noteService = service;
		plugin.activeProfileId = "work";

		const cases = [
			{
				path: "Work/Daily/1403-01-02.md",
				invoke: () => service.current.deleteDailyNote(1403, 1, 2),
				expectedTitle: "روزنوشت «\u202A1403-01-02\u202C» حذف شود؟",
			},
			{
				path: "Work/Weekly/1403-W05.md",
				invoke: () => service.current.deleteWeeklyNote(1403, 5),
				expectedTitle: "هفته‌نوشت «\u202A1403-W05\u202C» حذف شود؟",
			},
			{
				path: "Work/Monthly/1403-01.md",
				invoke: () => service.current.deleteMonthlyNote(1403, 1),
				expectedTitle: "ماه‌نوشت «\u202A1403-01\u202C» حذف شود؟",
			},
			{
				path: "Work/Seasonal/1403-S2.md",
				invoke: () => service.current.deleteSeasonalNote(1403, 2),
				expectedTitle: "فصل‌نوشت «\u202A1403-S2\u202C» حذف شود؟",
			},
			{
				path: "Work/Yearly/1403.md",
				invoke: () => service.current.deleteYearlyNote(1403),
				expectedTitle: "سال‌نوشت «\u202A1403\u202C» حذف شود؟",
			},
		];

		for (const item of cases) {
			const file = addFile(item.path);
			confirmModalMock.mockResolvedValueOnce(true);
			await item.invoke();
			expect(confirmModalMock).toHaveBeenLastCalledWith(plugin.app, {
				title: item.expectedTitle,
				confirmText: "حذف",
				message: "",
				destructive: true,
			});
			expect(trashFile).toHaveBeenCalledWith(file);
		}
	});

	it("displays the actual legacy unpadded weekly filename when confirming deletion", async () => {
		const { service, plugin, addFile, trashFile } = createHarness();
		const file = addFile("Weekly/1403-W5.md");
		confirmModalMock.mockResolvedValueOnce(true);

		await service.deleteWeeklyNote(1403, 5);

		expect(confirmModalMock).toHaveBeenCalledWith(plugin.app, {
			title: "Delete weekly note «1403-W5»?",
			confirmText: "Delete",
			message: "",
			destructive: true,
		});
		expect(trashFile).toHaveBeenCalledWith(file);
	});

	it("deletes legacy unpadded weekly notes without prompting when askForDeleteNote is disabled", async () => {
		const { service, addFile, trashFile } = createHarness({ askForDeleteNote: false });
		const file = addFile("Weekly/1403-W5.md");

		await service.deleteWeeklyNote(1403, 5);

		expect(confirmModalMock).not.toHaveBeenCalled();
		expect(trashFile).toHaveBeenCalledWith(file);
	});

	it("does not trash note when confirmation is cancelled", async () => {
		const { service, addFile, trashFile, refreshViews } = createHarness();
		addFile("Yearly/1403.md");
		confirmModalMock.mockResolvedValue(false);

		await service.deleteYearlyNote(1403);

		expect(trashFile).not.toHaveBeenCalled();
		expect(refreshViews).not.toHaveBeenCalled();
	});

	it("shows an error notice if trashing fails", async () => {
		const { service, addFile, trashFile, refreshViews } = createHarness({
			askForDeleteNote: false,
		});
		addFile("Monthly/1403-01.md");
		trashFile.mockRejectedValueOnce(new Error("boom"));

		await service.deleteMonthlyNote(1403, 1);

		expect(noticeMock).toHaveBeenCalledWith("Failed to delete the monthly note.");
		expect(refreshViews).not.toHaveBeenCalled();
	});
});

describe("seasonal note context menu", () => {
	it("adds Delete only for an existing seasonal note", () => {
		setLocal("en");
		const handlers = new Map<string, (event: MouseEvent) => void>();
		const seasonEls: Array<{ addClass: ReturnType<typeof vi.fn> }> = [];
		const seasonsRow = {
			createDiv: () => {
				const index = seasonEls.length;
				const seasonEl = {
					setAttribute: vi.fn(),
					addClass: vi.fn(),
					addEventListener: (type: string, handler: (event: MouseEvent) => void) => {
						handlers.set(`${index}:${type}`, handler);
					},
				};
				seasonEls.push(seasonEl);
				return seasonEl;
			},
		};
		const seasonalFile = { path: "1403-S2.md" };
		const notesService = {
			valid: true,
			getPeriodicNoteFile: () => seasonalFile,
			getSeasonsWithNotes: () => [2],
			getSeasonalNoteFile: (_year: number, season: number) => (season === 2 ? seasonalFile : null),
			openOrCreateSeasonalNote: vi.fn(),
			deleteSeasonalNote: vi.fn(),
		};
		const renderer = new CalendarBodyRender(
			{ getJState: () => ({ jYearState: 1403, jMonthState: 1 }) } as never,
			DEFAULT_SETTING,
			() => {},
			{} as never,
		);

		renderer.renderSeasonalNotesRow(
			{ createDiv: () => seasonsRow } as never,
			notesService as never,
			"en",
		);
		handlers.get("0:contextmenu")?.({ preventDefault: vi.fn(), stopPropagation: vi.fn() } as never);
		expect(menuItems.every((item) => item.icon !== "trash")).toBe(true);

		menuItems.length = 0;
		handlers.get("1:contextmenu")?.({ preventDefault: vi.fn(), stopPropagation: vi.fn() } as never);

		expect(menuItems.at(-1)).toMatchObject({ title: "Delete", icon: "trash", warning: true });
		menuItems.at(-1)?.onClick?.();
		expect(notesService.deleteSeasonalNote).toHaveBeenCalledWith(1403, 2);
	});
});

describe("openNoteContextMenu", () => {
	it("marks the delete menu item as warning (red) with trash icon when onDelete is provided", () => {
		const onOpen = vi.fn();
		const onDelete = vi.fn();
		const event = {
			preventDefault: vi.fn(),
			stopPropagation: vi.fn(),
		} as unknown as MouseEvent;

		setLocal("en");
		openNoteContextMenu(event, onOpen, onDelete);

		expect(separatorCalls).toHaveBeenCalledTimes(1);
		const deleteItem = menuItems.at(-1);
		expect(deleteItem).toMatchObject({
			title: "Delete",
			icon: "trash",
			warning: true,
		});

		deleteItem?.onClick?.();
		expect(onDelete).toHaveBeenCalledTimes(1);
	});

	it("does not add a delete menu item when onDelete is omitted", () => {
		const event = {
			preventDefault: vi.fn(),
			stopPropagation: vi.fn(),
		} as unknown as MouseEvent;

		openNoteContextMenu(event, vi.fn());

		expect(separatorCalls).not.toHaveBeenCalled();
		expect(menuItems.every((item) => item.icon !== "trash")).toBe(true);
	});

	it("omits horizontal and vertical split options on mobile while preserving them on desktop", () => {
		const event = {
			preventDefault: vi.fn(),
			stopPropagation: vi.fn(),
		} as unknown as MouseEvent;
		setLocal("en");

		openNoteContextMenu(event, vi.fn(), vi.fn());
		expect(menuItems.map((item) => item.icon)).toEqual([
			"file-plus",
			"separator-horizontal",
			"separator-vertical",
			"trash",
		]);

		menuItems.length = 0;
		Platform.isMobile = true;
		try {
			openNoteContextMenu(event, vi.fn(), vi.fn());
			expect(menuItems.map((item) => item.icon)).toEqual(["file-plus", "trash"]);
		} finally {
			Platform.isMobile = false;
		}

		menuItems.length = 0;
		Platform.isMobileApp = true;
		try {
			openNoteContextMenu(event, vi.fn(), vi.fn());
			expect(menuItems.map((item) => item.icon)).toEqual(["file-plus", "trash"]);
		} finally {
			Platform.isMobileApp = false;
		}
	});
});

it.each([0, 1, 2])(
	"rejects replaced files and superseded aliases with %i saved profiles",
	(count) => {
		const { service, plugin, addFile } = createHarness({ askForDeleteNote: false });
		plugin.noteService = service;
		const first = profiles(plugin.setting)[0];
		const work = { id: "work", name: "Work", notes: { ...first.notes } };
		for (const kind of kinds)
			work.notes[`${kind}NotesPath`] = "Work/" + first.notes[`${kind}NotesPath`];
		if (count) Object.assign(plugin.setting, profilePatch([first, work].slice(0, count)));
		const owner = service.all.at(-1)!;
		const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() } as never;
		const onDelete = vi.fn();
		for (const target of [
			{ mode: "daily", jy: 1405, jm: 1, jd: 2 },
			{ mode: "weekly", weekYear: 1405, weekNumber: 1 },
		] as const) {
			const path = owner.pathFor(target);
			const file = addFile(path.replace("W01.md", "W1.md"));
			openNoteContextMenu(event, vi.fn(), onDelete, owner, target, file);
			const next = addFile(path);
			menuItems.at(-1)?.onClick?.();
			expect(onDelete).not.toHaveBeenCalled();
			openNoteContextMenu(event, vi.fn(), onDelete, owner, target, next);
			menuItems.at(-1)?.onClick?.();
			expect(onDelete).toHaveBeenCalledOnce();
			onDelete.mockClear();
		}
	},
);
