import type { App } from "obsidian";
import { TFile } from "obsidian";
import { setAdapter } from "persian-holidays";
import { DEFAULT_SETTING } from "src/constants";
import type PersianCalendarPlugin from "src/main";
import NoteService from "src/services/NoteService";
import Placeholder from "src/services/Placeholder";
import {
	getLegacyPlaceholderMigrationMap,
	migrateLegacyPlaceholdersInContent,
	migrateVaultLegacyPlaceholders,
} from "src/services/Placeholder/migration";
import { applySettingsMigrations } from "src/services/SettingsMigration";
import { getGeneralSettings } from "src/templates/Setting/sections/GeneralSection";
import type { TSetting } from "src/types";
import { dateToDash } from "src/utils/dashUtils";
import { clearCompiledPatternCache } from "src/utils/dateEngine/compiler";
import { todayTehran } from "src/utils/dateUtils";
import { setDefaultEventAdapter } from "src/utils/eventUtils/eventAdapter";
import { vi } from "vitest";

beforeAll(() => {
	setAdapter(setDefaultEventAdapter());
});

beforeEach(() => {
	clearCompiledPatternCache();
});

function createMockPlugin(
	settingOverrides: Partial<TSetting> = {},
	initialFiles: Record<string, string> = {},
) {
	const fileStore = new Map<string, string>(Object.entries(initialFiles));

	const mockApp = {
		vault: {
			getAbstractFileByPath: (path: string) => {
				if (fileStore.has(path)) {
					const file = new TFile();
					file.path = path;
					file.basename =
						path
							.replace(/\.[^/.]+$/, "")
							.split("/")
							.pop() ?? "";
					return file;
				}
				return null;
			},
			read: async (file: TFile) => fileStore.get(file.path) ?? "",
			modify: async (file: TFile, content: string) => {
				fileStore.set(file.path, content);
			},
		},
		workspace: {
			getActiveFile: () => null,
		},
	};

	const plugin = {
		app: mockApp,
		setting: { ...DEFAULT_SETTING, ...settingOverrides },
	} as unknown as PersianCalendarPlugin;

	const placeholder = new Placeholder(plugin);
	plugin.placeholder = placeholder;
	plugin.noteService = new NoteService(mockApp as unknown as App, plugin);

	return { plugin, placeholder, fileStore };
}

describe("Token-based placeholders ({{note:...}} and {{now:...}})", () => {
	it("resolves daily note token placeholders in Persian locale", () => {
		// 1403-08-15 = 2024-11-05 (Tuesday / سه‌شنبه, Autumn / پاییز, Aban / آبان)
		const { placeholder } = createMockPlugin({
			language: "fa",
			dailyNoteFormat: "jYYYY-jMM-jDD",
			dailyNotesPath: "Journal/[jYYYY]/Daily",
		});

		const noteFile = {
			path: "Journal/1403/Daily/1403-08-15.md",
			basename: "1403-08-15",
		} as TFile;

		const template = [
			"Jalali: {{note:jYYYY-jMM-jDD}}",
			"Gregorian: {{note:YYYY-MM-DD}}",
			"Hijri: {{note:iYYYY-iMM-iDD}}",
			"Weekday: {{note:DDDD}}",
			"DayOfMonth: {{note:jD}}",
			"Month: {{note:jYYYY-jMM}}",
			"MonthName: {{note:jMMMM}}",
			"Season: {{note:jYYYY-[S]jQ}}",
			"SeasonName: {{note:jQQQQ}}",
			"Year: {{note:jYYYY}}",
		].join("\n");

		const result = placeholder.processPlaceholders(noteFile, template);

		expect(result).toContain("Jalali: 1403-08-15");
		expect(result).toContain("Gregorian: 2024-11-05");
		expect(result).toMatch(/Hijri: \d{4}-\d{2}-\d{2}/);
		expect(result).toContain("Weekday: سه‌شنبه");
		expect(result).toContain("DayOfMonth: 15");
		expect(result).toContain("Month: 1403-08");
		expect(result).toContain("MonthName: آبان");
		expect(result).toContain("Season: 1403-S3");
		expect(result).toContain("SeasonName: پاییز");
		expect(result).toContain("Year: 1403");
	});

	it("resolves daily note token placeholders in English locale", () => {
		const { placeholder } = createMockPlugin({
			language: "en",
			dailyNoteFormat: "YYYY-MM-DD",
		});

		const noteFile = {
			path: "2024-11-05.md",
			basename: "2024-11-05",
		} as TFile;

		const result = placeholder.processPlaceholders(
			noteFile,
			"{{note:DDDD}} | {{note:jMMMM}} | {{note:MMMM}} | {{note:jQQQQ}}",
		);

		expect(result).toBe("Tuesday | Aban | November | Autumn");
	});

	it("resolves week, month, season, and year boundaries with custom formats", () => {
		// 2024-11-02 is Saturday 1403-08-12 (start of week)
		const { placeholder } = createMockPlugin({
			language: "en",
			dailyNoteFormat: "YYYY-MM-DD",
		});

		const noteFile = {
			path: "2024-11-02.md",
			basename: "2024-11-02",
		} as TFile;

		const template = [
			"week.id={{note:week.id}}",
			"w={{note:w}}",
			"week.start.g={{note:week.start:YYYY-MM-DD}}",
			"week.start.j={{note:week.start:jYYYY-jMM-jDD}}",
			"week.end.g={{note:week.end:YYYY-MM-DD}}",
			"month.start.j={{note:month.start:jYYYY-jMM-jDD}}",
			"month.end.j={{note:month.end:jYYYY-jMM-jDD}}",
			"season.start.j={{note:season.start:jYYYY-jMM-jDD}}",
			"season.end.j={{note:season.end:jYYYY-jMM-jDD}}",
			"year.start.j={{note:year.start:jYYYY-jMM-jDD}}",
			"year.end.j={{note:year.end:jYYYY-jMM-jDD}}",
		].join("\n");

		const result = placeholder.processPlaceholders(noteFile, template);

		expect(result).toContain("week.id=1403-W33");
		expect(result).toContain("w=33");
		expect(result).toContain("week.start.g=2024-11-02");
		expect(result).toContain("week.start.j=1403-08-12");
		expect(result).toContain("week.end.g=2024-11-08");
		expect(result).toContain("month.start.j=1403-08-01");
		expect(result).toContain("month.end.j=1403-08-30");
		expect(result).toContain("season.start.j=1403-07-01");
		expect(result).toContain("season.end.j=1403-09-30");
		expect(result).toContain("year.start.j=1403-01-01");
		// 1403 is a leap year (30 Esfand)
		expect(result).toContain("year.end.j=1403-12-30");
	});

	it("resolves elapsed and remaining day counters", () => {
		// 1403-01-01 is day 1 of year (leap year = 366 days), day 1 of spring (93 days), day 1 of Farvardin (31 days)
		const { placeholder } = createMockPlugin({
			dailyNoteFormat: "jYYYY-jMM-jDD",
		});

		const noteFile = {
			path: "1403-01-01.md",
			basename: "1403-01-01",
		} as TFile;

		const result = placeholder.processPlaceholders(
			noteFile,
			[
				"{{note:year.elapsed}}",
				"{{note:year.remaining}}",
				"{{note:season.elapsed}}",
				"{{note:season.remaining}}",
				"{{note:month.elapsed}}",
				"{{note:month.remaining}}",
			].join("|"),
		);

		expect(result).toBe("1|365|1|92|1|30");
	});

	it("resolves {{note:events}} for a date with Iranian official events", () => {
		const { placeholder } = createMockPlugin({
			dailyNoteFormat: "jYYYY-jMM-jDD",
		});

		const nowruzFile = {
			path: "1403-01-01.md",
			basename: "1403-01-01",
		} as TFile;

		const result = placeholder.processPlaceholders(nowruzFile, "Events: {{note:events}}");
		expect(result).not.toContain("{{note:events}}");
		expect(result).toContain("نوروز");
	});

	it("resolves {{note:...}} on weekly, monthly, seasonal, and yearly periodic notes", () => {
		const { placeholder } = createMockPlugin({
			language: "fa",
			dailyNoteFormat: "YYYY-MM-DD",
		});

		const weeklyFile = { path: "Journal/1403/Weekly/1403-W05.md", basename: "1403-W05" } as TFile;
		expect(
			placeholder.processPlaceholders(
				weeklyFile,
				"{{note:week.id}} | {{note:w}} | {{note:week.start:jYYYY-jMM-jDD}}",
			),
		).toMatch(/^1403-W05 \| 5 \| 1403-\d{2}-\d{2}$/);

		const monthlyFile = { path: "Journal/1403/Monthly/1403-08.md", basename: "1403-08" } as TFile;
		expect(
			placeholder.processPlaceholders(
				monthlyFile,
				"{{note:jYYYY-jMM}} | {{note:jMMMM}} | {{note:month.start:jYYYY-jMM-jDD}} | {{note:month.end:jYYYY-jMM-jDD}}",
			),
		).toBe("1403-08 | آبان | 1403-08-01 | 1403-08-30");

		const seasonalFile = {
			path: "Journal/1403/Seasonal/1403-S3.md",
			basename: "1403-S3",
		} as TFile;
		expect(
			placeholder.processPlaceholders(
				seasonalFile,
				"{{note:jYYYY-[S]jQ}} | {{note:jQQQQ}} | {{note:season.start:jYYYY-jMM-jDD}} | {{note:season.end:jYYYY-jMM-jDD}}",
			),
		).toBe("1403-S3 | پاییز | 1403-07-01 | 1403-09-30");

		const yearlyFile = { path: "Journal/1403/1403.md", basename: "1403" } as TFile;
		expect(
			placeholder.processPlaceholders(
				yearlyFile,
				"{{note:jYYYY}} | {{note:year.start:jYYYY-jMM-jDD}} | {{note:year.end:jYYYY-jMM-jDD}}",
			),
		).toBe("1403 | 1403-01-01 | 1403-12-30");
	});

	it("resolves {{now:...}} and bare time {{HH:mm:ss}} without touching unknown placeholders", () => {
		const { placeholder } = createMockPlugin({ language: "en" });
		const noteFile = { path: "Untitled.md", basename: "Untitled" } as TFile;

		const todayJalali = dateToDash(todayTehran(), "jalali");
		const todayGregorian = dateToDash(todayTehran(), "gregorian");

		const result = placeholder.processPlaceholders(
			noteFile,
			"{{now:jYYYY-jMM-jDD}} | {{now:YYYY-MM-DD}} | {{HH:mm:ss}} | {{HH:mm}} | {{unknown_var}} | {{note:jYYYY-jMM-jDD}}",
		);

		const parts = result.split(" | ");
		expect(parts[0]).toBe(todayJalali);
		expect(parts[1]).toBe(todayGregorian);
		expect(parts[2]).toMatch(/^\d{2}:\d{2}:\d{2}$/);
		expect(parts[3]).toMatch(/^\d{2}:\d{2}$/);
		expect(parts[4]).toBe("{{unknown_var}}");
		// Untitled.md has no date so {{note:jYYYY-jMM-jDD}} stays untouched
		expect(parts[5]).toBe("{{note:jYYYY-jMM-jDD}}");
	});
});

describe("Periodic note naming settings & Daily Notes isolation", () => {
	it.each([
		["2024-11", "2024-11-01"],
		["1403-S3", "2024-09-22"],
		["2024", "2024-01-01"],
	])("formats %s from the first day of its period", (basename, start) => {
		const { placeholder } = createMockPlugin({
			monthlyNoteNaming: "gregorian",
			yearlyNoteNaming: "gregorian",
			dailyNoteFormat: "YYYY-MM-DD",
		});
		const template = "{{note:jYYYY-jMM-jDD}} {{note:week.id}} {{note:jYYYY-[S]jQ}}";
		const render = (name: string) =>
			placeholder.processPlaceholders({ basename: name, path: name + ".md" } as TFile, template);
		expect(render(basename)).toBe(render(start));
	});

	it("uses monthlyNoteNaming and yearlyNoteNaming settings for monthly/yearly notes", () => {
		const { placeholder } = createMockPlugin({
			language: "en",
			monthlyNoteNaming: "gregorian",
			yearlyNoteNaming: "gregorian",
		});

		const monthlyFile = { path: "Journal/2024/Monthly/2024-11.md", basename: "2024-11" } as TFile;
		expect(
			placeholder.processPlaceholders(
				monthlyFile,
				"{{note:YYYY-MM}} | {{note:MMMM}} | {{note:month.start:YYYY-MM-DD}} | {{note:month.end:YYYY-MM-DD}}",
			),
		).toBe("2024-11 | November | 2024-11-01 | 2024-11-30");

		const yearlyFile = { path: "Journal/2024/2024.md", basename: "2024" } as TFile;
		expect(
			placeholder.processPlaceholders(
				yearlyFile,
				"{{note:YYYY}} | {{note:year.start:YYYY-MM-DD}} | {{note:year.end:YYYY-MM-DD}}",
			),
		).toBe("2024 | 2024-01-01 | 2024-12-31");
	});

	it("leaves Obsidian core Daily Notes placeholders untouched", () => {
		const { placeholder } = createMockPlugin({
			language: "en",
			dailyNoteFormat: "YYYY-MM-DD",
		});

		const noteFile = { path: "2024-11-05.md", basename: "2024-11-05" } as TFile;
		const input = "{{date}} | {{date:dddd}} | {{time}} | {{time:HH:mm:ss}} | {{title}}";
		expect(placeholder.processPlaceholders(noteFile, input)).toBe(input);
	});
});

describe("Autocomplete suggestions & settings cleanup", () => {
	it("suggests only new token-based placeholders and excludes legacy Persian keys", () => {
		const { placeholder } = createMockPlugin();
		const keys = placeholder.getAllPlaceholderKeys();

		expect(keys).toContain("{{note:jYYYY-jMM-jDD}}");
		expect(keys).toContain("{{note:week.start:YYYY-MM-DD}}");
		expect(keys).toContain("{{HH:mm:ss}}");

		// Legacy Persian placeholders and Daily Notes core placeholders must NOT appear in autocomplete
		expect(keys).not.toContain("{{تاریخ شمسی یادداشت}}");
		expect(keys).not.toContain("{{اول هفته}}");
		expect(keys).not.toContain("{{روزهای گذشته سال}}");
		expect(keys).not.toContain("{{date}}");
		expect(keys).not.toContain("{{date:dddd}}");
		expect(keys).not.toContain("{{time}}");

		// Case-insensitive filtering via provider
		const provider = placeholder.toProvider();
		expect(provider.getSuggestions("jyyyy")).toContain("{{note:jYYYY-jMM-jDD}}");
		expect(provider.getSuggestions("week.start")).toEqual(["{{note:week.start:YYYY-MM-DD}}"]);
	});

	it("removes the placeholderFormat (dateFormat) setting from General settings UI", () => {
		const groups = getGeneralSettings();
		const allItems = groups.flatMap((group) => ("items" in group ? group.items : []));
		const controlKeys = allItems
			.map((item) => (item && "control" in item && item.control ? item.control.key : undefined))
			.filter(Boolean);

		expect(controlKeys).not.toContain("dateFormat");
	});
});

describe("Legacy placeholder vault migration", () => {
	it("migrates all legacy Persian placeholders to new token equivalents", () => {
		const map = getLegacyPlaceholderMigrationMap("gregorian");
		const input = Object.keys(map).join("\n");
		const migrated = migrateLegacyPlaceholdersInContent(input, "gregorian");

		for (const [legacy, replacement] of Object.entries(map)) {
			expect(migrated).not.toContain(legacy);
			expect(migrated).toContain(replacement);
		}
	});

	it("preserves jalali boundary format when migrating users whose dateFormat was jalali", () => {
		const content = "Start: {{اول هفته}} | End: {{آخر ماه}} | Year: {{اول سال}}";
		expect(migrateLegacyPlaceholdersInContent(content, "jalali")).toBe(
			"Start: {{note:week.start:jYYYY-jMM-jDD}} | End: {{note:month.end:jYYYY-jMM-jDD}} | Year: {{note:year.start:jYYYY-jMM-jDD}}",
		);
	});

	it("migrates only markdown files containing legacy placeholders across the vault", async () => {
		const files = new Map<string, string>([
			["Templates/Daily.md", "# {{تاریخ شمسی یادداشت}}\nDay: {{روز هفته یادداشت}}"],
			["Notes/Plain.md", "# Just a regular note without placeholders"],
			["Templates/Weekly.md", "Week: {{هفته یادداشت}} ({{اول هفته}} - {{آخر هفته}})"],
		]);

		const tFiles = Array.from(files.keys()).map((p) => Object.assign(new TFile(), { path: p }));
		const processSpy = vi.fn(async (file: TFile, fn: (data: string) => string) => {
			const current = files.get(file.path) ?? "";
			const next = fn(current);
			files.set(file.path, next);
			return next;
		});

		const mockApp = {
			vault: {
				getMarkdownFiles: () => tFiles,
				cachedRead: async (file: TFile) => files.get(file.path) ?? "",
				process: processSpy,
			},
		} as unknown as App;

		const count = await migrateVaultLegacyPlaceholders(mockApp, "gregorian");

		expect(count).toBe(2);
		expect(processSpy).toHaveBeenCalledTimes(2);
		expect(files.get("Templates/Daily.md")).toBe("# {{note:jYYYY-jMM-jDD}}\nDay: {{note:DDDD}}");
		expect(files.get("Templates/Weekly.md")).toBe(
			"Week: {{note:week.id}} ({{note:week.start:YYYY-MM-DD}} - {{note:week.end:YYYY-MM-DD}})",
		);
		expect(files.get("Notes/Plain.md")).toBe("# Just a regular note without placeholders");
	});

	it("defaults dismissPlaceholderDeprecationNotice to false and ignores legacy seen flags", () => {
		// Fresh install: defaults to false (shown until explicitly dismissed)
		const fresh = applySettingsMigrations(null);
		expect(fresh.dismissPlaceholderDeprecationNotice).toBe(false);
		expect("legacyPlaceholdersMigrationSeen" in fresh).toBe(false);
		expect("legacyPlaceholdersMigrated" in fresh).toBe(false);
		expect("placeholderDeprecationNoticeSeen" in fresh).toBe(false);

		// Existing user upgrading from older version: defaults to false
		const firstUpgradeLaunch = applySettingsMigrations({
			dateFormat: "jalali",
			legacyPathPatternsMigrated: true,
			bracketedPathPatternsMigrated: true,
		});
		expect(firstUpgradeLaunch.dismissPlaceholderDeprecationNotice).toBe(false);
		expect(firstUpgradeLaunch.dateFormat).toBe("jalali");

		// Previously seen notice (placeholderDeprecationNoticeSeen: true) must NOT suppress reminders
		const fromPreviouslySeenBuild = applySettingsMigrations({
			legacyPathPatternsMigrated: true,
			bracketedPathPatternsMigrated: true,
			legacyPlaceholdersMigrationSeen: true,
			legacyPlaceholdersMigrated: false,
			placeholderDeprecationNoticeSeen: true,
		});
		expect(fromPreviouslySeenBuild.dismissPlaceholderDeprecationNotice).toBe(false);
		expect("legacyPlaceholdersMigrationSeen" in fromPreviouslySeenBuild).toBe(false);
		expect("legacyPlaceholdersMigrated" in fromPreviouslySeenBuild).toBe(false);
		expect("placeholderDeprecationNoticeSeen" in fromPreviouslySeenBuild).toBe(false);

		// Explicit user opt-out stays true
		const explicitlyDismissed = applySettingsMigrations({
			...firstUpgradeLaunch,
			dismissPlaceholderDeprecationNotice: true,
		});
		expect(explicitlyDismissed.dismissPlaceholderDeprecationNotice).toBe(true);
	});
});
