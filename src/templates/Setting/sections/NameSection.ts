import type { SettingDefinitionItem, SettingGroupItem } from "obsidian";
import { t } from "src/languages";
import { validate as validateDatePattern } from "persian-date-engine";
import type PersianCalendarPlugin from "src/main";
import type { NoteNaming } from "src/types";
import { validateProfiles } from "src/services/profiles";

export function getNameSettings(plugin: PersianCalendarPlugin): SettingDefinitionItem[] {
	const validate = (key: keyof NoteNaming, value: string) => {
		try {
			validateProfiles({ ...plugin.setting, [key]: value });
		} catch (e) {
			return e instanceof Error ? e.message : String(e);
		}
	};
	const items: SettingGroupItem[] = [
		{
			name: t("setting.naming.daily.name"),
			desc: t("setting.naming.daily.desc"),
			control: {
				type: "text",
				key: "dailyNoteFormat",
				validate: (value: string) => {
					const result = validateDatePattern(value);

					if (result.valid) return validate("dailyNoteFormat", value);

					return result.errors.map((error) => error.message).join("\n");
				},
			},
		},
		{
			name: t("setting.naming.weekCalculation.name"),
			desc: t("setting.naming.weekCalculation.desc"),
			control: {
				type: "dropdown",
				key: "weekCalculation",
				validate: (value) => validate("weekCalculation", value),
				options: {
					"jalali-first-day-of-year": t("setting.naming.weekCalculation.options.firstDayOfYear"),
					"jalali-first-week-start": t("setting.naming.weekCalculation.options.firstWeekStart"),
					"gregorian-first-day-of-year": t(
						"setting.naming.weekCalculation.options.gregorianFirstDayOfYear",
					),
					"gregorian-first-week-start": t(
						"setting.naming.weekCalculation.options.gregorianFirstWeekStart",
					),
				},
			},
		},
		{
			name: t("setting.naming.monthly.name"),
			desc: t("setting.naming.monthly.desc"),
			control: {
				type: "dropdown",
				key: "monthlyNoteNaming",
				validate: (value) => validate("monthlyNoteNaming", value),
				options: {
					jalali: t("setting.naming.monthly.options.jalali"),
					gregorian: t("setting.naming.monthly.options.gregorian"),
				},
			},
		},
		{
			name: t("setting.naming.yearly.name"),
			desc: t("setting.naming.yearly.desc"),
			control: {
				type: "dropdown",
				key: "yearlyNoteNaming",
				validate: (value) => validate("yearlyNoteNaming", value),
				options: {
					jalali: t("setting.naming.yearly.options.jalali"),
					gregorian: t("setting.naming.yearly.options.gregorian"),
				},
			},
		},
	];
	return [
		{
			type: "group",
			items,
		},
	];
}
