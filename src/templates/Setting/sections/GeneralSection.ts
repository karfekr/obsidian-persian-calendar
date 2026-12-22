import type { SettingDefinitionItem } from "obsidian";
import { t } from "src/languages";

export function getGeneralSettings(): SettingDefinitionItem[] {
	return [
		{
			type: "group",
			heading: t("setting.sections.general"),
			items: [
				{
					name: t("setting.general.language.name"),
					control: {
						type: "dropdown",
						key: "language",
						options: {
							fa: t("setting.general.language.options.fa"),
							en: t("setting.general.language.options.en"),
						},
					},
				},
				{
					name: t("setting.general.askBeforeCreate.name"),
					control: { type: "toggle", key: "askForCreateNote" },
				},
				{
					name: t("setting.general.askBeforeDelete.name"),
					control: { type: "toggle", key: "askForDeleteNote" },
				},
				{
					name: t("setting.general.openDailyOnStartup.name"),
					control: { type: "toggle", key: "openDailyNoteOnStartup" },
				},
				{
					name: t("setting.general.showInNoteNavigation.name"),
					control: { type: "toggle", key: "showInNoteNavigation" },
				},
				{
					name: t("setting.general.showSeasons.name"),
					desc: t("setting.narrowSidebar"),
					control: { type: "toggle", key: "showSeasonalNotes" },
				},
			],
		},
		{
			type: "group",
			heading: t("timeline.title"),
			items: [
				{
					name: t("setting.timeline.tasks.name"),
					control: { type: "toggle", key: "showTimelineTasks" },
				},
				{
					name: t("setting.timeline.lists.name"),
					control: { type: "toggle", key: "showTimelineLists" },
				},
				{
					name: t("setting.timeline.callouts.name"),
					control: { type: "toggle", key: "showTimelineCallouts" },
				},
			],
		},
		{
			type: "group",
			heading: t("setting.sections.liveExpressions"),
			items: [
				{
					name: t("setting.liveExpressions.outputLanguage.name"),
					desc: t("setting.liveExpressions.outputLanguage.desc"),
					control: {
						type: "dropdown",
						key: "liveExpressionOutputLanguage",
						options: {
							fa: t("setting.liveExpressions.outputLanguage.options.fa"),
							en: t("setting.liveExpressions.outputLanguage.options.en"),
						},
					},
				},
				{
					name: t("setting.liveExpressions.numeralLanguage.name"),
					desc: t("setting.liveExpressions.numeralLanguage.desc"),
					control: {
						type: "dropdown",
						key: "liveExpressionNumeralLanguage",
						options: {
							fa: t("setting.liveExpressions.numeralLanguage.options.fa"),
							en: t("setting.liveExpressions.numeralLanguage.options.en"),
						},
					},
				},
			],
		},
	];
}
