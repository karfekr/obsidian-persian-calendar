/// <reference types="node" />
import { parseDate } from "@internationalized/date";
import { getWeekStartCalculator, gregorianToJalali } from "src/utils/dateUtils";
import * as notices from "src/components/Notice";
import { EventEmitter } from "node:events";
import { TFile, TFolder } from "obsidian";
import { DEFAULT_SETTING } from "src/constants";
import { profiles, profilePatch, kinds } from "src/services/profiles";
import PersianCalendarPlugin from "src/main";
import CalendarView from "src/templates/CalendarView";
import EventManager from "src/services/EventManager";
import NoteService from "src/services/NoteService";
import PeriodicNoteLinker from "src/services/PeriodicNoteLinker";
import { compareTimelineNotes, periodStartDate } from "src/templates/DailyNotesTimeline/model";
import { createSettingChangeHandler } from "src/templates/Setting/settingEffects";
import type { TSetting, TWeekCalculationMode } from "src/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Properties = Record<string, unknown>;
const auto = (...types: string[]) => ({ "pc-auto-link": types });
const flush = () => vi.runAllTimersAsync();

function harness(settings: Partial<TSetting> = {}) {
	const files = new Map<string, TFile>();
	const properties = new Map<TFile, Properties>();
	const cached = new Map<TFile, Properties>();
	const vault = Object.assign(new EventEmitter(), {
		getFileByPath: (path: string) => files.get(path) ?? null,
		getAbstractFileByPath: (path: string) => files.get(path) ?? null,
		getMarkdownFiles: () => [...files.values()].filter((f) => f.path.endsWith(".md")),
	});
	const metadataCache = Object.assign(new EventEmitter(), {
		getFileCache: (file: TFile) => ({ frontmatter: cached.get(file) }),
		getFirstLinkpathDest: (linkpath: string) =>
			files.get(linkpath + ".md") ??
			[...files.values()].find((file) => file.basename === linkpath) ??
			null,
		fileToLinktext: vi.fn((file: TFile, _sourcePath: string, omitExtension: boolean) => {
			expect(omitExtension).toBe(true);
			return [...files.values()].filter((other) => other.basename === file.basename).length > 1
				? file.path.slice(0, -3)
				: file.basename;
		}),
	});
	const index = (file: TFile) => {
		cached.set(file, structuredClone(properties.get(file) ?? {}));
		metadataCache.emit("changed", file, "", metadataCache.getFileCache(file));
	};
	const committed = vi.fn();
	const write = async (file: TFile, update: (fm: Properties) => void) => {
		const fm = properties.get(file);
		if (!fm) throw new Error("Missing file");
		update(fm);
		committed(file);
		index(file);
	};
	const processFrontMatter = vi.fn(write);
	const refreshViews = vi.fn(),
		refreshCalendarViews = vi.fn(),
		onLayoutReady = vi.fn<(callback: () => void) => void>();
	const plugin = {
		setting: {
			...DEFAULT_SETTING,
			dailyNoteFormat: "jYYYY-jMM-jDD",
			dailyNotesPath: "D",
			weeklyNotesPath: "W",
			monthlyNotesPath: "M",
			yearlyNotesPath: "Y",
			...settings,
		},
		app: {
			vault,
			metadataCache,
			fileManager: { processFrontMatter },
			workspace: { onLayoutReady },
		},
		vaultEventService: {
			isRelevantFile: () => false,
			moveSources: () => false,
			refresh: async () => {},
		},
		registerEvent: vi.fn(),
		refreshCalendarViews,
		refreshViews,
		saveSetting: vi.fn().mockResolvedValue(undefined),
	} as unknown as PersianCalendarPlugin;
	plugin.noteService = new NoteService(plugin.app, plugin);
	plugin.periodicLinks = new PeriodicNoteLinker(plugin);
	new EventManager(plugin).registerEvents();

	const add = (path: string, fm: Properties = {}) => {
		const file = Object.assign(new TFile(), {
			path,
			basename: path.split("/").pop()?.slice(0, -3),
		});
		files.set(path, file);
		properties.set(file, fm);
		cached.set(file, structuredClone(fm));
		return file;
	};
	const rename = (file: TFile, path: string) => {
		const old = file.path;
		files.delete(old);
		file.path = path;
		file.basename =
			path
				.split("/")
				.pop()
				?.replace(/\.[^.]+$/, "") ?? "";
		files.set(path, file);
		vault.emit("rename", file, old);
	};
	const remove = (file: TFile) => {
		files.delete(file.path);
		vault.emit("delete", file);
	};
	const links = (file: TFile) => properties.get(file)?.["pc-links"];
	return {
		refreshViews,
		refreshCalendarViews,
		onLayoutReady,
		add,
		rename,
		remove,
		links,
		index,
		cached,
		vault,
		properties,
		metadataCache,
		processFrontMatter,
		write,
		committed,
		plugin,
	};
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal("window", globalThis);
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("automatic periodic note links", () => {
	it.each<[TWeekCalculationMode, string]>([
		["jalali-first-day-of-year", "1404-W01"],
		["jalali-first-week-start", "1403-W52"],
		["gregorian-first-day-of-year", "2025-W12"],
		["gregorian-first-week-start", "2025-W11"],
	])("reconciles both sides of Nowruz using %s", async (weekCalculation, week) => {
		const h = harness({ weekCalculation });
		const parent = h.add(`W/${week}.md`, auto("daily", "monthly", "weekly", "daily"));
		const esfand = h.add("M/1403-12.md", auto("weekly", "daily"));
		const farvardin = h.add("M/1404-01.md", auto("weekly", "daily"));
		const oldYear = h.add("Y/1403.md", auto("seasonal", "monthly", "weekly", "daily"));
		const newYear = h.add("Y/1404.md", auto("seasonal", "monthly", "weekly", "daily"));
		for (const date of ["1404-01-02", "1403-12-30", "1403-12-24", "1404-01-01", "1403-12-25"]) {
			h.add(`D/${date}.md`);
		}
		h.add("D/1403-12-31.md"); // The last day of this leap year is Esfand 30.
		const winter = h.add("Journal/1403/Seasonal/1403-S4.md", auto("daily", "weekly", "monthly"));
		const spring = h.add("Journal/1404/Seasonal/1404-S1.md", auto("daily", "weekly", "monthly"));
		h.plugin.periodicLinks.filesChanged();
		await flush();
		expect(h.links(parent)).toEqual(["[[1403-12-25]]", "[[1403-12-30]]", "[[1404-01-01]]"]);
		expect(h.links(esfand)).toEqual([
			"[[1403-12-24]]",
			"[[1403-12-25]]",
			`[[${week}]]`,
			"[[1403-12-30]]",
		]);
		expect(h.links(farvardin)).toEqual([`[[${week}]]`, "[[1404-01-01]]", "[[1404-01-02]]"]);
		expect(h.links(winter)).toEqual(["[[1403-12]]", ...(h.links(esfand) as string[])]);
		expect(h.links(spring)).toEqual([
			`[[${week}]]`,
			"[[1404-01-01]]",
			"[[1404-01]]",
			"[[1404-01-02]]",
		]);
		expect(h.links(oldYear)).toEqual(["[[1403-S4]]", ...(h.links(winter) as string[])]);
		expect(h.links(newYear)).toEqual([
			`[[${week}]]`,
			"[[1404-01-01]]",
			"[[1404-S1]]",
			"[[1404-01]]",
			"[[1404-01-02]]",
		]);
		expect(h.committed).toHaveBeenCalledTimes(7);
	});

	it("links a week across two seasons in the same year without mixing their days or months", async () => {
		const h = harness({
			weekCalculation: "gregorian-first-day-of-year",
			seasonalNotesPath: "Seasons/[jYYYY]/[jQQ]",
			seasonalNotesEnabled: true,
		});
		const summer = h.add(
			"Seasons/1404/02/1404-S2.md",
			auto("daily", "weekly", "monthly", "seasonal"),
		);
		const autumn = h.add("Seasons/1404/03/1404-S3.md", auto("daily", "weekly", "monthly"));
		const year = h.add("Y/1404.md", auto("seasonal"));
		h.add("M/1404-06.md");
		h.add("M/1404-07.md");
		h.add("D/1404-06-31.md");
		h.add("D/1404-07-01.md");
		h.add("W/2025-W39.md");
		h.add("W/2025-W40.md");
		h.add("Archive/1404-S4.md");
		h.plugin.periodicLinks.filesChanged();
		await flush();
		expect(h.links(summer)).toEqual(["[[1404-06]]", "[[2025-W39]]", "[[1404-06-31]]"]);
		expect(h.links(autumn)).toEqual([
			"[[2025-W39]]",
			"[[1404-07-01]]",
			"[[1404-07]]",
			"[[2025-W40]]",
		]);
		expect(h.links(year)).toEqual(["[[1404-S2]]", "[[1404-S3]]"]);
	});

	it("updates yearly links when seasonal notes or their configured path change", async () => {
		const h = harness({ seasonalNotesPath: "S" });
		const year = h.add("Y/1405.md", auto("seasonal"));
		const spring = h.add("S/1405-S1.md");
		h.vault.emit("create", spring);
		await flush();
		expect(h.links(year)).toEqual(["[[1405-S1]]"]);
		h.rename(spring, "New/1405-S1.md");
		await flush();
		expect(h.links(year)).toEqual([]);
		const change = createSettingChangeHandler(h.plugin, vi.fn());
		await change("seasonalNotesPath", "New");
		await flush();
		expect(h.links(year)).toEqual(["[[1405-S1]]"]);
		h.remove(spring);
		await flush();
		expect(h.links(year)).toEqual([]);
	});

	it("uses configured dynamic folders, Gregorian labels and source-relative disambiguation", async () => {
		const h = harness({
			dailyNotesPath: "Journal/[jYYYY]/Daily",
			dailyNoteFormat: "YYYY-MM-DD",
			monthlyNoteNaming: "gregorian",
			yearlyNoteNaming: "gregorian",
		});
		const parent = h.add("Y/2026.md", auto("daily", "monthly"));
		h.add("M/2026-11.md");
		h.add("Journal/1405/Daily/2026-11-24.md");
		const namesake = h.add("Archive/2026-11-24.md");
		h.add("Journal/1404/Daily/2026-11-23.md");
		h.plugin.periodicLinks.filesChanged();
		await flush();
		expect(h.links(parent)).toEqual(["[[2026-11]]", "[[Journal/1405/Daily/2026-11-24]]"]);
		expect(h.metadataCache.fileToLinktext).toHaveBeenCalledWith(
			expect.anything(),
			parent.path,
			true,
		);
		h.remove(namesake);
		await flush();
		expect(h.links(parent)).toEqual(["[[2026-11]]", "[[2026-11-24]]"]);
	});

	it("rechecks disambiguation once Obsidian finishes indexing a new namesake", async () => {
		const h = harness();
		const parent = h.add("M/1405-09.md", auto("daily"));
		const target = h.add("D/1405-09-01.md");
		h.plugin.periodicLinks.filesChanged();
		await flush();
		h.metadataCache.fileToLinktext.mockReturnValueOnce(target.basename);
		h.vault.emit("create", h.add("Archive/1405-09-01.md"));
		await flush();
		expect(h.links(parent)).toEqual(["[[1405-09-01]]"]);
		h.metadataCache.emit("resolved");
		await flush();
		expect(h.links(parent)).toEqual([`[[${target.path.slice(0, -3)}]]`]);
		h.metadataCache.emit("resolved");
		await flush();
		expect(h.committed).toHaveBeenCalledTimes(2);
	});

	it("tracks creation, moves between periods, deletion, folder moves and late indexing", async () => {
		const h = harness();
		const azar = h.add("M/1405-09.md", auto("daily"));
		const dey = h.add("M/1405-10.md", auto("daily"));
		h.cached.delete(azar);
		h.plugin.periodicLinks.filesChanged();
		await flush();
		expect(h.links(azar)).toBeUndefined();
		expect(h.links(dey)).toEqual([]);
		h.index(azar);
		const day = h.add("D/1405-09-05.md");
		h.vault.emit("create", day);
		await flush();
		expect(h.links(azar)).toEqual(["[[1405-09-05]]"]);
		h.rename(day, "D/1405-10-01.md");
		await flush();
		expect(h.links(azar)).toEqual([]);
		expect(h.links(dey)).toEqual(["[[1405-10-01]]"]);
		h.rename(dey, "Archive/1405-10.md");
		await flush();
		expect(h.links(dey)).toBeUndefined();
		h.rename(dey, "M/1405-10.md");
		await flush();
		expect(h.links(dey)).toEqual(["[[1405-10-01]]"]);
		h.remove(day);
		await flush();
		expect(h.links(dey)).toEqual([]);
		h.add("D/1405-10-02.md");
		h.vault.emit("rename", Object.assign(new TFolder(), { path: "D" }), "Old");
		await flush();
		expect(h.links(dey)).toEqual(["[[1405-10-02]]"]);
	});

	it("uses one weekly link per identity and falls back to the existing legacy filename", async () => {
		const h = harness();
		const month = h.add("M/1405-01.md", auto("weekly"));
		h.add("W/1405-W1.md");
		const canonical = h.add("W/1405-W01.md");
		h.plugin.periodicLinks.filesChanged();
		await flush();
		expect(h.links(month)).toEqual(["[[1405-W01]]"]);
		h.remove(canonical);
		await flush();
		expect(h.links(month)).toEqual(["[[1405-W1]]"]);
	});

	it("keeps valid relationships when a different note type has an unusable folder token", async () => {
		const h = harness({ monthlyNotesPath: "M/[ww]" });
		const year = h.add("Y/1405.md", auto("daily"));
		h.add("D/1405-09-01.md");
		h.add("M/01/1405-01.md");
		h.plugin.periodicLinks.filesChanged();
		await flush();
		expect(h.links(year)).toEqual(["[[1405-09-01]]"]);
	});

	it("updates only the managed property, handles opt-out offline and ignores feedback", async () => {
		const h = harness();
		const extra = { aliases: ["آذر"], custom: { priority: 2 } };
		const fm: Properties = {
			...extra,
			...auto("daily", "daily"),
			"pc-links": ["[[old]]", "[[old]]"],
		};
		const parent = h.add("M/1405-09.md", fm);
		const orphan = h.add("Y/1404.md", { ...extra, "pc-links": ["[[stale]]"] });
		const day = h.add("D/1405-09-01.md", auto("monthly"));
		h.plugin.periodicLinks.filesChanged();
		await flush();
		expect(h.properties.get(orphan)).toEqual(extra);
		expect(h.links(parent)).toEqual(["[[1405-09-01]]"]);
		expect(h.links(day)).toBeUndefined();
		h.index(parent);
		h.plugin.periodicLinks.filesChanged();
		await flush();
		expect(h.processFrontMatter).toHaveBeenCalledTimes(2);
		fm["pc-auto-link"] = ["weekly", "yearly", null, "unknown"];
		h.index(parent);
		await flush();
		expect(h.links(parent)).toEqual([]);
		delete fm["pc-auto-link"];
		h.index(parent);
		await flush();
		expect(fm).toEqual(extra);
		h.vault.emit("create", h.add("D/1405-09-02.md"));
		await flush();
		expect(h.processFrontMatter).toHaveBeenCalledTimes(4);
	});

	it("handles malformed selections and repairs manual edits to the managed list", async () => {
		const h = harness();
		const fm: Properties = { "pc-auto-link": "daily", "pc-links": "[[stale]]" };
		const parent = h.add("M/1405-09.md", fm);
		h.add("D/1405-09-01.md");
		h.plugin.periodicLinks.filesChanged();
		await flush();
		expect(fm).toEqual({ "pc-auto-link": "daily" });
		fm["pc-auto-link"] = [];
		h.index(parent);
		await flush();
		expect(h.links(parent)).toEqual([]);
		fm["pc-auto-link"] = ["daily"];
		h.index(parent);
		await flush();
		fm["pc-links"] = ["[[wrong]]", "[[wrong]]"];
		h.index(parent);
		await flush();
		expect(h.links(parent)).toEqual(["[[1405-09-01]]"]);
	});

	it("honors live opt-outs and skips disk writes when the metadata cache lags", async () => {
		const h = harness();
		const live: Properties = auto("daily");
		h.add("M/1405-09.md", live);
		live["pc-links"] = [];
		h.plugin.periodicLinks.filesChanged();
		await flush();
		expect(h.committed).not.toHaveBeenCalled();
		h.vault.emit("create", h.add("D/1405-09-01.md"));
		delete live["pc-auto-link"];
		await flush();
		expect(live).toEqual({});
		expect(h.committed).toHaveBeenCalledOnce();
	});

	it("recovers from one failed write and rechecks changes arriving during another write", async () => {
		const h = harness();
		const one = h.add("M/1405-01.md", auto("daily"));
		const two = h.add("M/1405-02.md", auto("daily"));
		const error = vi.fn();
		vi.stubGlobal("reportError", error);
		h.processFrontMatter.mockRejectedValueOnce(new Error("write failed"));
		h.processFrontMatter.mockImplementationOnce(async (file, update) => {
			await h.write(file, update);
			h.vault.emit("create", h.add("D/1405-02-03.md"));
		});
		h.plugin.periodicLinks.filesChanged();
		await flush();
		expect(error).toHaveBeenCalledOnce();
		expect(h.links(one)).toEqual([]);
		expect(h.links(two)).toEqual(["[[1405-02-03]]"]);
	});

	it("follows updated note paths and cancels queued work on unload", async () => {
		const h = harness();
		const parent = h.add("Y/1405.md", auto("daily"));
		h.add("Other/1405-09-03.md");
		h.plugin.periodicLinks.filesChanged();
		await flush();
		const change = createSettingChangeHandler(h.plugin, vi.fn());
		await change("dailyNotesPath", "Other");
		await flush();
		expect(h.links(parent)).toEqual(["[[1405-09-03]]"]);
		h.remove(parent);
		const another = h.add("Y/1404.md", auto("daily"));
		h.vault.emit("create", another);
		h.plugin.periodicLinks.stop();
		await flush();
		expect(h.links(another)).toBeUndefined();
	});
});

it("isolates namesakes, reuses the index and preserves detached managed parents", async () => {
	const h = harness();
	const personal = profiles(h.plugin.setting)[0];
	const work = { id: "work", name: "Work", notes: { ...personal.notes } };
	for (const k of kinds) work.notes[`${k}NotesPath`] = "Work/" + personal.notes[`${k}NotesPath`];
	Object.assign(h.plugin.setting, profilePatch([personal, work]));
	const scan = vi.spyOn(h.vault, "getMarkdownFiles");
	const a = h.add("M/1405-09.md", auto("daily"));
	const b = h.add("Work/M/1405-09.md", auto("daily"));
	const child = h.add("Work/D/1405-09-01.md");
	h.add("D/1405-09-01.md");
	h.plugin.periodicLinks.filesChanged();
	await flush();
	expect(h.links(a)).toEqual(["[[D/1405-09-01]]"]);
	expect(h.links(b)).toEqual(["[[Work/D/1405-09-01]]"]);
	h.plugin.activeProfileId = "work";
	expect(h.plugin.periodicLinks.dailyNotes().map((x) => x.file)).toEqual([child]);
	h.plugin.activeProfileId = "default";
	h.rename(child, "Work/D/1405-09-02.md");
	await flush();
	expect(h.links(b)).toEqual(["[[1405-09-02]]"]);
	expect(scan).toHaveBeenCalledTimes(1);
	h.rename(a, "Archive/1405-09.md");
	await flush();
	expect(h.links(a)).toEqual(["[[1405-09-01]]"]);
	Object.assign(h.plugin.setting, profilePatch([personal]));
	h.plugin.periodicLinks.filesChanged();
	await flush();
	expect(h.links(b)).toEqual(["[[1405-09-02]]"]);
});
it("aborts a delayed managed write when configuration detaches the parent", async () => {
	const h = harness();
	const [personal] = profiles(h.plugin.setting);
	Object.assign(h.plugin.setting, profilePatch([personal]));
	const parent = h.add("M/1405-09.md", { ...auto("daily"), "pc-links": ["[[keep]]"] });
	h.add("D/1405-09-01.md");
	h.processFrontMatter.mockImplementationOnce(async (file, update) => {
		personal.notes.monthlyNotesPath = "Elsewhere";
		Object.assign(h.plugin.setting, profilePatch([personal]));
		h.plugin.periodicLinks.filesChanged();
		await h.write(file, update);
	});
	h.plugin.periodicLinks.filesChanged();
	await flush();
	expect(h.processFrontMatter).toHaveBeenCalledTimes(1);
	expect(h.committed).not.toHaveBeenCalled();
	expect(h.links(parent)).toEqual(["[[keep]]"]);
});
it("protects a detached child link when its naming pattern changes", async () => {
	const h = harness();
	const [personal] = profiles(h.plugin.setting);
	Object.assign(h.plugin.setting, profilePatch([personal]));
	const parent = h.add("M/1405-09.md", auto("daily"));
	const child = h.add("D/1405-09-01.md");
	Object.assign(h.metadataCache, {
		getFirstLinkpathDest: (path: string) => (path === child.basename ? child : null),
	});
	h.plugin.periodicLinks.filesChanged();
	await flush();
	expect(h.links(parent)).toEqual(["[[1405-09-01]]"]);
	const change = createSettingChangeHandler(h.plugin, vi.fn());
	await change("dailyNoteFormat", "[new-]jYYYY-jMM-jDD");
	await flush();
	expect(h.plugin.periodicLinks.dailyNotes()).toEqual([]);
	expect(h.links(parent)).toEqual(["[[1405-09-01]]"]);
});

it("returns all five periodic note types for the active profile without duplicate weekly aliases", () => {
	const refreshTimeline = vi.fn();
	const h = harness({ seasonalNotesPath: "S" });
	h.plugin.refreshTimeline = refreshTimeline;
	const personal = profiles(h.plugin.setting)[0];
	const work = { id: "work", name: "Work", notes: { ...personal.notes } };
	for (const k of kinds) work.notes[`${k}NotesPath`] = "Work/" + personal.notes[`${k}NotesPath`];
	Object.assign(h.plugin.setting, profilePatch([personal, work]));

	const yearly = h.add("Y/1405.md");
	const seasonal = h.add("S/1405-S1.md");
	const monthly = h.add("M/1405-01.md");
	const weeklyPadded = h.add("W/1405-W01.md");
	h.add("W/1405-W1.md"); // legacy alias shadowed by padded week file
	const weeklyLegacyOnly = h.add("W/1405-W2.md");
	const daily = h.add("D/1405-01-01.md");
	const workMonthly = h.add("Work/M/1405-01.md");
	h.add("Notes/Random.md");
	h.plugin.periodicLinks.filesChanged();

	const activeNotes = h.plugin.periodicLinks.periodicNotes();
	expect(
		activeNotes.map((entry) => entry.file).sort((a, b) => a.path.localeCompare(b.path)),
	).toEqual(
		[daily, monthly, seasonal, weeklyPadded, weeklyLegacyOnly, yearly].sort((a, b) =>
			a.path.localeCompare(b.path),
		),
	);

	// Updating on rename, create, delete, and metadata change for non-daily periodic notes
	h.rename(monthly, "M/1405-02.md");
	expect(
		h.plugin.periodicLinks.periodicNotes().find((entry) => entry.file === monthly)?.info,
	).toEqual({ type: "monthly", jy: 1405, jm: 2 });
	expect(refreshTimeline).toHaveBeenCalled();

	refreshTimeline.mockClear();
	h.index(seasonal);
	expect(refreshTimeline).toHaveBeenCalled();

	const addedYearly = h.add("Y/1406.md");
	h.plugin.periodicLinks.filesChanged(addedYearly);
	expect(h.plugin.periodicLinks.periodicNotes().some((entry) => entry.file === addedYearly)).toBe(
		true,
	);

	h.remove(weeklyPadded);
	expect(h.plugin.periodicLinks.periodicNotes().map((entry) => entry.file.path)).toContain(
		"W/1405-W1.md",
	);

	h.plugin.activeProfileId = "work";
	expect(h.plugin.periodicLinks.periodicNotes().map((entry) => entry.file)).toEqual([workMonthly]);
});

it("filters, orders, and updates mixed-calendar periodic notes across naming changes and profiles", async () => {
	const h = harness({
		seasonalNotesPath: "S",
		yearlyNoteNaming: "gregorian",
		monthlyNoteNaming: "jalali",
		weekCalculation: "gregorian-first-day-of-year",
		dailyNoteFormat: "jYYYY-jMM-jDD",
	});
	const personal = profiles(h.plugin.setting)[0];
	const work = { id: "work", name: "Work", notes: { ...personal.notes } };
	for (const k of kinds) work.notes[`${k}NotesPath`] = "Work/" + personal.notes[`${k}NotesPath`];
	Object.assign(h.plugin.setting, profilePatch([personal, work]));

	// Both conventions in the same folders for active profile
	h.add("Y/2026.md");
	h.add("Y/1405.md");
	h.add("S/1405-S1.md");
	h.add("M/1405-01.md");
	h.add("M/2026-03.md");
	h.add("M/1404-10.md");
	h.add("M/2025-12.md");
	h.add("W/2026-W01.md"); // starts 2025-12-27 -> 1404-10-06
	h.add("W/1404-W40.md");
	h.add("D/1404-10-05.md");
	h.add("D/1404-10-06.md");
	h.add("D/1405-01-01.md");

	// Work profile notes (must stay isolated from active default profile)
	h.add("Work/Y/2026.md");
	h.add("Work/Y/1405.md");
	h.add("Work/M/1405-01.md");
	h.add("Work/M/2026-03.md");
	h.plugin.periodicLinks.filesChanged();

	const sortedPaths = (oldestFirst: boolean) =>
		h.plugin.periodicLinks
			.periodicNotes()
			.map(({ file, info }) => ({ path: file.path, info, date: periodStartDate(info) }))
			.sort((a, b) => compareTimelineNotes(a, b, oldestFirst))
			.map((entry) => entry.path);

	const ascending = sortedPaths(true);
	expect(ascending).toEqual([
		"M/1404-10.md",
		"D/1404-10-05.md",
		"W/2026-W01.md",
		"D/1404-10-06.md",
		"Y/2026.md",
		"S/1405-S1.md",
		"M/1405-01.md",
		"D/1405-01-01.md",
	]);
	expect(sortedPaths(false)).toEqual([...ascending].reverse());

	// Profile isolation
	h.plugin.activeProfileId = "work";
	expect(
		h.plugin.periodicLinks
			.periodicNotes()
			.map((entry) => entry.file.path)
			.sort(),
	).toEqual(["Work/M/1405-01.md", "Work/Y/2026.md"]);
	h.plugin.activeProfileId = "default";

	// Switching naming conventions updates eligible notes without deleting or renaming files
	const change = createSettingChangeHandler(h.plugin, vi.fn());
	await change("yearlyNoteNaming", "jalali");
	await change("monthlyNoteNaming", "gregorian");
	await change("weekCalculation", "jalali-first-day-of-year");

	const switched = h.plugin.periodicLinks
		.periodicNotes()
		.map((entry) => entry.file.path)
		.sort();
	expect(switched).toEqual([
		"D/1404-10-05.md",
		"D/1404-10-06.md",
		"D/1405-01-01.md",
		"M/2025-12.md",
		"M/2026-03.md",
		"S/1405-S1.md",
		"W/1404-W40.md",
		"Y/1405.md",
	]);
	expect(h.vault.getFileByPath("Y/2026.md")).not.toBeNull();
	expect(h.vault.getFileByPath("M/1405-01.md")).not.toBeNull();
	expect(h.vault.getFileByPath("W/2026-W01.md")).not.toBeNull();

	// Work profile reflects the same updated naming conventions while staying isolated
	h.plugin.activeProfileId = "work";
	expect(
		h.plugin.periodicLinks
			.periodicNotes()
			.map((entry) => entry.file.path)
			.sort(),
	).toEqual(["Work/M/2026-03.md", "Work/Y/1405.md"]);
});

it("explains a reserved path once, preserves references and resumes after removal", async () => {
	const h = harness();
	const personal = profiles(h.plugin.setting)[0];
	const work = { id: "work", name: "Work", notes: { ...personal.notes } };
	for (const kind of kinds)
		work.notes[`${kind}NotesPath`] = "Work/" + personal.notes[`${kind}NotesPath`];
	Object.assign(h.plugin.setting, profilePatch([personal, work]));
	const notify = vi.spyOn(notices, "default");
	const parent = h.add("M/1405-09.md", { ...auto("daily"), "pc-links": ["[[1405-09-01]]"] });
	h.add("D/1405-09-01.md");
	h.add("D/1405-09-03.md");
	const path = "Work/D/1405-09-02.md";
	h.add(path);
	const change = createSettingChangeHandler(h.plugin, vi.fn());
	await change("vaultEventSources", [{ id: "work", path, enabled: false, calendar: "jalali" }]);
	await flush();
	h.plugin.periodicLinks.filesChanged();
	await flush();
	expect(h.committed).not.toHaveBeenCalled();
	expect(notify).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(path));
	expect(h.refreshViews).toHaveBeenCalledWith(true);
	await change("vaultEventSources", []);
	await flush();
	expect(h.links(parent)).toEqual(["[[1405-09-01]]", "[[1405-09-03]]"]);
});
it.each([
	["jalali-first-day-of-year", "2025-03-20", 1403, "2024-03-16"],
	["gregorian-first-day-of-year", "2024-12-31", 2024, "2023-12-30"],
] as const)(
	"keeps %s week identity and chronological children",
	async (weekCalculation, end, year, start) => {
		const h = harness({ weekCalculation, dailyNoteFormat: "YYYY-MM-DD" });
		const { jy, weekNumber } = getWeekStartCalculator(weekCalculation).getWeekNumber(
			parseDate(end),
		);
		const parent = h.add(`W/${year}-W01.md`, auto("daily"));
		h.add(`D/${start}.md`);
		h.add(`D/${end}.md`);
		expect(h.plugin.noteService.getWeeklyNoteFile(jy, weekNumber)).toBe(parent);
		h.plugin.periodicLinks.filesChanged();
		await flush();
		const timeline = h.plugin.periodicLinks
			.periodicNotes()
			.map(({ file, info }) => ({ path: file.path, info, date: periodStartDate(info) }))
			.sort((a, b) => compareTimelineNotes(a, b, true));
		const date = parseDate(start);
		expect(timeline[0].path).toBe(parent.path);
		expect(timeline[0].date).toEqual(gregorianToJalali(date.year, date.month, date.day));
		expect(h.links(parent)).toEqual([`[[${start}]]`]);
	},
);

it("skips ordinary edits and auto-expansion of templates, refreshing after source commits", async () => {
	const h = harness({ weeklyTemplatePath: "Templates/Week.md" });
	const insertPersianDate = vi.fn();
	Object.assign(h.plugin, { placeholder: { insertPersianDate } });
	const ready = h.onLayoutReady.mock.calls[0][0];
	ready();
	await flush();
	const template = h.add("Templates/Week.md");
	template.stat.ctime = Date.now();
	h.vault.emit("create", template);
	h.vault.emit("modify", template);
	await flush();
	expect(insertPersianDate).not.toHaveBeenCalled();
	const refresh = h.refreshCalendarViews;
	const sidebar = vi.fn();
	const view = Object.assign(Object.create(CalendarView.prototype) as CalendarView, {
		refreshCalendar: sidebar,
	});
	const blocks = [{ requestRefresh: vi.fn() }, { requestRefresh: vi.fn() }];
	Object.assign(h.plugin, { embeddedCalendars: new Set(blocks) });
	Object.assign(h.plugin.app.workspace, { getLeavesOfType: () => [{ view }] });
	refresh.mockImplementation(() =>
		PersianCalendarPlugin.prototype.refreshCalendarViews.call(h.plugin),
	);
	const hosts = [sidebar, ...blocks.map((block) => block.requestRefresh)];
	refresh.mockClear();
	const file = h.add("ordinary.md");
	file.stat.ctime = Date.now() - 4000;
	h.vault.emit("modify", file);
	await flush();
	expect(refresh).not.toHaveBeenCalled();
	h.plugin.vaultEventService.isRelevantFile = () => true;
	h.vault.emit("modify", file);
	await flush();
	expect(refresh).toHaveBeenCalledOnce();
	for (const render of hosts) expect(render).toHaveBeenCalledOnce();
	h.plugin.vaultEventService.isRelevantFile = () => false;
	const daily = h.add("D/1405-09-01.md");
	h.vault.emit("create", daily);
	await flush();
	for (const render of hosts) expect(render).toHaveBeenCalledTimes(2);
});

it("skips disabled periodic note types in automatic linking and timeline index while preserving existing links", async () => {
	const h = harness({
		seasonalNotesPath: "S",
		seasonalNotesEnabled: false,
	});
	const year = h.add("Y/1405.md", {
		"pc-auto-link": ["daily", "seasonal"],
		"pc-links": ["[[1405-S1]]"],
	});
	const spring = h.add("S/1405-S1.md", auto("daily"));
	h.add("S/1405-S2.md");
	const day = h.add("D/1405-01-02.md");
	h.plugin.periodicLinks.filesChanged();
	await flush();

	// Disabled seasonal parent is untouched
	expect(h.links(spring)).toBeUndefined();
	// Disabled seasonal child is not newly added, and existing link to it is preserved
	expect(h.links(year)).toEqual(["[[1405-01-02]]", "[[1405-S1]]"]);
	// Timeline index excludes disabled seasonal notes
	expect(h.plugin.periodicLinks.periodicNotes().map((item) => item.file)).toEqual([year, day]);

	// Re-enabling seasonal notes resumes indexing and linking immediately
	h.plugin.setting.seasonalNotesEnabled = true;
	h.plugin.periodicLinks.filesChanged();
	await flush();
	expect(h.links(spring)).toEqual(["[[1405-01-02]]"]);
	expect(h.links(year)).toEqual(["[[1405-S1]]", "[[1405-01-02]]", "[[1405-S2]]"]);
});
