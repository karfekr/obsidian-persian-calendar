import type { SettingDefinitionItem, SettingGroupItem } from "obsidian";
import { t } from "src/languages";
import type { TPrimaryCalendar } from "src/types";

/** Only the two calendars that are NOT the primary calendar get a toggle. */
export function getExtraCalendarSettings(
	primaryCalendar: TPrimaryCalendar,
): SettingDefinitionItem[] {
	const items: SettingGroupItem[] = [
		{
			name: t("setting.extraCalendars.primaryCalendar.name"),
			desc: t("setting.extraCalendars.primaryCalendar.desc"),
			control: {
				type: "dropdown",
				key: "primaryCalendar",
				options: {
					jalali: t("setting.extraCalendars.primaryCalendar.options.jalali"),
					gregorian: t("setting.extraCalendars.primaryCalendar.options.gregorian"),
					hijri: t("setting.extraCalendars.primaryCalendar.options.hijri"),
				},
			},
		},
	];

	if (primaryCalendar !== "jalali") {
		items.push({
			name: t("setting.extraCalendars.showJalali.name"),
			desc: t("setting.extraCalendars.showJalali.desc"),
			control: { type: "toggle", key: "showJalaliDates" },
		});
	}

	if (primaryCalendar !== "gregorian") {
		items.push({
			name: t("setting.extraCalendars.showGregorian.name"),
			desc: t("setting.extraCalendars.showGregorian.desc"),
			control: { type: "toggle", key: "showGeorgianDates" },
		});
	}

	if (primaryCalendar !== "hijri") {
		items.push({
			name: t("setting.extraCalendars.showHijri.name"),
			desc: t("setting.extraCalendars.showHijri.desc"),
			control: { type: "toggle", key: "showHijriDates" },
		});
	}

	items.push({
		name: t("setting.extraCalendars.hijriBase.name"),
		desc: t("setting.extraCalendars.hijriBase.desc"),
		control: {
			type: "dropdown",
			key: "hijriBase",
			options: {
				iran: t("setting.extraCalendars.hijriBase.options.iran"),
				umalqura: t("setting.extraCalendars.hijriBase.options.umalqura"),
			},
		},
	});

	return [
		{
			type: "group",
			heading: t("setting.sections.extraCalendars"),
			items,
		},
	];
}
