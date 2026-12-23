import type { Setting, SettingDefinitionItem } from "obsidian";
import { t } from "src/languages";
import { kinds } from "src/services/profiles";
import type { NoteKind } from "src/types";

export function getPathSettings(
	render: (setting: Setting, key: `${NoteKind}NotesPath`) => void | (() => void),
): SettingDefinitionItem[] {
	return [
		{
			type: "group",
			heading: t("setting.sections.paths"),
			items: kinds.map((kind) => ({
				name: t(`setting.paths.${kind}.name`),
				desc: t(`setting.paths.${kind}.desc`),
				render: (setting) => render(setting, `${kind}NotesPath`),
			})),
		},
	];
}
