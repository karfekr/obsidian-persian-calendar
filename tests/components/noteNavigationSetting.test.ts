import { DEFAULT_SETTING } from "src/constants";
import en from "src/languages/local/en.json";
import fa from "src/languages/local/fa.json";
import type PersianCalendarPlugin from "src/main";
import { getGeneralSettings } from "src/templates/Setting/sections/GeneralSection";
import { getHolidaySettings } from "src/templates/Setting/sections/HolidaySection";
import { getNameSettings } from "src/templates/Setting/sections/NameSection";
import { getPathSettings } from "src/templates/Setting/sections/PathSection";
import { getTemplateSettings } from "src/templates/Setting/sections/TemplateSection";
import { createSettingChangeHandler } from "src/templates/Setting/settingEffects";
import { describe, expect, it, vi } from "vitest";

describe("in-note navigation setting", () => {
	it("offers the toggle in General settings", () => {
		const [general] = getGeneralSettings();
		if (!("items" in general) || general.type !== "group") {
			throw new Error("General settings group is missing");
		}
		const toggle = general.items?.find(
			(item) => "control" in item && item.control?.key === "showInNoteNavigation",
		);
		if (!toggle || !("control" in toggle)) throw new Error("Note navigation toggle is missing");
		expect(typeof toggle.name).toBe("string");
		expect(typeof toggle.desc).toBe("string");
		expect(toggle.control?.type).toBe("toggle");
	});

	it("refreshes open notes immediately and saves both toggle states", async () => {
		const setting = { ...DEFAULT_SETTING };
		const refreshAll = vi.fn(() => setting.showInNoteNavigation);
		const savedValues: boolean[] = [];
		const saveSetting = vi.fn(async () => {
			savedValues.push(setting.showInNoteNavigation);
		});
		const plugin = {
			setting,
			noteNavigation: { refreshAll },
			saveSetting,
		} as unknown as PersianCalendarPlugin;
		const changeSetting = createSettingChangeHandler(plugin, vi.fn());

		const disable = changeSetting("showInNoteNavigation", false);
		expect(refreshAll).toHaveLastReturnedWith(false);
		await disable;

		const enable = changeSetting("showInNoteNavigation", true);
		expect(refreshAll).toHaveLastReturnedWith(true);
		await enable;

		expect(savedValues).toEqual([false, true]);
	});

	it("provides matching bilingual descriptions across settings sections", () => {
		const plugin = { setting: { ...DEFAULT_SETTING } } as unknown as PersianCalendarPlugin;
		const groups = [
			...getGeneralSettings(),
			...getNameSettings(plugin),
			...getPathSettings(() => {}),
			...getTemplateSettings(),
			...getHolidaySettings(),
		];
		const items = groups.flatMap((group) => ("items" in group ? (group.items ?? []) : []));
		for (const item of items) {
			if ("control" in item && item.control?.key === "language") continue;
			const desc = "desc" in item ? item.desc : undefined;
			expect(typeof desc === "string" && desc.length > 0).toBe(true);
		}
		expect(Object.keys(fa.setting).sort()).toEqual(Object.keys(en.setting).sort());
	});
});
