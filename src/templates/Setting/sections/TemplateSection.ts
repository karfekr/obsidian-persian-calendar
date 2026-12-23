import type { SettingDefinitionItem, TFile } from "obsidian";
import { t } from "src/languages";
import { kinds } from "src/services/profiles";

export function getTemplateSettings(): SettingDefinitionItem[] {
	return [
		{
			type: "group",
			heading: t("setting.sections.templates"),
			items: kinds.map((kind) => ({
				name: t(`setting.templates.${kind}.name`),
				desc: t(`setting.templates.${kind}.desc`),
				control: {
					type: "file" as const,
					key: `${kind}TemplatePath`,
					filter: (file: TFile) => file.extension === "md",
				},
			})),
		},
	];
}
