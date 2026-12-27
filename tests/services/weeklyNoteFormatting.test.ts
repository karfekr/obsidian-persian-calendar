import { CalendarDate } from "@internationalized/date";
import { deferred } from "../helpers/deferred";
import CommandRegistry from "src/services/CommandRegistry";
import { ProfileNotePicker } from "src/components/Profiles";
import { Setting } from "obsidian";
import { t } from "src/languages";
import type { App, TAbstractFile, EditorSuggestContext } from "obsidian";
import { TFile, TFolder } from "obsidian";
import { setAdapter } from "persian-holidays";
import { DEFAULT_SETTING } from "src/constants";
import { profiles, profilePatch, kinds } from "src/services/profiles";
import type PersianCalendarPlugin from "src/main";
import NotePathBuilder from "src/services/NotePathBuilder";
import NoteService from "src/services/NoteService";
import Placeholder from "src/services/Placeholder";
import SmartDateLinker from "src/services/SmartDateLinker";
import CalendarBodyRender from "src/templates/CalendarView/CalendarRenderer/CalendarBody";
import type CalendarNavigation from "src/templates/CalendarView/CalendarRenderer/CalendarNavigation";
import CalendarState from "src/templates/CalendarView/CalendarState";
import type { TWeekCalculationMode } from "src/types";
import { dashToJWeekDash } from "src/utils/dashUtils";
import { format } from "persian-date-engine";
import {
	getWeekStartCalculator,
	gregorianToCalendarDate,
	jalaliToCalendarDate,
} from "src/utils/dateUtils";
import { setDefaultEventAdapter } from "src/utils/eventUtils/eventAdapter";
import { toWeekFormat } from "src/utils/formatters";

const modes: TWeekCalculationMode[] = [
	"jalali-first-day-of-year",
	"jalali-first-week-start",
	"gregorian-first-day-of-year",
	"gregorian-first-week-start",
];

function harness(mode: TWeekCalculationMode, weeklyNotesPath = "Weekly/W[ww]") {
	const files = new Map<string, TAbstractFile>();
	const contents = new Map<string, string>();
	const addFile = (path: string, content = "") => {
		const file = Object.assign(new TFile(), {
			path,
			basename: path.split("/").pop()?.replace(/\.md$/, "") ?? "",
		});
		files.set(path, file);
		contents.set(path, content);
		return file;
	};
	const openFile = vi.fn().mockResolvedValue(undefined);
	const vault = {
		getAbstractFileByPath: (path: string) => files.get(path) ?? null,
		createFolder: vi.fn(async (path: string) => {
			const folder = Object.assign(new TFolder(), { path });
			files.set(path, folder);
			return folder;
		}),
		create: vi.fn(async (path: string, content: string) => {
			if (files.has(path)) throw new Error("File already exists");
			return addFile(path, content);
		}),
		read: async (file: TFile) => contents.get(file.path) ?? "",
		modify: vi.fn(async (file: TFile, content: string) => {
			contents.set(file.path, content);
		}),
	};
	const app = {
		vault,
		workspace: {
			getLeavesOfType: () => [],
			getActiveViewOfType: () => null,
			getActiveFile: () => null,
			getMostRecentLeaf: () => ({ openFile }),
		},
	} as unknown as App;
	const plugin = {
		app,
		setting: {
			...DEFAULT_SETTING,
			askForCreateNote: false,
			weekCalculation: mode,
			weeklyNotesPath,
			weeklyTemplatePath: "Templates/weekly.md",
		},
		refreshViews: vi.fn(),
	} as unknown as PersianCalendarPlugin;
	plugin.noteService = new NoteService(app, plugin);
	plugin.placeholder = new Placeholder(plugin);
	addFile("Templates/weekly.md", "Week: {{هفته یادداشت}}");
	return { plugin, vault, files, contents, addFile, openFile };
}

beforeAll(() => setAdapter(setDefaultEventAdapter()));

describe.each(modes)("weekly note formatting: %s", (mode) => {
	const year = mode.startsWith("jalali") ? 1403 : 2025;

	it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 52, 53])(
		"creates and reopens week %i using padded filenames, paths and template identifiers",
		async (week) => {
			const { plugin, vault, contents, openFile } = harness(mode);
			const digits = String(week).padStart(2, "0");
			const path = `Weekly/W${digits}/${year}-W${digits}.md`;
			await plugin.noteService.openOrCreateWeeklyNote(year, week);
			expect(vault.create).toHaveBeenCalledExactlyOnceWith(path, `Week: ${year}-W${digits}`);
			expect(vault.createFolder).toHaveBeenCalledWith(`Weekly/W${digits}`);
			expect(openFile).toHaveBeenCalledWith(expect.objectContaining({ path }), { active: true });
			expect(contents.get(path)).toBe(`Week: ${year}-W${digits}`);
			expect(plugin.noteService.getWeeksWithNotes(year)).toEqual([week]);
			await plugin.noteService.openOrCreateWeeklyNote(year, week);
			expect(vault.create).toHaveBeenCalledTimes(1);
			expect(vault.modify).not.toHaveBeenCalled();
		},
	);

	it("reuses unpadded existing notes and links without renaming or creating duplicates", async () => {
		const { plugin, vault, files, contents, addFile, openFile } = harness(mode);
		const path = `Weekly/W01/${year}-W1.md`;
		addFile(path, "Existing content");
		await plugin.noteService.openOrCreateWeeklyNote(year, 1);
		expect(vault.create).not.toHaveBeenCalled();
		expect(vault.modify).not.toHaveBeenCalled();
		expect(vault.createFolder).not.toHaveBeenCalled();
		expect(openFile).toHaveBeenCalledWith(expect.objectContaining({ path }), { active: true });
		expect(contents.get(path)).toBe("Existing content");
		expect(files.has(`Weekly/W01/${year}-W01.md`)).toBe(false);
		expect(plugin.noteService.getWeeksWithNotes(year)).toEqual([1]);
		expect(
			plugin.placeholder.processPlaceholders(files.get(path) as TFile, "{{هفته یادداشت}}"),
		).toBe(`${year}-W01`);
		const calculator = getWeekStartCalculator(mode);
		const start = calculator.getStartOfWeek(year, 1);
		const date = mode.endsWith("first-day-of-year")
			? mode.startsWith("jalali")
				? jalaliToCalendarDate(year, 1, 1)
				: gregorianToCalendarDate(year, 1, 1)
			: jalaliToCalendarDate(start.jy, start.jm, start.jd);
		const linker = new SmartDateLinker(plugin);
		expect(linker.formatSmartDate("این هفته", date)).toBe(`[[${path.slice(0, -3)}|این هفته]]`);
		expect(linker.formatSmartDate("این هفته", date, "fa", false)).toBe(`${year}-W01`);
	});

	it("prefers the padded note when both filenames already exist", async () => {
		const { plugin, addFile, openFile, vault } = harness(mode);
		addFile(`Weekly/W01/${year}-W1.md`, "Old");
		const padded = addFile(`Weekly/W01/${year}-W01.md`, "Padded");
		await plugin.noteService.openOrCreateWeeklyNote(year, 1);
		expect(openFile).toHaveBeenCalledWith(padded, { active: true });
		expect(vault.create).not.toHaveBeenCalled();
		expect(vault.modify).not.toHaveBeenCalled();
	});

	it("preserves custom literals, separators and explicit unpadded w tokens", async () => {
		const { plugin, vault } = harness(mode, "Custom/week-[w]/padded-[ww]");
		await plugin.noteService.openOrCreateWeeklyNote(year, 2);
		expect(vault.create).toHaveBeenCalledWith(
			`Custom/week-2/padded-02/${year}-W02.md`,
			`Week: ${year}-W02`,
		);
		expect(format("[week:]w[ / ]ww", { week: 2 })).toBe("week:2 / 02");
	});
});

it.each([
	["jalali-first-day-of-year", [1403, 12, 30], 1403, 1, "Journal/1402/Weekly/1403-W01.md"],
	["jalali-first-week-start", [1404, 1, 1], 1403, 52, "Journal/1403/Weekly/1403-W52.md"],
	["jalali-first-week-start", [1404, 1, 2], 1404, 1, "Journal/1404/Weekly/1404-W01.md"],
	["gregorian-first-day-of-year", [1403, 10, 11], 2024, 1, "Journal/1402/Weekly/2024-W01.md"],
	["gregorian-first-day-of-year", [1403, 10, 12], 2025, 1, "Journal/1403/Weekly/2025-W01.md"],
	["gregorian-first-week-start", [1403, 10, 12], 2024, 52, "Journal/1403/Weekly/2024-W52.md"],
	["gregorian-first-week-start", [1403, 10, 15], 2025, 1, "Journal/1403/Weekly/2025-W01.md"],
] as const)(
	"preserves year-boundary creation in %s on %j",
	async (mode, parts, year, week, path) => {
		const { plugin, vault } = harness(mode, DEFAULT_SETTING.weeklyNotesPath);
		const date = jalaliToCalendarDate(parts[0], parts[1], parts[2]);
		expect(getWeekStartCalculator(mode).getWeekNumber(date)).toEqual({
			jy: year,
			weekNumber: week,
		});
		await plugin.noteService.openOrCreateWeeklyNote(year, week);
		expect(vault.create).toHaveBeenCalledExactlyOnceWith(
			path,
			`Week: ${year}-W${String(week).padStart(2, "0")}`,
		);
		plugin.setting.dailyNotesPath = "[jYYYY]/W[ww]";
		if (mode === "jalali-first-day-of-year") {
			expect(
				new NotePathBuilder(plugin).buildDailyNotePath(parts[0], parts[1], parts[2]).filePath,
			).toBe("1403/W01/2025-03-20.md");
		}
	},
);

it("normalizes legacy week identifiers without changing separators or numeric week semantics", () => {
	for (const week of [1, 9, 10, 53]) {
		expect(toWeekFormat(1403, week, { separator: "/" })).toBe(
			`1403/W${String(week).padStart(2, "0")}`,
		);
		expect(dashToJWeekDash(`1403-W${week}`)).toBe(`1403-W${String(week).padStart(2, "0")}`);
	}
});

it.each(
	modes.flatMap((mode) => [
		{ mode, language: "fa" as const },
		{ mode, language: "en" as const },
	]),
)("renders unpadded calendar labels in $mode ($language)", ({ mode, language }) => {
	const { plugin } = harness(mode);
	plugin.setting.language = language;
	const state = new CalendarState({ jYear: 1404, jMonth: 1 });
	const labels: string[] = [];
	const node = {
		querySelector: () => null,
		setCssProps: () => {},
		setAttribute: vi.fn(),
		addClass: () => {},
		addEventListener: () => {},
		createDiv: (options: { cls: string; text?: string }) => {
			if (options.cls === "persian-calendar__week-number") labels.push(options.text ?? "");
			return node;
		},
	} as unknown as HTMLElement;
	const renderer = new CalendarBodyRender(
		state,
		plugin.setting,
		() => {},
		{} as CalendarNavigation,
	);
	renderer["renderWeekNumbers"](node, { jy: 1404, jm: 1 }, plugin.noteService);
	const expected = {
		fa: [
			["۱", "۲"],
			["۵۲", "۱"],
			["۱۲", "۱۳"],
			["۱۱", "۱۲"],
		],
		en: [
			["1", "2"],
			["52", "1"],
			["12", "13"],
			["11", "12"],
		],
	}[language];
	expect(labels.slice(0, 2)).toEqual(expected[modes.indexOf(mode)]);
	expect(labels.every((label) => !/^[0۰]/.test(label))).toBe(true);
});
function journals() {
	const h = harness(modes[0]);
	h.plugin.setting.dailyNoteFormat = "jYYYY-jMM-jDD";
	Object.assign(h.vault, {
		process: (file: TFile, update: (text: string) => string) =>
			h.vault.modify(file, update(h.contents.get(file.path) ?? "")),
	});
	const personal = profiles(h.plugin.setting)[0];
	const work = {
		id: "work",
		name: "Work",
		notes: {
			...personal.notes,
			dailyTemplatePath: "Templates/work.md",
		},
	};
	for (const k of kinds) work.notes[`${k}NotesPath`] = "Work/" + personal.notes[`${k}NotesPath`];
	Object.assign(h.plugin.setting, profilePatch([personal, work]));
	h.plugin.activeProfileId = "default";
	h.addFile("Templates/work.md", "Work {{note:jYYYY-jMM-jDD}} {+today}");
	return { ...h, service: h.plugin.noteService.all[1] };
}
const day = { mode: "daily", jy: 1405, jm: 9, jd: 1 } as const;
it("opens every type in another profile and resolves its own template without switching", async () => {
	const { plugin, service, contents, vault } = journals();
	for (const target of [
		day,
		{ mode: "weekly", weekYear: 1405, weekNumber: 1 },
		{ mode: "monthly", jy: 1405, jm: 9 },
		{ mode: "seasonal", jy: 1405, seasonNumber: 3 },
		{ mode: "yearly", jy: 1405 },
	] as const) {
		await service.open(target);
		const file = service.getPeriodicNoteFile(target)!;
		expect(file.path).toMatch(/^Work\//);
		expect(plugin.noteService.owner(file)).toMatchObject({ service, info: { type: target.mode } });
		expect(plugin.noteService.current.getPeriodicNoteFile(target)).toBeNull();
		await service.open(target);
	}
	expect(vault.create).toHaveBeenCalledTimes(5);
	expect(contents.get(service.pathFor(day))).toBe("Work 1405-09-01 {+today}");
	expect(plugin.activeProfileId).toBe("default");
});
it("uses global filenames for all five note types and refreshes cached profile services", () => {
	const { plugin, service } = journals();
	const initial = plugin.noteService.all;
	const targets = [
		day,
		{ mode: "weekly", weekYear: 1405, weekNumber: 1 },
		{ mode: "monthly", jy: 1405, jm: 9 },
		{ mode: "seasonal", jy: 1405, seasonNumber: 3 },
		{ mode: "yearly", jy: 1405 },
	] as const;
	for (const target of targets) {
		expect(initial[0].pathFor(target).split("/").pop()).toBe(
			service.pathFor(target).split("/").pop(),
		);
	}
	for (const patch of [
		{ dailyNoteFormat: "YYYY-MM-DD" },
		{ monthlyNoteNaming: "gregorian" },
		{ yearlyNoteNaming: "gregorian" },
		{ weekCalculation: "gregorian-first-week-start" },
	] as const) {
		const before = plugin.noteService.all;
		Object.assign(plugin.setting, patch);
		expect(before.every((item) => !item.valid)).toBe(true);
		const after = plugin.noteService.all;
		expect(after).not.toBe(before);
		for (const item of after) expect(item.setting).toMatchObject(patch);
	}
	const [personal, work] = plugin.noteService.all;
	expect(personal.pathFor(day).split("/").pop()).toBe("2026-11-22.md");
	expect(work.pathFor(day)).toBe("Work/" + personal.pathFor(day));
	expect(work.pathFor(targets[2])).toMatch(/2026-11\.md$/);
	expect(work.pathFor(targets[3])).toMatch(/1405-S3\.md$/);
	expect(work.pathFor(targets[4])).toMatch(/2026\.md$/);
	expect(work.pathFor({ mode: "weekly", weekYear: 2026, weekNumber: 1 })).toMatch(/2026-W01\.md$/);
});

it("creates a journal with its rendered properties and body in the initial write", async () => {
	const { service, vault, addFile } = journals();
	addFile("Templates/work.md", "---\ndate: {{note:jYYYY-jMM-jDD}}\n---\n\n# Journal");
	await service.open(day);
	expect(vault.create).toHaveBeenCalledExactlyOnceWith(
		service.pathFor(day),
		"---\ndate: 1405-09-01\n---\n\n# Journal",
	);
	expect(vault.modify).not.toHaveBeenCalled();
});

it("never templates another writer's file", async () => {
	const { service, vault, contents, addFile } = journals();
	vault.create.mockImplementationOnce(async (path) => {
		addFile(path, "winner");
		throw Error("exists");
	});
	await service.open(day);
	expect(contents.get(service.pathFor(day))).toBe("winner");
	expect(vault.modify).not.toHaveBeenCalled();
});
it("keeps the requested profile through switches and cancels a stale edit", async () => {
	const { plugin, service, contents, vault } = journals();
	plugin.activeProfileId = "work";
	const opening = plugin.noteService.current.open(day);
	plugin.activeProfileId = "default";
	await opening;
	expect(contents.get(service.pathFor(day))).toContain("Work");
	const next = service.open({ ...day, jd: 2 });
	Object.assign(plugin.setting, profilePatch([profiles(plugin.setting)[0]]));
	await next;
	expect(vault.create).toHaveBeenCalledTimes(1);
});
it("creates and reopens two independent daily notes for the same date", async () => {
	const { plugin, contents, vault, openFile, addFile } = journals();
	const list = profiles(plugin.setting);
	list[0].notes.dailyTemplatePath = "Templates/personal.md";
	addFile("Templates/personal.md", "Personal {{note:jYYYY-jMM-jDD}}");
	Object.assign(plugin.setting, profilePatch(list));
	const [personal, work] = plugin.noteService.all;

	await Promise.all([personal.open(day), work.open(day)]);
	const personalFile = personal.getPeriodicNoteFile(day);
	const workFile = work.getPeriodicNoteFile(day);
	expect(personalFile).not.toBeNull();
	expect(workFile).not.toBeNull();
	expect(personalFile?.path).not.toBe(workFile?.path);
	expect(contents.get(personal.pathFor(day))).toBe("Personal 1405-09-01");
	expect(contents.get(work.pathFor(day))).toBe("Work 1405-09-01 {+today}");
	expect(personal.getDailyNoteDate(workFile!)).toBeNull();
	expect(work.getDailyNoteDate(personalFile!)).toBeNull();
	await personal.open(day);
	await work.open(day);
	expect(vault.create).toHaveBeenCalledTimes(2);
	expect(openFile).toHaveBeenNthCalledWith(3, personalFile, { active: true });
	expect(openFile).toHaveBeenNthCalledWith(4, workFile, { active: true });
});

it.each([false, true])(
	"guards delayed template reads against profile edits (edit: %s)",
	async (edit) => {
		const { plugin, service, vault, contents, openFile } = journals();
		const started = deferred<void>();
		const release = deferred<string>();
		vi.spyOn(plugin.placeholder, "getTemplateContent").mockImplementationOnce(async () => {
			started.resolve();
			return release.promise;
		});
		plugin.activeProfileId = "work";
		const pending = service.open(day);
		await started.promise;
		plugin.activeProfileId = "default";
		if (edit) {
			const list = profiles(plugin.setting);
			list[1] = { ...list[1], notes: { ...list[1].notes, dailyNotesPath: "New/Daily" } };
			Object.assign(plugin.setting, profilePatch(list));
		}
		release.resolve("Work content");
		await pending;

		expect(vault.create).toHaveBeenCalledTimes(edit ? 0 : 1);
		expect(contents.get(service.pathFor(day))).toBe(edit ? undefined : "Work content");
		expect(openFile).toHaveBeenCalledTimes(edit ? 0 : 1);
		expect(contents.has(plugin.noteService.current.pathFor(day))).toBe(false);
	},
);

it("routes editor links through the source owner and preserves plain output", () => {
	const { plugin, service, addFile } = journals();
	const file = addFile(service.pathFor(day));
	const provider = new SmartDateLinker(plugin).toProvider();
	for (const query of ["امروز", "این هفته", "این ماه", "این فصل", "امسال"]) {
		const link = provider.onSelect(query, { file, query } as EditorSuggestContext);
		expect(link).toMatch(/^\[\[Work\//);
		expect(
			provider.onSelect(query, { file, query: "/" + query } as EditorSuggestContext),
		).not.toContain("[[");
	}
});
it("blocks ambiguous owners, template destinations, and file ancestors", () => {
	const { plugin, service, addFile } = journals();
	const file = addFile(service.pathFor(day));
	const list = profiles(plugin.setting);
	list[0].notes.yearlyTemplatePath = file.path;
	Object.assign(plugin.setting, profilePatch(list));
	expect(plugin.noteService.owner(file)).toBe("conflict");
	expect(plugin.noteService.all[1].getDailyNoteFile(day.jy, day.jm, day.jd)).toBeNull();
	expect(plugin.placeholder.processPlaceholders(file, "{{note:jYYYY}}")).toBe("{{note:jYYYY}}");
	list[0].notes = { ...list[1].notes };
	Object.assign(plugin.setting, profilePatch(list));
	expect(plugin.noteService.owner(file)).toBe("conflict");
	expect(plugin.noteService.current.available(day)).toBe(false);
	list[0].notes.dailyNotesPath = "Elsewhere";
	Object.assign(plugin.setting, profilePatch(list));
	addFile("Work");
	expect(plugin.noteService.all[1].available(day)).toBe(false);
});
it("does not overwrite an intervening edit during placeholder processing", async () => {
	const { plugin, service, vault, addFile } = journals();
	const file = addFile(service.pathFor(day), "{{note:jYYYY}}");
	const process = vi.fn((_file: TFile, update: (text: string) => string) => update("user edit"));
	Object.assign(vault, { process, getFileByPath: () => file });
	expect(await plugin.placeholder.insertPersianDate(file)).toBe(false);
	expect(process).toHaveReturnedWith("user edit");
});
it("reveals the legacy alias when the padded note is removed", async () => {
	const { plugin, service, addFile, files } = journals();
	const week = { mode: "weekly", weekYear: 1405, weekNumber: 1 } as const;
	const padded = service.pathFor(week);
	const legacy = addFile(padded.replace("W01.md", "W1.md"));
	const preferred = addFile(padded);
	expect(plugin.noteService.owner(legacy)).toBe("shadowed");
	expect(service.hasWeeklyAlias(week)).toBe(true);
	expect(service.getPeriodicNoteFile(week)).toBe(preferred);
	files.delete(padded);
	expect(service.getPeriodicNoteFile(week)).toBe(legacy);
	expect(plugin.noteService.owner(legacy)).toMatchObject({ service });
});
it("keeps command IDs stable and routes callbacks using selection at invocation", async () => {
	const { plugin, vault } = journals();
	const commands = new Map<
		string,
		{ callback?: () => Promise<void>; checkCallback?: (checking: boolean) => boolean | void }
	>();
	Object.assign(plugin, {
		addCommand: (cmd: {
			id: string;
			callback?: () => Promise<void>;
			checkCallback?: (checking: boolean) => boolean | void;
		}) => commands.set(cmd.id, cmd),
		removeCommand: (id: string) => commands.delete(id),
	});
	const registry = new CommandRegistry(plugin);
	registry.init();
	expect(commands.has("switch-calendar-profile")).toBe(false);
	plugin.activeProfileId = "work";
	for (const id of [
		"open-todays-daily-note",
		"open-tomorrow-daily-note",
		"open-yesterday-daily-note",
		"open-this-weeks-note",
		"open-current-seasonal-note",
		"open-current-months-note",
		"open-current-years-note",
	]) {
		const cmd = commands.get(id)!;
		if (cmd.checkCallback) {
			expect(cmd.checkCallback(true)).toBe(true);
			cmd.checkCallback(false);
			await new Promise((r) => setTimeout(r, 0));
		} else {
			await cmd.callback!();
		}
	}
	expect(vault.create).toHaveBeenCalledTimes(7);
	expect(vault.create.mock.calls.every(([path]) => path.startsWith("Work/"))).toBe(true);
	plugin.activeProfileId = "default";
	await commands.get("open-todays-daily-note")!.callback!();
	expect(vault.create.mock.calls.at(-1)?.[0]).not.toMatch(/^Work\//);
	registry.destroy();
	expect(commands.size).toBe(0);
});

it("gates periodic note commands per profile without unregistering shared commands and skips disabled operations", async () => {
	const { plugin, vault, files, addFile } = journals();
	const [personal, work] = profiles(plugin.setting);
	Object.assign(
		plugin.setting,
		profilePatch([
			{
				...personal,
				weeklyNotesEnabled: true,
				monthlyNotesEnabled: true,
				seasonalNotesEnabled: true,
				yearlyNotesEnabled: true,
			},
			{
				...work,
				weeklyNotesEnabled: false,
				monthlyNotesEnabled: false,
				seasonalNotesEnabled: true,
				yearlyNotesEnabled: false,
			},
		]),
	);
	const commands = new Map<
		string,
		{ callback?: () => Promise<void>; checkCallback?: (checking: boolean) => boolean | void }
	>();
	Object.assign(plugin, {
		addCommand: (cmd: {
			id: string;
			callback?: () => Promise<void>;
			checkCallback?: (checking: boolean) => boolean | void;
		}) => commands.set(cmd.id, cmd),
		removeCommand: (id: string) => commands.delete(id),
	});
	const registry = new CommandRegistry(plugin);
	registry.init();

	// In work profile: weekly, monthly, yearly commands report unavailable; daily & seasonal stay available
	plugin.activeProfileId = "work";
	expect(commands.get("open-this-weeks-note")?.checkCallback?.(true)).toBe(false);
	expect(commands.get("open-current-months-note")?.checkCallback?.(true)).toBe(false);
	expect(commands.get("open-current-years-note")?.checkCallback?.(true)).toBe(false);
	expect(commands.get("open-current-seasonal-note")?.checkCallback?.(true)).toBe(true);
	expect(commands.has("open-todays-daily-note")).toBe(true);

	// Invoking disabled commands creates nothing
	expect(commands.get("open-this-weeks-note")?.checkCallback?.(false)).toBe(false);
	expect(commands.get("open-current-months-note")?.checkCallback?.(false)).toBe(false);
	expect(commands.get("open-current-years-note")?.checkCallback?.(false)).toBe(false);
	await new Promise((r) => setTimeout(r, 0));
	expect(vault.create).not.toHaveBeenCalled();

	// Disabled existing notes are neither deleted nor owned, and stay intact in vault
	const workService = plugin.noteService.current;
	const existingWeekly = addFile(
		workService.pathFor({ mode: "weekly", weekYear: 1405, weekNumber: 1 }),
	);
	expect(workService.getWeeklyNoteFile(1405, 1)).toBeNull();
	expect(workService.getWeeksWithNotes(1405)).toEqual([]);
	expect(workService.available({ mode: "weekly", weekYear: 1405, weekNumber: 1 })).toBe(false);
	expect(plugin.noteService.owner(existingWeekly)).toBeNull();
	await workService.openOrCreateWeeklyNote(1405, 1);
	await workService.deleteWeeklyNote(1405, 1);
	expect(files.has(existingWeekly.path)).toBe(true);

	// SmartDateLinker hides disabled link suggestions and returns literal @keyword for links while keeping @/ plain dates
	const linker = new SmartDateLinker(plugin);
	const provider = linker.toProvider();
	const mockCtx = { file: addFile(workService.pathFor(day)) } as unknown as EditorSuggestContext;
	const linkSuggestions = provider.getSuggestions("", mockCtx);
	expect(linkSuggestions).toContain("امروز");
	expect(linkSuggestions).toContain("این فصل");
	expect(linkSuggestions).not.toContain("این هفته");
	expect(linkSuggestions).not.toContain("این ماه");
	expect(linkSuggestions).not.toContain("امسال");
	expect(provider.getSuggestions("/", mockCtx)).toContain("این هفته");
	expect(
		linker.formatSmartDate("این هفته", jalaliToCalendarDate(1405, 1, 1), "fa", true, workService),
	).toBe("@این هفته");
	expect(
		linker.formatSmartDate("این هفته", jalaliToCalendarDate(1405, 1, 1), "fa", false, workService),
	).not.toBe("@این هفته");

	// Switching to default profile immediately restores all shared commands without re-registering
	plugin.activeProfileId = "default";
	expect(commands.get("open-this-weeks-note")?.checkCallback?.(true)).toBe(true);
	expect(commands.get("open-current-months-note")?.checkCallback?.(true)).toBe(true);
	expect(commands.get("open-current-years-note")?.checkCallback?.(true)).toBe(true);
	expect(commands.get("open-current-seasonal-note")?.checkCallback?.(true)).toBe(true);

	registry.destroy();
});
it("offers Create and Open independently without changing selection", async () => {
	const { plugin, service, addFile, openFile } = journals();
	const workFile = addFile(service.pathFor(day));
	const labels: string[] = [];
	const callbacks: Array<() => void> = [];
	const button = {
		setButtonText(text: string) {
			labels.push(text);
			return this;
		},
		setDisabled() {
			return this;
		},
		onClick(cb: () => void) {
			callbacks.push(cb);
			return this;
		},
	};
	const methods = {
		setName() {
			return this;
		},
		setDesc() {
			return this;
		},
		addButton(fn: (b: typeof button) => void) {
			fn(button);
		},
	};
	const original = Object.getOwnPropertyDescriptors(Setting.prototype);
	Object.assign(Setting.prototype, methods);
	try {
		const picker = new ProfileNotePicker(plugin, day);
		Object.assign(picker, {
			modalEl: {},
			setTitle: vi.fn(),
			contentEl: {
				createEl: () => ({ focus: vi.fn(), addEventListener: vi.fn(), setAttribute: vi.fn() }),
			},
			close: vi.fn(),
		});
		picker.onOpen();
		expect(labels).toEqual([t("profiles.create"), t("profiles.openNote")]);
		callbacks[1]();
		expect(openFile).toHaveBeenCalledWith(workFile, { active: true });
		expect(plugin.activeProfileId).toBe("default");
	} finally {
		for (const key of Object.keys(methods)) Reflect.deleteProperty(Setting.prototype, key);
		Object.defineProperties(Setting.prototype, original);
	}
});
it("omits profiles where a periodic note type is disabled in ProfileNotePicker", () => {
	const { plugin } = journals();
	const [personal, work] = profiles(plugin.setting);
	Object.assign(
		plugin.setting,
		profilePatch([
			{ ...personal, weeklyNotesEnabled: true },
			{ ...work, weeklyNotesEnabled: false },
		]),
	);
	const names: string[] = [];
	const button = {
		setButtonText() {
			return this;
		},
		setDisabled() {
			return this;
		},
		onClick() {
			return this;
		},
	};
	const methods = {
		setName(name: string) {
			names.push(name);
			return this;
		},
		setDesc() {
			return this;
		},
		addButton(fn: (b: typeof button) => void) {
			fn(button);
		},
	};
	const original = Object.getOwnPropertyDescriptors(Setting.prototype);
	Object.assign(Setting.prototype, methods);
	try {
		const picker = new ProfileNotePicker(plugin, { mode: "weekly", weekYear: 1405, weekNumber: 1 });
		Object.assign(picker, {
			modalEl: {},
			setTitle: vi.fn(),
			contentEl: {
				createEl: () => ({ focus: vi.fn(), addEventListener: vi.fn(), setAttribute: vi.fn() }),
			},
			close: vi.fn(),
		});
		picker.onOpen();
		expect(names).toEqual([personal.name]);
	} finally {
		for (const key of Object.keys(methods)) Reflect.deleteProperty(Setting.prototype, key);
		Object.defineProperties(Setting.prototype, original);
	}
});
it("cancels creation when the plugin unloads during folder preparation", async () => {
	const { plugin, service, vault } = journals();
	const pending = service.open(day);
	plugin.noteService.stop();
	await pending;
	expect(vault.create).not.toHaveBeenCalled();
});

it("resolves both dynamic and fixed profile roots independently of the active profile", () => {
	const { plugin, addFile } = journals();
	const [personal, work] = profiles(plugin.setting);
	personal.notes.dailyNotesPath = "[jYYYY]/Personal/Daily";
	Object.assign(plugin.setting, profilePatch([personal, work]));
	const root = plugin.noteService;
	const [personalService, workService] = root.all;
	const personalFile = addFile(personalService.pathFor(day));
	const workFile = addFile(workService.pathFor(day));

	expect(root.owner(personalFile)).toMatchObject({
		service: personalService,
		info: { type: "daily" },
	});
	expect(root.owner(workFile)).toMatchObject({ service: workService, info: { type: "daily" } });
	plugin.activeProfileId = "work";
	expect(root.current).toBe(workService);
	expect(workService.resolvePath(personalFile.path)).toEqual(root.resolvePath(personalFile.path));
	expect(root.all).toBe(workService.all);
	expect(root.getPeriodicNoteInfo(personalFile)).toBeNull();
	expect(root.getPeriodicNoteInfo(workFile)).toMatchObject({ type: "daily" });
});

it("refreshes reserved profile templates and checks current vault event sources", () => {
	const { plugin, addFile } = journals();
	const root = plugin.noteService;
	const [personal, work] = profiles(plugin.setting);
	const file = addFile(root.all[1].pathFor(day));
	expect(root.owner(file)).toMatchObject({ service: root.all[1] });

	personal.notes.dailyTemplatePath = file.path;
	Object.assign(plugin.setting, profilePatch([personal, work]));
	expect(root.isTemplate(file.path)).toBe(true);
	expect(root.owner(file)).toBe("conflict");

	personal.notes.dailyTemplatePath = "Templates/personal.md";
	Object.assign(plugin.setting, profilePatch([personal, work]));
	expect(root.isTemplate(file.path)).toBe(false);
	expect(root.owner(file)).toMatchObject({ service: root.all[1] });

	plugin.setting.vaultEventSources = [
		{ id: "event-source", path: file.path, calendar: "jalali", enabled: true },
	];
	expect(root.owner(file)).toBe("conflict");
	plugin.setting.vaultEventSources = [];
	expect(root.owner(file)).toMatchObject({ service: root.all[1] });
});

describe.each([0, 1, 2])("placeholder writes with %i saved profiles", (count) => {
	it.each(["edit", "rename", "replace", "stop", "template", "stable", "read failure"])(
		"%s during read",
		async (scenario) => {
			const { plugin, vault, files, addFile, contents } = journals();
			if (!count) delete plugin.setting.profiles;
			if (count === 1) Object.assign(plugin.setting, profilePatch([profiles(plugin.setting)[0]]));
			const path = "Scratch.md";
			const original = "{{note:jYYYY}}";
			const file = addFile(path, original);
			const read = deferred<string>();
			vault.read = () => read.promise;
			Object.assign(vault, { getFileByPath: (key: string) => files.get(key) });
			vi.spyOn(plugin.placeholder, "processPlaceholders").mockReturnValue("expanded");
			const pending = plugin.placeholder.insertPersianDate(file, true);
			if (scenario === "edit") contents.set(path, "new input");
			if (scenario === "rename") file.path = "Moved.md";
			if (scenario === "replace") addFile(path, "replacement");
			if (scenario === "stop") plugin.noteService.stop();
			if (scenario === "template") {
				plugin.setting.weeklyTemplatePath = path;
				if (count) Object.assign(plugin.setting, profilePatch(profiles(plugin.setting)));
			}
			if (scenario === "read failure") read.reject(Error("read"));
			else read.resolve(original);
			expect(await pending).toBe(scenario === "stable");
			expect(contents.get(path)).toBe(
				scenario === "edit"
					? "new input"
					: scenario === "replace"
						? "replacement"
						: scenario === "stable"
							? "expanded"
							: original,
			);
		},
	);
});

it("keeps Gregorian monthly smart link targets across first profile save", () => {
	const { plugin } = harness(modes[0]);
	plugin.setting.monthlyNoteNaming = "gregorian";
	const linker = new SmartDateLinker(plugin);
	const date = new CalendarDate(2026, 3, 21);
	expect(linker.formatSmartDate("این ماه", date)).toBe("[[1405-01|این ماه]]");
	Object.assign(plugin.setting, profilePatch(profiles(plugin.setting)));
	expect(linker.formatSmartDate("این ماه", date)).toBe("[[Journal/1405/Monthly/2026-03|این ماه]]");
});
