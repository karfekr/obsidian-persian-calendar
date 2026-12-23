import type { App } from "obsidian";
import { TFile, TFolder } from "obsidian";
import { DEFAULT_SETTING } from "src/constants";
import type PersianCalendarPlugin from "src/main";
import NoteService from "src/services/NoteService";
import type { TNoteNavTarget, TSetting } from "src/types";
import { describe, expect, it } from "vitest";

function createNoteService(overrides: Partial<TSetting> = {}, entries: (TFile | TFolder)[] = []) {
	const setting: TSetting = { ...DEFAULT_SETTING, ...overrides };
	const plugin = { setting } as unknown as PersianCalendarPlugin;
	const files = new Map(entries.map((entry) => [entry.path, entry]));
	const app = {
		vault: { getAbstractFileByPath: (path: string) => files.get(path) ?? null },
	} as unknown as App;
	return new NoteService(app, plugin);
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

describe("NoteService.getPeriodicNoteInfo", () => {
	it("detects daily notes with default Gregorian filename and dynamic Jalali folder", () => {
		const service = createNoteService();
		const file = makeFile("Journal/1405/Daily/2026-11-24.md");

		expect(service.getPeriodicNoteInfo(file)).toEqual({
			type: "daily",
			jy: 1405,
			jm: 9,
			jd: 3,
		});
	});

	it("detects daily notes with Jalali filename format", () => {
		const service = createNoteService({
			dailyNoteFormat: "jYYYY-jMM-jDD",
			dailyNotesPath: "Daily",
		});
		const file = makeFile("Daily/1405-09-03.md");

		expect(service.getPeriodicNoteInfo(file)).toEqual({
			type: "daily",
			jy: 1405,
			jm: 9,
			jd: 3,
		});
	});

	it("detects weekly notes (padded and legacy unpadded)", () => {
		const service = createNoteService();
		const padded = makeFile("Journal/1405/Weekly/1405-W05.md");
		const legacy = makeFile("Journal/1405/Weekly/1405-W5.md");

		const paddedInfo = service.getPeriodicNoteInfo(padded);
		const legacyInfo = service.getPeriodicNoteInfo(legacy);

		expect(paddedInfo).toMatchObject({
			type: "weekly",
			weekYear: 1405,
			weekNumber: 5,
		});
		expect(legacyInfo).toEqual(paddedInfo);
	});

	it("detects monthly notes in Jalali naming mode", () => {
		const service = createNoteService({ monthlyNoteNaming: "jalali" });
		const file = makeFile("Journal/1405/Monthly/1405-09.md");

		expect(service.getPeriodicNoteInfo(file)).toEqual({
			type: "monthly",
			jy: 1405,
			jm: 9,
		});
	});

	it("detects monthly notes in Gregorian naming mode", () => {
		const service = createNoteService({ monthlyNoteNaming: "gregorian" });
		const fileAzar = makeFile("Journal/1405/Monthly/2026-11.md");
		const fileBahman = makeFile("Journal/1405/Monthly/2027-01.md");

		expect(service.getPeriodicNoteInfo(fileAzar)).toEqual({
			type: "monthly",
			jy: 1405,
			jm: 9,
		});
		expect(service.getPeriodicNoteInfo(fileBahman)).toEqual({
			type: "monthly",
			jy: 1405,
			jm: 11,
		});
	});

	it("detects yearly notes in Jalali and Gregorian naming modes", () => {
		const jalaliService = createNoteService({ yearlyNoteNaming: "jalali" });
		expect(jalaliService.getPeriodicNoteInfo(makeFile("Journal/1405/1405.md"))).toEqual({
			type: "yearly",
			jy: 1405,
		});

		const gregorianService = createNoteService({ yearlyNoteNaming: "gregorian" });
		expect(gregorianService.getPeriodicNoteInfo(makeFile("Journal/1405/2026.md"))).toEqual({
			type: "yearly",
			jy: 1405,
		});
	});

	it("detects seasonal notes from the configured Jalali season path", () => {
		const service = createNoteService({ seasonalNotesPath: "Seasons/[jYYYY]/[jQQ]" });
		expect(service.getPeriodicNoteInfo(makeFile("Seasons/1405/04/1405-S4.md"))).toEqual({
			type: "seasonal",
			jy: 1405,
			seasonNumber: 4,
		});
		expect(service.getPeriodicNoteInfo(makeFile("Seasons/1405/05/1405-S5.md"))).toBeNull();
		expect(service.getPeriodicNoteInfo(makeFile("Archive/1405-S4.md"))).toBeNull();
	});

	it("returns null for non-periodic notes even with date-like basenames outside configured paths", () => {
		const service = createNoteService();

		expect(service.getPeriodicNoteInfo(makeFile("Notes/Ideas.md"))).toBeNull();
		expect(service.getPeriodicNoteInfo(makeFile("Archive/2026-11-24.md"))).toBeNull();
		expect(service.getPeriodicNoteInfo(makeFile("Archive/1405-W05.md"))).toBeNull();
		expect(service.getPeriodicNoteInfo(makeFile("Archive/1405-09.md"))).toBeNull();
		expect(service.getPeriodicNoteInfo(makeFile("Archive/1405.md"))).toBeNull();
	});

	it("enforces configured calendar naming strictly when both conventions share a flat folder", () => {
		const jalaliWeekly = createNoteService({
			weeklyNotesPath: "Weekly",
			weekCalculation: "jalali-first-day-of-year",
		});
		expect(jalaliWeekly.getPeriodicNoteInfo(makeFile("Weekly/1405-W01.md"))).toMatchObject({
			type: "weekly",
			weekYear: 1405,
			weekNumber: 1,
		});
		expect(jalaliWeekly.getPeriodicNoteInfo(makeFile("Weekly/2026-W01.md"))).toBeNull();

		const gregorianWeekly = createNoteService({
			weeklyNotesPath: "Weekly",
			weekCalculation: "gregorian-first-week-start",
		});
		expect(gregorianWeekly.getPeriodicNoteInfo(makeFile("Weekly/2026-W01.md"))).toMatchObject({
			type: "weekly",
			weekYear: 2026,
			weekNumber: 1,
		});
		expect(gregorianWeekly.getPeriodicNoteInfo(makeFile("Weekly/1405-W01.md"))).toBeNull();

		const jalaliMonthly = createNoteService({
			monthlyNotesPath: "Monthly",
			monthlyNoteNaming: "jalali",
		});
		expect(jalaliMonthly.getPeriodicNoteInfo(makeFile("Monthly/1405-09.md"))).toEqual({
			type: "monthly",
			jy: 1405,
			jm: 9,
		});
		expect(jalaliMonthly.getPeriodicNoteInfo(makeFile("Monthly/2026-11.md"))).toBeNull();

		const gregorianMonthly = createNoteService({
			monthlyNotesPath: "Monthly",
			monthlyNoteNaming: "gregorian",
		});
		expect(gregorianMonthly.getPeriodicNoteInfo(makeFile("Monthly/2026-11.md"))).toEqual({
			type: "monthly",
			jy: 1405,
			jm: 9,
		});
		expect(gregorianMonthly.getPeriodicNoteInfo(makeFile("Monthly/1405-09.md"))).toBeNull();

		const jalaliYearly = createNoteService({
			yearlyNotesPath: "Yearly",
			yearlyNoteNaming: "jalali",
		});
		expect(jalaliYearly.getPeriodicNoteInfo(makeFile("Yearly/1405.md"))).toEqual({
			type: "yearly",
			jy: 1405,
		});
		expect(jalaliYearly.getPeriodicNoteInfo(makeFile("Yearly/2026.md"))).toBeNull();

		const gregorianYearly = createNoteService({
			yearlyNotesPath: "Yearly",
			yearlyNoteNaming: "gregorian",
		});
		expect(gregorianYearly.getPeriodicNoteInfo(makeFile("Yearly/2026.md"))).toEqual({
			type: "yearly",
			jy: 1405,
		});
		expect(gregorianYearly.getPeriodicNoteInfo(makeFile("Yearly/1405.md"))).toBeNull();
	});

	it("evaluates each periodic note type's naming convention independently", () => {
		const service = createNoteService({
			yearlyNotesPath: "Yearly",
			yearlyNoteNaming: "gregorian",
			monthlyNotesPath: "Monthly",
			monthlyNoteNaming: "jalali",
			weeklyNotesPath: "Weekly",
			weekCalculation: "gregorian-first-day-of-year",
			seasonalNotesPath: "Seasonal",
			dailyNotesPath: "Daily",
			dailyNoteFormat: "jYYYY-jMM-jDD",
		});

		expect(service.getPeriodicNoteInfo(makeFile("Yearly/2026.md"))).toEqual({
			type: "yearly",
			jy: 1405,
		});
		expect(service.getPeriodicNoteInfo(makeFile("Yearly/1405.md"))).toBeNull();
		expect(service.getPeriodicNoteInfo(makeFile("Monthly/1405-09.md"))).toEqual({
			type: "monthly",
			jy: 1405,
			jm: 9,
		});
		expect(service.getPeriodicNoteInfo(makeFile("Monthly/2026-11.md"))).toBeNull();
		expect(service.getPeriodicNoteInfo(makeFile("Weekly/2026-W01.md"))).toMatchObject({
			type: "weekly",
			weekYear: 2026,
			weekNumber: 1,
		});
		expect(service.getPeriodicNoteInfo(makeFile("Weekly/1405-W01.md"))).toBeNull();
		expect(service.getPeriodicNoteInfo(makeFile("Seasonal/1405-S1.md"))).toEqual({
			type: "seasonal",
			jy: 1405,
			seasonNumber: 1,
		});
		expect(service.getPeriodicNoteInfo(makeFile("Daily/1405-09-03.md"))).toEqual({
			type: "daily",
			jy: 1405,
			jm: 9,
			jd: 3,
		});
	});
});

describe("NoteService.getPeriodicNoteFile", () => {
	it.each<[TNoteNavTarget, string]>([
		[{ mode: "daily", jy: 1405, jm: 9, jd: 3 }, "Journal/1405/Daily/2026-11-24.md"],
		[{ mode: "weekly", weekYear: 1405, weekNumber: 5 }, "Journal/1405/Weekly/1405-W5.md"],
		[{ mode: "monthly", jy: 1405, jm: 9 }, "Journal/1405/Monthly/2026-11.md"],
		[{ mode: "seasonal", jy: 1405, seasonNumber: 4 }, "Journal/1405/Seasonal/1405-S4.md"],
		[{ mode: "yearly", jy: 1405 }, "Journal/1405/2026.md"],
	])("resolves the existing file for %o", (target, path) => {
		const settings = { monthlyNoteNaming: "gregorian", yearlyNoteNaming: "gregorian" } as const;
		const note = makeFile(path);
		expect(createNoteService(settings, [note]).getPeriodicNoteFile(target)).toBe(note);
		expect(createNoteService(settings).getPeriodicNoteFile(target)).toBeNull();
	});

	it("does not mark a folder at the note path as an existing note", () => {
		const folder = new TFolder();
		folder.path = "Journal/1405/Seasonal/1405-S4.md";
		const service = createNoteService({}, [folder]);
		expect(service.getPeriodicNoteFile({ mode: "seasonal", jy: 1405, seasonNumber: 4 })).toBeNull();
	});
});
