import * as notices from "src/components/Notice";
import { deferred } from "../helpers/deferred";
import { createSettingChangeHandler } from "src/templates/Setting/settingEffects";
import fs from "node:fs";
import path from "node:path";
import PersianCalendarPlugin from "src/main";
import type {
	Setting,
	SettingDefinitionGroup,
	SettingDefinitionItem,
	SettingGroup,
} from "obsidian";
import { AbstractInputSuggest, TFolder } from "obsidian";
import * as confirmModal from "src/components/ConfirmModal";
import { setLocal, t } from "src/languages";
import NotePathBuilder from "src/services/NotePathBuilder";
import CalendarSettingTab from "src/templates/Setting";
import { getGeneralSettings } from "src/templates/Setting/sections/GeneralSection";
import { getNameSettings } from "src/templates/Setting/sections/NameSection";
import {
	FolderSuggest,
	getProfileSettings,
	ProfileEditorPage,
} from "src/templates/Setting/sections/ProfileSection";
import en from "src/languages/local/en.json";
import fa from "src/languages/local/fa.json";
import { describe, it, expect } from "vitest";
import { applySettingsMigrations } from "src/services/SettingsMigration";
import {
	normalizeProfileName,
	profilePatch,
	profiles,
	kinds,
	sortProfilesByName,
	validateProfileDraft,
	validateProfiles,
} from "src/services/profiles";

function fixture() {
	const s = applySettingsMigrations(null);
	const personal = profiles(s)[0];
	const work = {
		id: "work",
		name: "Work",
		notes: { ...personal.notes },
		weeklyNotesEnabled: personal.weeklyNotesEnabled,
		monthlyNotesEnabled: personal.monthlyNotesEnabled,
		seasonalNotesEnabled: personal.seasonalNotesEnabled,
		yearlyNotesEnabled: personal.yearlyNotesEnabled,
	};
	for (const kind of kinds)
		work.notes[`${kind}NotesPath`] = "Work/" + personal.notes[`${kind}NotesPath`];
	return { s, work, personal };
}
describe("profiles", () => {
	it("keeps flat defaults through reload", () => {
		const { s, work, personal } = fixture();
		expect(s.profiles).toBeUndefined();
		const next = { ...s, ...profilePatch([work, personal]) };
		expect(applySettingsMigrations(next)).toEqual(next);
		expect(profiles(next)).toEqual([work, personal]);
		expect(next.dailyNotesPath).toBe(work.notes.dailyNotesPath);
		expect(next.dailyNoteFormat).toBe(s.dailyNoteFormat);
		expect(profilePatch([work, personal])).not.toHaveProperty("dailyNoteFormat");
		expect(Object.keys(next.profiles.additional[0].notes).sort()).toEqual(
			kinds.flatMap((kind) => [`${kind}NotesPath`, `${kind}TemplatePath`]).sort(),
		);
	});
	it("rejects uncertain cross-type destinations and incomplete formats", () => {
		const { s, work, personal } = fixture();
		const check = () => validateProfiles({ ...s, ...profilePatch([personal, work]) });
		expect(check).not.toThrow();
		s.dailyNoteFormat = "YYYY-MM";
		expect(check).toThrow();
		s.dailyNoteFormat = "YYYY-MM-DD";
		work.notes.dailyNotesPath = "journal/1405/Weekly";
		expect(check).toThrow();
	});
});
function lifecycle() {
	const { s, personal, work } = fixture();
	let local = "missing";
	const app = {
		workspace: { getLeavesOfType: () => [] },
		loadLocalStorage: () => local,
		saveLocalStorage: vi.fn((_key: string, id: string) => {
			local = id;
		}),
	};
	const saveData = vi.fn(async (next: typeof s) => {
		stored = structuredClone(next);
	});
	let stored = s;
	const filesChanged = vi.fn();
	const plugin = Object.assign(
		Object.create(PersianCalendarPlugin.prototype) as PersianCalendarPlugin,
		{
			app,
			saveData,
			loadData: async () => structuredClone(stored),
			setting: s,
			periodicLinks: { filesChanged, rebindProfiles: vi.fn() },
			refreshCalendarViews: vi.fn(),
			refreshViews: vi.fn(),
			refreshTimeline: vi.fn(),
			noteNavigation: { refreshAll: vi.fn() },
			activeProfileId: "default",
		},
	);
	return { plugin, personal, work, saveData, filesChanged };
}
it("persists selection locally and retains the ID across edits and restarts", async () => {
	const { plugin, personal, work, saveData, filesChanged } = lifecycle();
	await plugin.loadSetting();
	expect(plugin.activeProfileId).toBe(personal.id);
	await plugin.saveProfiles([personal, work], undefined);
	plugin.selectProfile(work.id);
	expect(saveData).toHaveBeenCalledTimes(1);
	expect(filesChanged).toHaveBeenCalledTimes(1);
	await plugin.loadSetting();
	expect(plugin.activeProfileId).toBe(work.id);
	await plugin.saveProfiles([personal, { ...work, name: "Office" }], plugin.setting.profiles);
	await plugin.loadSetting();
	expect(plugin.activeProfileId).toBe(work.id);
	expect(profiles(plugin.setting)[1].name).toBe("Office");
	await plugin.saveProfiles([personal], plugin.setting.profiles);
	await plugin.loadSetting();
	expect(plugin.activeProfileId).toBe(personal.id);
	expect(profiles(plugin.setting)).toEqual([personal]);
});
it("loads persisted v5.7 settings and preserves existing journal paths through first profile save", async () => {
	// Shape used by v5.7.0 (tag 08c7b77); deliberately do not derive from v6 defaults.
	const oldSettings = {
		lastSeenVersion: "5.7.0",
		legacyPathPatternsMigrated: true,
		bracketedPathPatternsMigrated: true,
		dismissPlaceholderDeprecationNotice: true,
		language: "en",
		dateFormat: "gregorian",
		dailyNoteFormat: "YYYY-MM-DD",
		monthlyNoteNaming: "gregorian",
		yearlyNoteNaming: "jalali",
		weekCalculation: "jalali-first-week-start",
		dailyNotesPath: "My journal/[jYYYY]/Daily",
		weeklyNotesPath: "My journal/[jYYYY]/Weekly",
		monthlyNotesPath: "My journal/[jYYYY]/Monthly",
		seasonalNotesPath: "My journal/[jYYYY]/Seasons",
		yearlyNotesPath: "My journal/[jYYYY]/Yearly",
		dailyTemplatePath: "Templates/Daily.md",
		weeklyTemplatePath: "Templates/Weekly.md",
		monthlyTemplatePath: "Templates/Monthly.md",
		seasonalTemplatePath: "Templates/Season.md",
		yearlyTemplatePath: "Templates/Year.md",
		weekendDays: {
			saturday: false,
			sunday: false,
			monday: false,
			tuesday: false,
			wednesday: false,
			thursday: true,
			friday: true,
		},
		vaultEventSources: [{ id: "family", path: "Family.md", calendar: "jalali", enabled: true }],
		askForDeleteNote: false,
	} as const;
	const { plugin, saveData } = lifecycle();
	let stored: unknown = structuredClone(oldSettings);
	vi.spyOn(plugin as PersianCalendarPlugin, "loadData").mockImplementation(async () =>
		structuredClone(stored),
	);
	saveData.mockImplementation(async (next) => {
		stored = structuredClone(next);
	});

	await plugin.loadSetting();
	expect(plugin.setting).toMatchObject(oldSettings);
	expect(plugin.setting.profiles).toBeUndefined();
	expect(plugin.activeProfileId).toBe("default");
	expect(saveData).not.toHaveBeenCalled();
	const personal = profiles(plugin.setting)[0];
	const work = { id: "work", name: "Work", notes: { ...personal.notes } };
	for (const kind of kinds)
		work.notes[`${kind}NotesPath`] = "Work/" + personal.notes[`${kind}NotesPath`];

	const addresses = () => {
		const builder = new NotePathBuilder(plugin);
		return [
			builder.buildDailyNotePath(1405, 9, 1).filePath,
			builder.buildWeeklyNotePath(1405, 1).filePath,
			builder.buildMonthlyNotePath(1405, 9).filePath,
			builder.buildSeasonalNotePath(1405, 3).filePath,
			builder.buildYearlyNotePath(1405).filePath,
		];
	};
	const before = addresses();
	expect(before[0]).toBe("My journal/1405/Daily/2026-11-22.md");
	await plugin.saveProfiles([personal, work], undefined);
	await plugin.loadSetting();

	expect(plugin.setting).toMatchObject(oldSettings);
	expect(profiles(plugin.setting)).toEqual([
		personal,
		{
			...work,
			weeklyNotesEnabled: true,
			monthlyNotesEnabled: true,
			seasonalNotesEnabled: true,
			yearlyNotesEnabled: true,
		},
	]);
	expect(addresses()).toEqual(before);
	expect(saveData).toHaveBeenCalledTimes(1);
});

it("retries failed writes and rejects a competing stale draft", async () => {
	const { plugin, personal, work, saveData } = lifecycle();
	saveData.mockRejectedValueOnce(Error("disk"));
	await expect(plugin.saveProfiles([personal, work], undefined)).rejects.toThrow("disk");
	expect(plugin.setting.profiles).toBeUndefined();
	const pending = plugin.saveProfiles([personal, work], undefined);
	const stale = plugin.saveProfiles([personal], undefined);
	await pending;
	await expect(stale).rejects.toThrow();
	await plugin.saveSetting();
	expect(saveData).toHaveBeenLastCalledWith(plugin.setting);
	expect(profiles(plugin.setting)).toHaveLength(2);
});
it("fails closed on corrupt, conflicting or unsupported stored settings", () => {
	const { s, personal, work } = fixture();
	const next = { ...s, ...profilePatch([personal, work]) };
	for (const invalid of [
		{ ...next.profiles, version: 2 },
		{ ...next.profiles, additional: [personal] },
		{ ...next.profiles, additional: [{ ...work, name: personal.name }] },
	]) {
		expect(() => applySettingsMigrations({ ...next, profiles: invalid })).toThrow();
	}
	for (const path of ["../Other", "A/[jYYYY/B]", "a//b", "Journal/[jYYYY]/daily", "A[]"]) {
		work.notes.weeklyNotesPath = path;
		expect(() => validateProfiles({ ...s, ...profilePatch([personal, work]) })).toThrow();
	}
});
it("keeps all locale keys and interpolation names paired", () => {
	function signatures(dict: Record<string, unknown>, prefix = ""): string[] {
		return Object.entries(dict)
			.flatMap(([key, value]): string[] => {
				const path = prefix + "." + key;
				if (typeof value === "string")
					return [path + " " + (value.match(/\{[a-zA-Z]+\}/g) ?? []).sort().join(" ")];
				return signatures(value as Record<string, unknown>, path);
			})
			.sort();
	}
	expect(signatures(en)).toEqual(signatures(fa));
});
it("ships matching English and Persian actions", () => {
	expect(Object.keys(fa.profiles).sort()).toEqual(Object.keys(en.profiles).sort());
	expect(Object.values(fa.profiles).every((v) => v.trim())).toBe(true);
});
it("does not save over unreadable or unsupported settings at startup", async () => {
	const { plugin, saveData } = lifecycle();
	const load = vi
		.fn()
		.mockRejectedValueOnce(Error("read"))
		.mockResolvedValueOnce({ ...plugin.setting, profiles: { version: 42 } });
	plugin.loadData = load;
	await expect(plugin.onload()).rejects.toThrow("read");
	await expect(plugin.onload()).rejects.toThrow();
	expect(saveData).not.toHaveBeenCalled();
});
it("accepts disjoint nested roots and rejects a reserved file as a periodic destination", () => {
	const { s, work, personal } = fixture();
	s.dailyNoteFormat = "jYYYY-jMM-jDD";
	work.notes.dailyNotesPath = "Journal/[jYYYY]/Daily/Work";
	const validate = () => validateProfiles({ ...s, ...profilePatch([personal, work]) });
	expect(validate).not.toThrow();
	personal.notes.weeklyTemplatePath = "Journal/1405/Daily/Work/1405-08-12.md";
	expect(validate).toThrow();
});

function folderRows(definitions: SettingDefinitionItem[]) {
	return definitions.slice(2).map((group) => {
		if (!("items" in group) || !group.items) throw Error("Missing folder settings");
		return group.items[0];
	});
}

function renderActions(item: SettingDefinitionItem) {
	const actions = new Map<string, () => unknown>();
	let label = "";
	const button = {
		setButtonText(text: string) {
			label = text;
			return this;
		},
		setIcon(icon: string) {
			label = icon;
			return this;
		},
		setTooltip() {
			return this;
		},
		setCta() {
			return this;
		},
		onClick(callback: () => unknown) {
			actions.set(label, callback);
			return this;
		},
	};
	const setting = {
		setClass: vi.fn(),
		setDesc: vi.fn(),
		nameEl: { empty: vi.fn(), createEl: vi.fn() },
		addButton: (render: (b: typeof button) => void) => render(button),
		addExtraButton: (render: (b: typeof button) => void) => render(button),
	};
	if ("render" in item) item.render!(setting as unknown as Setting, {} as SettingGroup);
	if (setting.setClass.mock.calls.some(([cls]) => cls === "persian-calendar-profile-row")) {
		expect(setting.nameEl.empty).toHaveBeenCalledOnce();
		expect(setting.nameEl.createEl).toHaveBeenCalledWith("bdi", {
			text: "name" in item ? item.name : "",
			attr: { dir: "auto" },
		});
	}
	return actions;
}

function renderRequiredInput(item: SettingDefinitionItem, settingEl?: HeaderNode) {
	const attrs = new Map<string, string>();
	let initial = "";
	let change: (value: string) => void;
	const input = {
		inputEl: {
			addClass: vi.fn(),
			setAttribute: (key: string, value: string) => attrs.set(key, value),
		},
		setValue(value: string) {
			initial = value;
			return this;
		},
		onChange(callback: (value: string) => void) {
			change = callback;
			return this;
		},
	};
	const setting = {
		settingEl,
		nameEl: { textContent: "name" in item ? item.name : "" },
		addText: (render: (component: typeof input) => void) => render(input),
	};
	const cleanup =
		"render" in item ? item.render!(setting as unknown as Setting, {} as SettingGroup) : undefined;
	return {
		initial,
		attrs,
		change: (value: string) => change(value),
		cleanup,
	};
}

type ElementOptions = {
	cls?: string;
	text?: string;
	attr?: Record<string, string>;
};

class HeaderNode {
	children: HeaderNode[] = [];
	readonly classes = new Set<string>();
	readonly attrs: Record<string, string>;
	textContent: string;
	click?: () => unknown;

	constructor(
		readonly tag: string,
		readonly parent?: HeaderNode,
		options: ElementOptions = {},
	) {
		if (options.cls) this.addClass(options.cls);
		this.textContent = options.text ?? "";
		this.attrs = options.attr ?? {};
	}

	createEl(tag: string, options?: ElementOptions) {
		const child = new HeaderNode(tag, this, options);
		this.children.push(child);
		return child;
	}

	createDiv(options?: ElementOptions) {
		return this.createEl("div", options);
	}

	createSpan(options?: ElementOptions) {
		return this.createEl("span", options);
	}

	prepend(child: HeaderNode) {
		this.children = [child, ...this.children.filter((node) => node !== child)];
	}

	contains(child: HeaderNode): boolean {
		return this === child || this.children.some((node) => node.contains(child));
	}

	remove() {
		if (this.parent) this.parent.children = this.parent.children.filter((node) => node !== this);
	}

	setAttribute(key: string, value: string) {
		this.attrs[key] = value;
	}

	removeAttribute(key: string) {
		delete this.attrs[key];
	}

	empty() {
		this.children = [];
		this.textContent = "";
	}

	addClass(cls: string) {
		this.classes.add(cls);
	}

	toggleClass(cls: string, force: boolean) {
		if (force) this.classes.add(cls);
		else this.classes.delete(cls);
	}

	addEventListener(event: string, callback: () => unknown) {
		if (event === "click") this.click = callback;
	}
}

it("groups folder and template controls by note type in both languages", () => {
	const { plugin, personal } = lifecycle();
	const page = new ProfileEditorPage(plugin, vi.fn(), personal);
	const container = new HeaderNode("div") as unknown as HTMLElement;
	try {
		for (const locale of ["en", "fa"] as const) {
			setLocal(locale);
			const groups = page.getSettingDefinitions(container).slice(2);
			const headings =
				locale === "en"
					? ["Daily Notes", "Weekly Notes", "Monthly Notes", "Seasonal Notes", "Yearly Notes"]
					: ["روزنوشت", "هفته‌نوشت", "ماه‌نوشت", "فصل‌نوشت", "سال‌نوشت"];
			expect(groups).toHaveLength(headings.length);
			for (const [index, group] of groups.entries()) {
				if (!("items" in group) || !group.items) throw Error("Missing note settings");
				expect(group).toMatchObject({ type: "group", heading: headings[index] });
				expect(group.items).toHaveLength(2);
				const [folder, template] = group.items;
				expect(folder).toMatchObject({ name: locale === "en" ? "Folder" : "پوشه" });
				expect(folder).toHaveProperty("render");
				expect(template).toMatchObject({
					name: locale === "en" ? "Template" : "قالب",
					control: { type: "file", key: `${kinds[index]}TemplatePath` },
				});
				expect(folder).not.toHaveProperty("desc");
				expect(template).not.toHaveProperty("desc");
			}
		}
	} finally {
		setLocal("en");
	}
});

it("lists profiles and uses Save and Cancel in the editor header in both languages", async () => {
	const { plugin, personal, saveData } = lifecycle();
	const cleanups: (() => void)[] = [];
	plugin.register = (cleanup) => {
		cleanups.push(cleanup);
	};
	const tab = new CalendarSettingTab(plugin.app, plugin);
	const container = new HeaderNode("div");
	tab.containerEl = container as unknown as HTMLElement;
	let cleanupHeader: (() => void) | void;
	tab.update = vi.fn(() => {
		cleanupHeader?.();
		cleanupHeader = undefined;
	});
	const findRow = (name: string) =>
		tab.getSettingDefinitions().find((item) => "name" in item && item.name === name)!;
	const renderEditor = async (title: string, direction: "ltr" | "rtl") => {
		const page = tab.getSettingDefinitions();
		expect(page).toHaveLength(2 + kinds.length);
		expect(page[0]).toMatchObject({ name: t("profiles.name") });
		container.children = [];
		const card = container.createDiv({ cls: "setting-group" });
		const name = renderRequiredInput(page[0], card.createDiv({ cls: "setting-item" }));
		cleanupHeader = name.cleanup;
		// The native settings renderer removes children that are not settings cards.
		container.children = [card];
		await Promise.resolve();
		const [header, firstCard] = container.children;
		expect(firstCard).toBe(card);
		expect(header.tag).toBe("header");
		expect(header.attrs.dir).toBe(direction);
		expect(container.attrs.dir).toBe(direction);
		expect(header.classes.has("persian-calendar-profile-page-header")).toBe(true);
		const [heading, actions] = header.children;
		expect(heading.tag).toBe("h2");
		expect(heading.textContent).toBe(title);
		expect(actions.classes.has("persian-calendar-profile-page-actions")).toBe(true);
		expect(actions.children.map((button) => button.textContent)).toEqual([
			t("modal.confirmModal.cancelBtn"),
			t("profiles.save"),
		]);
		expect(actions.children[1].classes.has("mod-cta")).toBe(true);
		expect(card.children).toHaveLength(1);
		return { name, cancel: actions.children[0].click!, save: actions.children[1].click! };
	};
	try {
		const defaultRow = renderActions(findRow(personal.name));
		expect([...defaultRow.keys()]).toEqual([t("profiles.edit")]);
		defaultRow.get(t("profiles.edit"))!();
		const edit = await renderEditor(t("profiles.edit"), "ltr");
		expect(tab.getControlValue("dailyNotesPath")).toBe(personal.notes.dailyNotesPath);
		await tab.setControlValue("dailyNotesPath", "");
		await edit.save();
		await tab.setControlValue("profileName", "Draft name");
		edit.cancel();
		expect(container.children.some((node) => node.tag === "header")).toBe(false);
		expect(tab.getControlValue("dailyNotesPath")).toBe(personal.notes.dailyNotesPath);
		expect(saveData).not.toHaveBeenCalled();
		expect(profiles(plugin.setting)).toEqual([personal]);

		setLocal("fa");
		renderActions(findRow(t("profiles.title"))).get(t("profiles.add"))!();
		const rtlCreate = await renderEditor(t("profiles.add"), "rtl");
		await rtlCreate.save();
		expect(rtlCreate.name.attrs.get("aria-invalid")).toBe("true");
		rtlCreate.cancel();
		expect(saveData).not.toHaveBeenCalled();
		expect(
			tab
				.getSettingDefinitions()
				.some((item) => "name" in item && item.name === t("profiles.title")),
		).toBe(true);
		setLocal("en");

		renderActions(findRow(t("profiles.title"))).get(t("profiles.add"))!();
		const { name, save } = await renderEditor(t("profiles.add"), "ltr");
		expect(tab.getControlValue("dailyNoteFormat")).toBeUndefined();
		expect(tab.getControlValue("monthlyNoteNaming")).toBeUndefined();
		expect(tab.getControlValue("yearlyNoteNaming")).toBeUndefined();
		const inputs = folderRows(tab.getSettingDefinitions()).map((item) => renderRequiredInput(item));
		expect(inputs).toHaveLength(5);
		for (const field of [name, ...inputs]) {
			expect(field.initial).toBe("");
			expect(field.attrs.get("aria-required")).toBe("true");
			expect(field.attrs.get("aria-invalid")).toBe("false");
		}

		await save();
		expect(saveData).not.toHaveBeenCalled();
		for (const field of [name, ...inputs]) expect(field.attrs.get("aria-invalid")).toBe("true");
		name.change("   ");
		expect(name.attrs.get("aria-invalid")).toBe("true");
		name.change("Work");
		expect(name.attrs.get("aria-invalid")).toBe("false");

		for (const [index, field] of inputs.entries()) {
			const kind = kinds[index];
			expect(field.attrs.get("aria-invalid")).toBe("true");
			field.change("Work/" + personal.notes[`${kind}NotesPath`]);
			expect(field.attrs.get("aria-invalid")).toBe("false");
		}
		inputs[0].change("");
		expect(inputs[0].attrs.get("aria-invalid")).toBe("true");
		await save();
		expect(saveData).not.toHaveBeenCalled();
		inputs[0].change("Work/" + personal.notes.dailyNotesPath);
		expect(inputs[0].attrs.get("aria-invalid")).toBe("false");
		await tab.setControlValue("dailyTemplatePath", "Templates/work.md");
		await save();
		expect(saveData).toHaveBeenCalledOnce();
		expect(profiles(plugin.setting)[1]).toMatchObject({
			name: "Work",
			notes: { dailyTemplatePath: "Templates/work.md", weeklyTemplatePath: "" },
		});

		const workActions = renderActions(findRow("Work"));
		expect([...workActions.keys()]).toEqual([t("profiles.edit"), "trash"]);
		setLocal("fa");
		renderActions(findRow("Work")).get(t("profiles.edit"))!();
		(await renderEditor(t("profiles.edit"), "rtl")).cancel();
		setLocal("en");
		const confirm = vi.spyOn(confirmModal, "default").mockResolvedValue(true);
		try {
			await renderActions(findRow("Work")).get("trash")!();
			expect(profiles(plugin.setting)).toEqual([personal]);
			expect(plugin.activeProfileId).toBe(personal.id);
		} finally {
			confirm.mockRestore();
		}
	} finally {
		cleanups.forEach((cleanup) => cleanup());
		setLocal("en");
	}
});

it("shows only configurable note naming settings", () => {
	const { plugin } = lifecycle();
	const [group] = getNameSettings(plugin);
	expect(
		"items" in group && group.items?.map((item) => "control" in item && item.control?.key),
	).toEqual(["dailyNoteFormat", "weekCalculation", "monthlyNoteNaming", "yearlyNoteNaming"]);
});

it("shows calendar controls without a heading and keeps all holiday toggles under Events", async () => {
	const { plugin, saveData } = lifecycle();
	const cleanups: (() => void)[] = [];
	plugin.register = (fn) => {
		cleanups.push(fn);
	};
	const tab = new CalendarSettingTab(plugin.app, plugin);
	tab.update = vi.fn();
	const visibleGroups = (activeTab: "calendars" | "events") => {
		Object.assign(tab, { activeTab });
		return tab
			.getSettingDefinitions()
			.filter((item): item is SettingDefinitionGroup => "items" in item)
			.filter((group) => typeof group.visible === "function" && group.visible());
	};
	try {
		for (const locale of ["fa", "en"] as const) {
			setLocal(locale);
			expect(t("setting.tabs.events")).toBe(locale === "fa" ? "مناسبت‌ها" : "Events");
			const calendars = visibleGroups("calendars");
			expect(calendars).toHaveLength(1);
			expect(calendars[0]).not.toHaveProperty("heading");
			const events = visibleGroups("events");
			expect(events.map((group) => group.heading)).toEqual([
				t("setting.sections.events"),
				t("setting.sections.holidays"),
			]);
			expect(events[1].items?.map((item) => "control" in item && item.control?.key)).toEqual([
				"showHolidays",
				"weekendDays.saturday",
				"weekendDays.sunday",
				"weekendDays.monday",
				"weekendDays.tuesday",
				"weekendDays.wednesday",
				"weekendDays.thursday",
				"weekendDays.friday",
			]);
		}
		expect(saveData).not.toHaveBeenCalled();
		await tab.setControlValue("showHolidays", false);
		await tab.setControlValue("weekendDays.saturday", true);
		await plugin.loadSetting();
		expect(tab.getControlValue("showHolidays")).toBe(false);
		expect(tab.getControlValue("weekendDays.saturday")).toBe(true);
		expect(tab.getControlValue("weekendDays.friday")).toBe(true);
	} finally {
		cleanups.forEach((fn) => fn());
		setLocal("en");
	}
});

it("marks the settings container for stable scrollbar gutter and centers tabs in CSS", () => {
	const { plugin } = lifecycle();
	const cleanups: (() => void)[] = [];
	plugin.register = (fn) => {
		cleanups.push(fn);
	};
	const tab = new CalendarSettingTab(plugin.app, plugin);
	const container = new HeaderNode("div");
	tab.containerEl = container as unknown as HTMLElement;

	tab.getSettingDefinitions();
	expect(container.classes.has("persian-calendar")).toBe(true);
	expect(container.classes.has("persian-calendar-settings")).toBe(true);

	cleanups.forEach((fn) => fn());
	const css = fs.readFileSync(
		path.resolve(process.cwd(), "src/styles/sections/setting.css"),
		"utf8",
	);
	expect(css).toMatch(/\.persian-calendar-settings[\s\S]*?scrollbar-gutter:\s*stable/);
	expect(css).toMatch(/\.persian-calendar-settings-tabs\s*\{[^}]*justify-content:\s*center/);
	expect(css).toMatch(/\.persian-calendar-banner\s*\{[^}]*overflow:\s*hidden/);
	expect(css).toMatch(
		/\.persian-calendar-banner::after\s*\{[^}]*persian-calendar-banner-shimmer\s+4s\s+ease-in-out\s+infinite/,
	);
	expect(css).toMatch(/@keyframes\s+persian-calendar-banner-shimmer\s*\{/);
});

function makeFolder(folderPath: string, root = false): TFolder {
	const folder = new TFolder();
	folder.path = folderPath;
	folder.name = folderPath.split("/").pop() ?? "";
	folder.isRoot = () => root;
	return folder;
}

it("suggests vault folders with nested paths and integrates with ProfileEditorPage validation", async () => {
	const { plugin, personal, saveData } = lifecycle();
	const folders = [
		makeFolder("/", true),
		makeFolder("Work/Journal/Daily"),
		makeFolder("Journal"),
		makeFolder("Journal/1405/Daily"),
		makeFolder("Archive"),
	];
	(plugin.app as unknown as { vault: { getAllFolders: () => TFolder[] } }).vault = {
		getAllFolders: () => folders,
	};

	const inputEl = { value: "", addClass: vi.fn(), setAttribute: vi.fn() };
	const folderSuggest = new FolderSuggest(plugin.app, inputEl as unknown as HTMLInputElement);
	expect(folderSuggest.getSuggestions("").map((f) => f.path)).toEqual([
		"Archive",
		"Journal",
		"Journal/1405/Daily",
		"Work/Journal/Daily",
	]);
	expect(folderSuggest.getSuggestions("Journal/1405").map((f) => f.path)).toEqual([
		"Journal/1405/Daily",
	]);
	const rendered = { setText: vi.fn() };
	folderSuggest.renderSuggestion(folders[3], rendered as unknown as HTMLElement);
	expect(rendered.setText).toHaveBeenCalledWith("Journal/1405/Daily");

	const closeSpy = vi.spyOn(AbstractInputSuggest.prototype, "close");
	const originalOnSelect = Object.getOwnPropertyDescriptor(
		AbstractInputSuggest.prototype,
		"onSelect",
	)?.value as <T>(
		this: AbstractInputSuggest<T>,
		cb: (value: T, evt: MouseEvent | KeyboardEvent) => unknown,
	) => AbstractInputSuggest<T>;
	const createdSuggests: FolderSuggest[] = [];
	const onSelectSpy = vi
		.spyOn(AbstractInputSuggest.prototype, "onSelect")
		.mockImplementation(function (this: FolderSuggest, cb) {
			createdSuggests.push(this);
			return originalOnSelect.call(this, cb);
		});

	try {
		const container = new HeaderNode("div");
		const page = new ProfileEditorPage(plugin, vi.fn());
		const defs = page.getSettingDefinitions(container as unknown as HTMLElement);

		const nameField = renderRequiredInput(defs[0]);
		expect(createdSuggests).toHaveLength(0);

		const pathInputs = folderRows(defs).map((item) => {
			let currentValue = "";
			const attrs = new Map<string, string>();
			const input = {
				inputEl: {
					addClass: vi.fn(),
					setAttribute: (key: string, value: string) => attrs.set(key, value),
				},
				setValue(value: string) {
					currentValue = value;
					return this;
				},
				onChange(callback: (value: string) => void) {
					input.triggerChange = callback;
					return this;
				},
				triggerChange: (_value: string) => {},
			};
			const setting = {
				nameEl: { textContent: "name" in item ? item.name : "" },
				addText: (render: (component: typeof input) => void) => render(input),
			};
			const cleanup =
				"render" in item
					? item.render!(setting as unknown as Setting, {} as SettingGroup)
					: undefined;
			return {
				attrs,
				getValue: () => currentValue,
				change: (v: string) => input.triggerChange(v),
				cleanup,
			};
		});

		expect(createdSuggests).toHaveLength(5);

		// Trigger validation error first, then clear via keyboard/mouse suggestion selection
		nameField.change("Custom");
		const dailyInput = pathInputs[0];
		expect(dailyInput.attrs.get("aria-invalid")).toBe("false");

		// Simulate mouse selection on daily path suggest
		createdSuggests[0].selectSuggestion(folders[3], { type: "click" } as MouseEvent);
		expect(dailyInput.getValue()).toBe("Journal/1405/Daily");
		expect(page.getControlValue("dailyNotesPath")).toBe("Journal/1405/Daily");
		expect(dailyInput.attrs.get("aria-invalid")).toBe("false");
		expect(closeSpy).toHaveBeenCalled();

		// User can continue typing dynamic tokens after selecting a folder
		dailyInput.change("Journal/1405/Daily/[jYYYY]");
		expect(page.getControlValue("dailyNotesPath")).toBe("Journal/1405/Daily/[jYYYY]");

		// Simulate keyboard Enter selection on weekly path suggest
		createdSuggests[1].selectSuggestion(folders[2], {
			type: "keydown",
			key: "Enter",
		} as KeyboardEvent);
		expect(pathInputs[1].getValue()).toBe("Journal");
		expect(page.getControlValue("weeklyNotesPath")).toBe("Journal");

		for (const field of pathInputs) field.cleanup?.();
		expect(closeSpy.mock.calls.length).toBeGreaterThanOrEqual(7);
		expect(saveData).not.toHaveBeenCalled();
		expect(profiles(plugin.setting)).toEqual([personal]);
	} finally {
		onSelectSpy.mockRestore();
		closeSpy.mockRestore();
	}
});

it("rejects malformed settings before automatic migration writes", async () => {
	const { plugin, saveData } = lifecycle();
	for (const data of [
		false,
		[],
		23,
		"bad",
		{ weekendDays: null },
		{ weekendDays: { friday: "no" } },
		{ vaultEventSources: null },
		{ vaultEventSources: [null] },
		{ vaultEventSources: [{ path: "a.md", calendar: "bad", id: "a", enabled: true }] },
		{ weeklyNotesPath: null },
		{ weeklyNotesPath: "../Outside" },
		{ dailyTemplatePath: "a/../b" },
		{ dailyTemplatePath: 2 },
		{ weekCalculation: "bad" },
		{ askForDeleteNote: null },
		{ bracketedPathPatternsMigrated: 1 },
	]) {
		(plugin as PersianCalendarPlugin).loadData = async () => data;
		await expect(plugin.loadSetting()).rejects.toThrow(
			/data.json|weekendDays|vaultEventSources|weeklyNotesPath|dailyTemplatePath|weekCalculation|askForDeleteNote|bracketedPathPatternsMigrated/,
		);
	}
	expect(saveData).not.toHaveBeenCalled();
});
it("isolates weekday defaults and preserves extensions across reload", () => {
	const a = applySettingsMigrations(null);
	a.weekendDays.friday = false;
	expect(applySettingsMigrations(null).weekendDays.friday).toBe(true);
	a.vaultEventSources.push({ id: "a", path: "a.md", enabled: true, calendar: "jalali" });
	const next = applySettingsMigrations({ other: 42, weekendDays: { saturday: true } });
	expect(next).toMatchObject({
		other: 42,
		weekendDays: { saturday: true, friday: true },
		vaultEventSources: [],
	});
	expect(applySettingsMigrations(next)).toEqual(next);
});
it("persists accepted edits across cleanup and recovers after a queued failure", async () => {
	vi.stubGlobal("window", globalThis);
	try {
		const { plugin, personal, saveData } = lifecycle();
		const gate = deferred<void>();
		saveData.mockImplementationOnce(() => gate.promise);
		let cleanup = () => {};
		const change = createSettingChangeHandler(plugin, vi.fn(), (fn) => {
			cleanup = fn;
		});
		const old = plugin.setting.timeline;
		const first = plugin.saveProfiles([personal], undefined);
		const sort = plugin.toggleTimelineSortOrder();
		const edit = change("dailyNoteFormat", "jYYYY-jMM-jDD");
		cleanup();
		gate.reject(Error("disk"));
		await expect(first).rejects.toThrow("disk");
		await Promise.all([edit, sort]);
		expect(plugin.setting.profiles).toBeUndefined();
		await expect(plugin.saveTimelinePreferences(old, old)).rejects.toThrow();
		expect(saveData).toHaveBeenCalledTimes(3);
		await plugin.loadSetting();
		expect(plugin.setting.dailyNoteFormat).toBe("jYYYY-jMM-jDD");
		expect(plugin.setting.timeline.oldestFirst).toBe(true);
		await plugin.saveProfiles([personal], undefined);
	} finally {
		vi.unstubAllGlobals();
	}
});

it("reports a rejected naming write and serializes rapid edits with an ordinary save", async () => {
	vi.useFakeTimers();
	vi.stubGlobal("window", globalThis);
	const notice = vi.spyOn(notices, "default");
	try {
		const { plugin, personal, saveData } = lifecycle();
		const change = createSettingChangeHandler(plugin, vi.fn());
		saveData.mockRejectedValueOnce(Error("disk"));
		await change("dailyNoteFormat", "YYYY.MM.DD");
		expect(notice).toHaveBeenCalledExactlyOnceWith(t("notice.error.saveSettings"));
		await Promise.all([
			change("dailyNoteFormat", "YYYY-MM-DD"),
			change("showHolidays", false),
			change("dailyNoteFormat", "jYYYY.jMM.jDD"),
		]);
		await plugin.saveProfiles([personal], undefined);
		await plugin.loadSetting();
		expect(plugin.setting).toMatchObject({ dailyNoteFormat: "jYYYY.jMM.jDD", showHolidays: false });
	} finally {
		notice.mockRestore();
		vi.useRealTimers();
		vi.unstubAllGlobals();
	}
});

describe("default profile renaming and inline validation", () => {
	function renderDomEditor(page: ProfileEditorPage) {
		const container = new HeaderNode("div");
		const defs = page.getSettingDefinitions(container as unknown as HTMLElement);
		const renderField = (item: SettingDefinitionItem) => {
			const settingEl = new HeaderNode("div", container, { cls: "setting-item" });
			container.children.push(settingEl);
			const inputEl = new HeaderNode("input", settingEl);
			const attrs = new Map<string, string>();
			const focused = vi.fn();
			const input = {
				inputEl: {
					addClass: (cls: string) => inputEl.addClass(cls),
					setAttribute: (key: string, value: string) => {
						attrs.set(key, value);
						inputEl.setAttribute(key, value);
					},
					removeAttribute: (key: string) => {
						attrs.delete(key);
						inputEl.removeAttribute(key);
					},
					focus: focused,
				},
				setValue: () => input,
				onChange: (cb: (v: string) => void) => {
					change = cb;
					return input;
				},
			};
			let change: (v: string) => void = () => {};
			const setting = {
				settingEl,
				setClass: (cls: string) => settingEl.addClass(cls),
				nameEl: { textContent: "name" in item ? item.name : "" },
				addText: (cb: (component: typeof input) => void) => cb(input),
			};
			const cleanup =
				"render" in item
					? item.render!(setting as unknown as Setting, {} as SettingGroup)
					: undefined;
			const errorEl = () =>
				settingEl.children.find((child) =>
					child.classes.has("persian-calendar-profile-field-error"),
				);
			return {
				attrs,
				focused,
				change: (value: string) => change(value),
				errorEl,
				cleanup,
			};
		};
		const name = renderField(defs[0]);
		const paths = folderRows(defs).map(renderField);
		return {
			container,
			name,
			paths,
			flushHeader: async () => {
				await Promise.resolve();
				const header = container.children.find((node) => node.tag === "header");
				const formError = header?.children.find((node) =>
					node.classes.has("persian-calendar-profile-form-error"),
				);
				return { header, formError };
			},
			commit: () => (page as unknown as { commit: () => Promise<void> }).commit(),
		};
	}

	function collectText(node?: HeaderNode): string {
		if (!node) return "";
		return node.textContent + node.children.map(collectText).join("");
	}

	function findNodes(node: HeaderNode | undefined, pred: (n: HeaderNode) => boolean): HeaderNode[] {
		if (!node) return [];
		const out: HeaderNode[] = pred(node) ? [node] : [];
		for (const child of node.children) out.push(...findNodes(child, pred));
		return out;
	}

	it("renames the default profile from flat and multi-profile settings and persists across restart", async () => {
		setLocal("fa");
		try {
			const { plugin, personal, work, saveData } = lifecycle();
			await plugin.loadSetting();
			expect(plugin.setting.profiles).toBeUndefined();
			const originalNotes = structuredClone(personal.notes);
			const defaultProfile = profiles(plugin.setting)[0];
			expect(defaultProfile.id).toBe("default");
			expect(defaultProfile.name).toBe(t("profiles.default"));

			// Rename default profile from flat settings (active).
			const renameFromFlat = new ProfileEditorPage(plugin, vi.fn(), defaultProfile);
			renameFromFlat.setControlValue("profileName", "  شخصی  ");
			await (renameFromFlat as unknown as { commit: () => Promise<void> }).commit();

			expect(saveData).toHaveBeenCalledTimes(1);
			expect(plugin.activeProfileId).toBe("default");
			expect(profiles(plugin.setting)[0]).toEqual({
				id: "default",
				name: "شخصی",
				notes: originalNotes,
				weeklyNotesEnabled: true,
				monthlyNotesEnabled: true,
				seasonalNotesEnabled: true,
				yearlyNotesEnabled: true,
			});

			// Restart and verify persistence.
			await plugin.loadSetting();
			expect(plugin.activeProfileId).toBe("default");
			expect(profiles(plugin.setting)[0]).toEqual({
				id: "default",
				name: "شخصی",
				notes: originalNotes,
				weeklyNotesEnabled: true,
				monthlyNotesEnabled: true,
				seasonalNotesEnabled: true,
				yearlyNotesEnabled: true,
			});

			// Add a second profile, switch active to it, then rename the inactive default profile.
			await plugin.saveProfiles([profiles(plugin.setting)[0], work], plugin.setting.profiles);
			plugin.selectProfile(work.id);
			expect(plugin.activeProfileId).toBe(work.id);

			const renameInactive = new ProfileEditorPage(plugin, vi.fn(), profiles(plugin.setting)[0]);
			renameInactive.setControlValue("profileName", "Work / شخصی");
			await (renameInactive as unknown as { commit: () => Promise<void> }).commit();

			await plugin.loadSetting();
			expect(plugin.activeProfileId).toBe(work.id);
			expect(profiles(plugin.setting)[0]).toEqual({
				id: "default",
				name: "Work / شخصی",
				notes: originalNotes,
				weeklyNotesEnabled: true,
				monthlyNotesEnabled: true,
				seasonalNotesEnabled: true,
				yearlyNotesEnabled: true,
			});
			expect(profiles(plugin.setting)[1]).toEqual(work);

			// Rename active non-default profile and preserve selection and notes.
			const renameActive = new ProfileEditorPage(plugin, vi.fn(), profiles(plugin.setting)[1]);
			renameActive.setControlValue("profileName", "دفتر Office");
			await (renameActive as unknown as { commit: () => Promise<void> }).commit();

			await plugin.loadSetting();
			expect(plugin.activeProfileId).toBe(work.id);
			expect(profiles(plugin.setting)[1]).toEqual({ ...work, name: "دفتر Office" });
		} finally {
			setLocal("en");
		}
	});

	it("validates empty, whitespace, duplicate, Unicode, and mixed-language names inline and clears errors on fix", async () => {
		setLocal("en");
		const { plugin, personal, work, saveData } = lifecycle();
		await plugin.saveProfiles([personal, work], undefined);
		const notice = vi.spyOn(notices, "default");
		try {
			const page = new ProfileEditorPage(plugin, vi.fn(), profiles(plugin.setting)[0]);
			const editor = renderDomEditor(page);
			await editor.flushHeader();

			// Empty name
			editor.name.change("");
			await editor.commit();
			expect(saveData).toHaveBeenCalledTimes(1);
			expect(editor.name.attrs.get("aria-invalid")).toBe("true");
			expect(editor.name.attrs.get("aria-describedby")).toBe(
				"persian-calendar-profile-error-profileName",
			);
			expect(editor.name.focused).toHaveBeenCalledOnce();
			expect(collectText(editor.name.errorEl())).toContain(t("profiles.nameRequired"));
			expect("hidden" in (editor.name.errorEl()?.attrs ?? {})).toBe(false);

			// Whitespace-only name stays invalid
			editor.name.change("   \t  ");
			expect(editor.name.attrs.get("aria-invalid")).toBe("true");
			expect(collectText(editor.name.errorEl())).toContain(t("profiles.nameRequired"));

			// Duplicate name (case-insensitive + surrounding whitespace)
			editor.name.change("  work  ");
			expect(editor.name.attrs.get("aria-invalid")).toBe("true");
			expect(collectText(editor.name.errorEl())).toContain(t("profiles.nameDuplicate"));
			await editor.commit();
			expect(saveData).toHaveBeenCalledTimes(1);
			expect(notice).not.toHaveBeenCalled();

			// Unicode NFC/NFD equivalence is treated as duplicate
			const decomposed = "cafe\u0301";
			const composed = "caf\u00e9";
			expect(normalizeProfileName(decomposed)).toBe(normalizeProfileName(composed));
			const nfcCheck = validateProfileDraft(
				plugin.setting,
				{ ...personal, name: decomposed },
				[personal, { ...work, name: composed }],
				true,
			);
			expect(nfcCheck.some((issue) => issue.code === "nameDuplicate")).toBe(true);

			// Valid mixed-language name clears the error immediately and saves cleanly
			editor.name.change("Personal / شخصی");
			expect(editor.name.attrs.get("aria-invalid")).toBe("false");
			expect(editor.name.attrs.has("aria-describedby")).toBe(false);
			expect("hidden" in (editor.name.errorEl()?.attrs ?? {})).toBe(true);

			await editor.commit();
			expect(saveData).toHaveBeenCalledTimes(2);
			expect(profiles(plugin.setting)[0].name).toBe("Personal / شخصی");
			expect(notice).not.toHaveBeenCalled();
		} finally {
			notice.mockRestore();
		}
	});

	it("renders contextual bidi-safe inline errors for invalid and overlapping paths in RTL and LTR", async () => {
		const { plugin, personal, work, saveData } = lifecycle();
		await plugin.saveProfiles([personal, { ...work, name: "Work / کار" }], undefined);

		for (const locale of ["fa", "en"] as const) {
			setLocal(locale);
			const dir = locale === "fa" ? "rtl" : "ltr";
			const page = new ProfileEditorPage(plugin, vi.fn(), profiles(plugin.setting)[0]);
			const editor = renderDomEditor(page);
			await editor.flushHeader();

			// Invalid folder path
			editor.paths[0].change("../Outside");
			await editor.commit();
			expect(editor.paths[0].attrs.get("aria-invalid")).toBe("true");
			expect(editor.paths[0].errorEl()?.attrs.dir).toBe(dir);
			expect(collectText(editor.paths[0].errorEl())).toContain(t("profiles.pathInvalid"));

			// Overlapping path isolates profile name (dir=auto) and path (dir=ltr)
			const overlapPath = work.notes.dailyNotesPath;
			editor.paths[0].change(overlapPath);
			expect(editor.paths[0].attrs.get("aria-invalid")).toBe("true");
			const bdis = findNodes(editor.paths[0].errorEl(), (node) => node.tag === "bdi");
			expect(bdis.map((node) => [node.attrs.dir, node.textContent])).toEqual([
				["auto", "Work / کار"],
				["ltr", overlapPath],
			]);

			// Resolving path clears error immediately
			editor.paths[0].change(personal.notes.dailyNotesPath);
			expect(editor.paths[0].attrs.get("aria-invalid")).toBe("false");
			expect("hidden" in (editor.paths[0].errorEl()?.attrs ?? {})).toBe(true);
		}
		expect(saveData).toHaveBeenCalledTimes(1);
		setLocal("en");
	});

	it("shows save failures inline in the header banner and clears on subsequent edit", async () => {
		setLocal("en");
		const { plugin, personal, saveData } = lifecycle();
		await plugin.saveProfiles([personal], undefined);
		saveData.mockRejectedValueOnce(Error("disk full"));

		const page = new ProfileEditorPage(plugin, vi.fn(), profiles(plugin.setting)[0]);
		const editor = renderDomEditor(page);
		const { formError } = await editor.flushHeader();
		expect("hidden" in (formError?.attrs ?? {})).toBe(true);

		editor.name.change("Renamed");
		await editor.commit();
		expect("hidden" in (formError?.attrs ?? {})).toBe(false);
		expect(collectText(formError)).toBe("disk full");

		// Editing clears the stale save error
		editor.name.change("Renamed 2");
		expect("hidden" in (formError?.attrs ?? {})).toBe(true);

		// Retrying succeeds
		await editor.commit();
		expect(profiles(plugin.setting)[0].name).toBe("Renamed 2");
	});

	it("reports template conflicts and uses logical CSS properties for inline errors", () => {
		const { s, personal } = fixture();
		s.profiles = profilePatch([personal]).profiles;
		const draft = {
			...personal,
			notes: {
				...personal.notes,
				dailyTemplatePath: "Journal/1405/Daily/2026-03-21.md",
			},
		};
		const issues = validateProfileDraft(s, draft, [personal], true);
		expect(issues.some((issue) => issue.code === "templateConflict")).toBe(true);

		const css = fs.readFileSync(
			path.resolve(process.cwd(), "src/styles/sections/setting.css"),
			"utf8",
		);
		const errorBlock = css.slice(css.indexOf(".persian-calendar-profile-field"));
		expect(errorBlock).toContain("border-inline-start");
		expect(errorBlock).toContain("padding-inline");
		expect(errorBlock).toContain("margin-block-start");
		expect(errorBlock).toContain("text-align: start");
		expect(errorBlock).toContain("overflow-wrap: anywhere");
		expect(errorBlock).not.toMatch(/\b(border|padding|margin)-(left|right)\b/);
		expect(errorBlock).not.toMatch(/text-align:\s*(left|right)/);
	});

	it("configures periodic note enablement only inside profiles, persists independently, hides fields, excludes validation, and restores saved paths", async () => {
		const { plugin, work, saveData, filesChanged } = lifecycle();
		await plugin.loadSetting();
		expect(plugin.setting.weeklyNotesEnabled).toBe(true);
		expect(plugin.setting.monthlyNotesEnabled).toBe(true);
		expect(plugin.setting.seasonalNotesEnabled).toBe(true);
		expect(plugin.setting.yearlyNotesEnabled).toBe(true);

		// General settings do not expose periodic note enablement toggles
		const generalKeys = getGeneralSettings().flatMap((group) =>
			"items" in group && group.items
				? group.items.map((item) => ("control" in item ? item.control?.key : undefined))
				: [],
		);
		for (const key of [
			"weeklyNotesEnabled",
			"monthlyNotesEnabled",
			"seasonalNotesEnabled",
			"yearlyNotesEnabled",
			"showWeeklyNotes",
			"showSeasonalNotes",
		]) {
			expect(generalKeys).not.toContain(key);
		}

		// Create second profile with only daily and weekly enabled; disabled folders stay blank and pass validation
		const onChange = vi.fn();
		const page = new ProfileEditorPage(plugin, vi.fn(), undefined, onChange);
		page.setControlValue("profileName", work.name);
		page.setControlValue("dailyNotesPath", work.notes.dailyNotesPath);
		page.setControlValue("weeklyNotesPath", work.notes.weeklyNotesPath);
		page.setControlValue("monthlyNotesPath", "../invalid-disabled-path");
		page.setControlValue("monthlyTemplatePath", "bad-template.txt");
		page.setControlValue("seasonalTemplatePath", "also-bad.txt");
		page.setControlValue("yearlyNotesPath", "Journal/[jYYYY]"); // overlaps default, ignored while disabled

		for (const key of [
			"weeklyNotesEnabled",
			"monthlyNotesEnabled",
			"seasonalNotesEnabled",
			"yearlyNotesEnabled",
		]) {
			expect(page.getControlValue(key)).toBe(true);
		}

		page.setControlValue("monthlyNotesEnabled", false);
		page.setControlValue("seasonalNotesEnabled", false);
		page.setControlValue("yearlyNotesEnabled", false);
		expect(onChange).toHaveBeenCalledTimes(3);

		const container = new HeaderNode("div") as unknown as HTMLElement;
		for (const locale of ["fa", "en"] as const) {
			setLocal(locale);
			const { setting } = locale === "fa" ? fa : en;
			const [, periodicGroup] = page.getSettingDefinitions(container);
			expect(periodicGroup).toEqual({
				type: "group",
				heading: setting.sections.periodicNotes,
				items: (["weekly", "monthly", "seasonal", "yearly"] as const).map((kind) => ({
					name: setting.periodicNotes[kind],
					control: { type: "toggle", key: `${kind}NotesEnabled` },
				})),
			});
		}
		const groups = page.getSettingDefinitions(container).slice(2);
		expect(groups).toHaveLength(2);
		expect(groups[0]).toMatchObject({ heading: "Daily Notes" });
		expect(groups[1]).toMatchObject({ heading: "Weekly Notes" });
		page.setControlValue("weeklyNotesEnabled", false);
		const dailyOnly = page.getSettingDefinitions(container).slice(2);
		expect(dailyOnly).toHaveLength(1);
		page.setControlValue("weeklyNotesEnabled", true);

		// Save succeeds even though disabled monthly/seasonal/yearly paths and templates are invalid or overlapping
		await (page as unknown as { commit: () => Promise<void> }).commit();
		expect(saveData).toHaveBeenCalledTimes(1);
		expect(filesChanged).toHaveBeenCalledTimes(1);

		await plugin.loadSetting();
		let [savedDefault, savedWork] = profiles(plugin.setting);
		expect(savedDefault.weeklyNotesEnabled).toBe(true);
		expect(savedDefault.monthlyNotesEnabled).toBe(true);
		expect(savedDefault.seasonalNotesEnabled).toBe(true);
		expect(savedDefault.yearlyNotesEnabled).toBe(true);
		expect(savedWork.weeklyNotesEnabled).toBe(true);
		expect(savedWork.monthlyNotesEnabled).toBe(false);
		expect(savedWork.seasonalNotesEnabled).toBe(false);
		expect(savedWork.yearlyNotesEnabled).toBe(false);
		// Saved paths and templates are preserved internally
		expect(savedWork.notes.monthlyNotesPath).toBe("../invalid-disabled-path");
		expect(savedWork.notes.monthlyTemplatePath).toBe("bad-template.txt");

		// Re-enabling restores the preserved values and exposes them in settings again
		const editWork = new ProfileEditorPage(plugin, vi.fn(), savedWork);
		editWork.setControlValue("monthlyNotesEnabled", true);
		expect(editWork.getControlValue("monthlyNotesPath")).toBe("../invalid-disabled-path");
		expect(editWork.getControlValue("monthlyTemplatePath")).toBe("bad-template.txt");
		const reenabledDefs = editWork.getSettingDefinitions(
			new HeaderNode("div") as unknown as HTMLElement,
		);
		const reenabledTemplateKeys = reenabledDefs.slice(2).map((group) => {
			const item = "items" in group ? group.items?.[1] : undefined;
			return item && "control" in item ? item.control?.key : undefined;
		});
		expect(reenabledTemplateKeys).toEqual([
			"dailyTemplatePath",
			"weeklyTemplatePath",
			"monthlyTemplatePath",
		]);

		// Validation rejects the restored invalid monthly path/template once re-enabled
		const reenabledIssues = validateProfileDraft(
			plugin.setting,
			{ ...savedWork, monthlyNotesEnabled: true },
			[savedDefault, savedWork],
			true,
		);
		expect(reenabledIssues.some((issue) => issue.field === "monthlyNotesPath")).toBe(true);
		expect(reenabledIssues.some((issue) => issue.field === "monthlyTemplatePath")).toBe(true);

		// Fixing and disabling weekly on default profile preserves full isolation
		editWork.setControlValue("monthlyNotesPath", work.notes.monthlyNotesPath);
		editWork.setControlValue("monthlyTemplatePath", "Templates/Monthly.md");
		await (editWork as unknown as { commit: () => Promise<void> }).commit();
		expect(filesChanged).toHaveBeenCalledTimes(2);

		const editDefault = new ProfileEditorPage(plugin, vi.fn(), savedDefault);
		editDefault.setControlValue("weeklyNotesEnabled", false);
		await (editDefault as unknown as { commit: () => Promise<void> }).commit();

		await plugin.loadSetting();
		[savedDefault, savedWork] = profiles(plugin.setting);
		expect(savedDefault.weeklyNotesEnabled).toBe(false);
		expect(savedDefault.monthlyNotesEnabled).toBe(true);
		expect(savedWork.weeklyNotesEnabled).toBe(true);
		expect(savedWork.monthlyNotesEnabled).toBe(true);
		expect(savedWork.seasonalNotesEnabled).toBe(false);
		expect(savedWork.yearlyNotesEnabled).toBe(false);

		// Rejects non-boolean profile enablement flags
		expect(() =>
			validateProfiles({
				...plugin.setting,
				profiles: {
					...plugin.setting.profiles!,
					additional: [{ ...savedWork, weeklyNotesEnabled: "no" as unknown as boolean }],
				},
			}),
		).toThrow();
	});

	it("migrates legacy showWeeklyNotes and showSeasonalNotes per profile and defaults monthly and yearly to enabled", async () => {
		const { s, personal, work } = fixture();
		const legacy = {
			...s,
			showWeeklyNotes: false,
			showSeasonalNotes: true,
			profiles: {
				version: 1,
				defaultProfile: { id: personal.id, name: personal.name },
				additional: [
					{
						id: work.id,
						name: work.name,
						notes: { ...work.notes, seasonalNotesPath: "" },
						showWeeklyNotes: true,
						showSeasonalNotes: false,
					},
				],
			},
		} as Record<string, unknown>;
		delete legacy.weeklyNotesEnabled;
		delete legacy.monthlyNotesEnabled;
		delete legacy.seasonalNotesEnabled;
		delete legacy.yearlyNotesEnabled;

		const migrated = applySettingsMigrations(legacy);
		expect(migrated.weeklyNotesEnabled).toBe(false);
		expect(migrated.monthlyNotesEnabled).toBe(true);
		expect(migrated.seasonalNotesEnabled).toBe(true);
		expect(migrated.yearlyNotesEnabled).toBe(true);
		expect("showWeeklyNotes" in migrated).toBe(false);
		expect("showSeasonalNotes" in migrated).toBe(false);

		const [migratedDefault, migratedWork] = profiles(migrated);
		expect(migratedDefault.weeklyNotesEnabled).toBe(false);
		expect(migratedDefault.monthlyNotesEnabled).toBe(true);
		expect(migratedDefault.seasonalNotesEnabled).toBe(true);
		expect(migratedDefault.yearlyNotesEnabled).toBe(true);
		expect(migratedWork.weeklyNotesEnabled).toBe(true);
		expect(migratedWork.monthlyNotesEnabled).toBe(true);
		expect(migratedWork.seasonalNotesEnabled).toBe(false);
		expect(migratedWork.yearlyNotesEnabled).toBe(true);
		expect("showWeeklyNotes" in migratedWork).toBe(false);
		expect("showSeasonalNotes" in migratedWork).toBe(false);

		// Idempotent on second migration
		expect(applySettingsMigrations(migrated)).toEqual(migrated);

		// Rejects non-boolean legacy flags on root and additional profiles
		expect(() => applySettingsMigrations({ ...s, showWeeklyNotes: "false" })).toThrow();
		expect(() =>
			applySettingsMigrations({
				...legacy,
				profiles: {
					...(legacy.profiles as object),
					additional: [{ ...work, showSeasonalNotes: 0 }],
				},
			}),
		).toThrow();

		// loadSetting writes back migrated settings automatically
		const saveData = vi.fn(async () => {});
		const plugin = Object.assign(
			Object.create(PersianCalendarPlugin.prototype) as PersianCalendarPlugin,
			{
				app: {
					workspace: { getLeavesOfType: () => [] },
					loadLocalStorage: () => "default",
					saveLocalStorage: vi.fn(),
				},
				saveData,
				loadData: async () => structuredClone(legacy),
				setting: s,
				activeProfileId: "default",
			},
		);
		await plugin.loadSetting();
		expect(saveData).toHaveBeenCalledTimes(1);
		expect(plugin.setting.weeklyNotesEnabled).toBe(false);
		expect(plugin.setting.profiles?.additional[0].seasonalNotesEnabled).toBe(false);
	});
});

describe("profile alphabetical sorting and equal visual treatment in settings", () => {
	it("sorts English, Persian, and mixed names with locale awareness without mutating input", () => {
		const items = [
			{ id: "1", name: "Work" },
			{ id: "2", name: "گزارش" },
			{ id: "3", name: "alpha" },
			{ id: "4", name: "پروژه" },
			{ id: "5", name: "Beta" },
			{ id: "6", name: "برنامه" },
			{ id: "7", name: "چشم" },
			{ id: "8", name: "جشن" },
			{ id: "9", name: "کار" },
			{ id: "10", name: "ژاله" },
			{ id: "11", name: "زبان" },
		];
		const original = items.map((item) => item.id);

		const enSorted = sortProfilesByName(items, (item) => item.name, "en");
		expect(items.map((item) => item.id)).toEqual(original);
		expect(enSorted.map((item) => item.name)).toEqual([
			"alpha",
			"Beta",
			"Work",
			"برنامه",
			"پروژه",
			"جشن",
			"چشم",
			"زبان",
			"ژاله",
			"کار",
			"گزارش",
		]);

		const faSorted = sortProfilesByName(items, (item) => item.name, "fa");
		expect(faSorted.map((item) => item.name)).toEqual([
			"برنامه",
			"پروژه",
			"جشن",
			"چشم",
			"زبان",
			"ژاله",
			"کار",
			"گزارش",
			"alpha",
			"Beta",
			"Work",
		]);
		expect(
			sortProfilesByName(
				[{ name: "يد" }, { name: "یاد" }, { name: "كلاس" }, { name: "کار" }],
				(item) => item.name,
				"fa",
			).map((item) => item.name),
		).toEqual(["کار", "كلاس", "یاد", "يد"]);
		expect(
			sortProfilesByName([{ name: "item 10" }, { name: "item 2" }], (item) => item.name, "en").map(
				(item) => item.name,
			),
		).toEqual(["item 2", "item 10"]);
	});

	it("keeps the default profile first by stable ID and sorts remaining profiles alphabetically without mutating input", () => {
		const items = [
			{ id: "alpha", name: "Archive" },
			{ id: "custom-default", name: "Zebra" },
			{ id: "named-default", name: "Default" },
			{ id: "fa-1", name: "گزارش" },
			{ id: "fa-2", name: "پروژه" },
		];
		const original = items.map((item) => item.id);
		const sorted = sortProfilesByName(items, (item) => item.name, "en", {
			getId: (item) => item.id,
			defaultId: "custom-default",
		});
		expect(items.map((item) => item.id)).toEqual(original);
		expect(sorted.map((item) => item.id)).toEqual([
			"custom-default",
			"alpha",
			"named-default",
			"fa-2",
			"fa-1",
		]);
		const faSorted = sortProfilesByName(items, (item) => item.name, "fa", {
			getId: (item) => item.id,
			defaultId: "custom-default",
		});
		expect(faSorted.map((item) => item.id)).toEqual([
			"custom-default",
			"fa-2",
			"fa-1",
			"alpha",
			"named-default",
		]);
	});

	it("orders the default profile first in settings, sorts remaining rows alphabetically, preserves default-profile protection, and hides the active indicator", async () => {
		const { plugin, personal, work } = lifecycle();
		const alpha = { ...work, id: "alpha", name: "Archive", notes: { ...work.notes } };
		const zeta = { ...work, id: "zeta", name: "Zebra", notes: { ...work.notes } };
		for (const kind of kinds) {
			alpha.notes[`${kind}NotesPath`] = "Archive/" + personal.notes[`${kind}NotesPath`];
			zeta.notes[`${kind}NotesPath`] = "Zebra/" + personal.notes[`${kind}NotesPath`];
		}
		await plugin.saveProfiles([personal, zeta, alpha], undefined);
		plugin.activeProfileId = alpha.id;

		const inspectRows = () => {
			const defs = getProfileSettings(plugin, vi.fn(), vi.fn()).slice(1);
			return defs.map((item) => {
				const descs: string[] = [];
				const buttons: string[] = [];
				let icon = "";
				const btn = {
					setButtonText(text: string) {
						buttons.push(text);
						return this;
					},
					setIcon(name: string) {
						icon = name;
						return this;
					},
					setTooltip() {
						return this;
					},
					onClick() {
						return this;
					},
				};
				const setting = {
					setClass: vi.fn(),
					setDesc: (desc: string) => descs.push(desc),
					nameEl: { empty: vi.fn(), createEl: vi.fn() },
					addButton: (cb: (b: typeof btn) => void) => cb(btn),
					addExtraButton: (cb: (b: typeof btn) => void) => {
						cb(btn);
						buttons.push(icon);
					},
				};
				if ("render" in item) item.render!(setting as unknown as Setting, {} as SettingGroup);
				return {
					name: "name" in item ? item.name : "",
					desc: descs.join("|"),
					hasDelete: buttons.includes("trash"),
				};
			});
		};

		try {
			// Default profile always appears first even though "Archive" sorts before "Default",
			// and active non-default profile ("Archive") stays in alphabetical order.
			expect(inspectRows()).toEqual([
				{ name: "Default", desc: "", hasDelete: false },
				{ name: "Archive", desc: "", hasDelete: true },
				{ name: "Zebra", desc: "", hasDelete: true },
			]);
			// Stored order and active selection are untouched.
			expect(profiles(plugin.setting).map((p) => p.id)).toEqual([personal.id, zeta.id, alpha.id]);
			expect(plugin.activeProfileId).toBe(alpha.id);

			// Switching active profile or language never introduces an Active/فعال indicator.
			plugin.activeProfileId = personal.id;
			setLocal("fa");
			const faRows = inspectRows();
			expect(faRows.map((row) => row.name)).toEqual(["Default", "Archive", "Zebra"]);
			for (const row of faRows) {
				expect(row.desc).not.toContain(t("profiles.active", "fa"));
				expect(row.desc).not.toContain(t("profiles.active", "en"));
			}
			// Renamed default profile keeps its first position and structural Default label even when named "یادداشت"
			// and another profile is named "Default".
			await plugin.saveProfiles(
				[{ ...personal, name: "یادداشت" }, zeta, { ...alpha, name: "Default" }],
				plugin.setting.profiles,
			);
			const renamedRows = inspectRows();
			expect(renamedRows).toEqual([
				{ name: "یادداشت", desc: t("profiles.default", "fa"), hasDelete: false },
				{ name: "Default", desc: "", hasDelete: true },
				{ name: "Zebra", desc: "", hasDelete: true },
			]);
			expect(profiles(plugin.setting).map((p) => p.id)).toEqual([personal.id, zeta.id, alpha.id]);
		} finally {
			setLocal("en");
		}
	});
});
