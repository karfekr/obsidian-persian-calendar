import { AbstractInputSuggest, ButtonComponent, Notice, prepareFuzzySearch } from "obsidian";
import type { Setting, SettingDefinitionItem, TFolder } from "obsidian";
import createNoteModal from "src/components/ConfirmModal";
import { DEFAULT_SETTING } from "src/constants/setting";
import { getDirection, t } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import { kinds, noteStorage, profiles } from "src/services/profiles";
import type { Profile, TSetting } from "src/types";
import { getPathSettings } from "./PathSection";
import { getTemplateSettings } from "./TemplateSection";

export function getProfileSettings(
	plugin: PersianCalendarPlugin,
	open: (source?: Profile) => void,
	update: () => void,
): SettingDefinitionItem[] {
	const expected = plugin.setting.profiles;
	const list = profiles(plugin.setting);
	return [
		{
			name: t("profiles.title"),
			desc: t("profiles.desc"),
			render: (setting) => {
				setting.addButton((b) =>
					b
						.setButtonText(t("profiles.add"))
						.setCta()
						.onClick(() => open()),
				);
			},
		},
		...list.map((profile, index) => ({
			name: profile.name,
			render: (setting: Setting) => {
				setting.setClass("persian-calendar-profile-row");
				setting.nameEl.empty();
				setting.nameEl.createEl("bdi", { text: profile.name, attr: { dir: "auto" } });
				setting.setDesc(
					[
						index === 0 && profile.name !== t("profiles.default") ? t("profiles.default") : "",
						profile.id === plugin.activeProfileId ? t("profiles.active") : "",
					]
						.filter(Boolean)
						.join(" · "),
				);
				setting.addButton((b) => b.setButtonText(t("profiles.edit")).onClick(() => open(profile)));
				if (index !== 0)
					setting.addExtraButton((b) =>
						b
							.setIcon("trash")
							.setTooltip(t("profiles.remove"))
							.onClick(async () => {
								try {
									if (
										!(await createNoteModal(plugin.app, {
											title: profile.name,
											message: t("profiles.confirm"),
										}))
									)
										return;
									await plugin.saveProfiles(
										list.filter((p) => p.id !== profile.id),
										expected,
									);
									update();
								} catch (e) {
									new Notice(t("profiles.failed") + " " + String(e));
								}
							}),
					);
			},
		})),
	];
}

const REQUIRED_FIELDS = ["profileName", ...kinds.map((kind) => `${kind}NotesPath`)];

export class FolderSuggest extends AbstractInputSuggest<TFolder> {
	getSuggestions(query: string): TFolder[] {
		const folders = (this.app.vault?.getAllFolders?.() ?? []).filter((folder) => !folder.isRoot());
		const trimmed = query.trim();
		if (!trimmed) {
			return [...folders].sort((a, b) => a.path.localeCompare(b.path));
		}
		const search = prepareFuzzySearch(trimmed);
		return folders
			.map((folder) => ({ folder, score: search(folder.path)?.score ?? -Infinity }))
			.filter(({ score }) => score > -Infinity)
			.sort((a, b) => b.score - a.score || a.folder.path.localeCompare(b.folder.path))
			.map(({ folder }) => folder);
	}

	renderSuggestion(folder: TFolder, el: HTMLElement): void {
		el.setText(folder.path);
	}
}

export class ProfileEditorPage {
	private readonly expected: TSetting["profiles"];
	private readonly list: Profile[];
	private readonly draft: Profile;
	private saving = false;
	private validationAttempted = false;
	private readonly requiredInputs = new Map<string, HTMLInputElement>();

	constructor(
		private readonly plugin: PersianCalendarPlugin,
		private readonly close: () => void,
		private readonly source?: Profile,
	) {
		this.expected = plugin.setting.profiles;
		this.list = profiles(plugin.setting);
		const notes = noteStorage(source?.notes ?? DEFAULT_SETTING);
		this.draft = {
			id:
				source?.id ??
				crypto.randomUUID?.() ??
				Math.random().toString(36).slice(2) + "-" + Date.now(),
			name: source?.name ?? "",
			notes,
		};
		if (!source) for (const kind of kinds) notes[`${kind}NotesPath`] = "";
	}

	getControlValue(key: string): string | undefined {
		if (key === "profileName") return this.draft.name;
		return this.draft.notes[key as keyof Profile["notes"]];
	}

	setControlValue(key: string, value: unknown): void {
		if (this.saving || typeof value !== "string") return;
		if (key === "profileName") this.draft.name = value;
		else if (Object.hasOwn(this.draft.notes, key))
			this.draft.notes[key as keyof Profile["notes"]] = key.endsWith("TemplatePath")
				? value.trim()
				: value;
		this.updateFieldError(key);
	}

	private isMissing(key: string): boolean {
		return !this.getControlValue(key)?.trim();
	}

	private updateFieldError(key: string) {
		this.requiredInputs
			.get(key)
			?.setAttribute("aria-invalid", String(this.validationAttempted && this.isMissing(key)));
	}

	private renderRequiredField(setting: Setting, key: string, folderSuggest = false) {
		let inputEl: HTMLInputElement;
		let suggest: FolderSuggest | undefined;
		setting.addText((input) => {
			inputEl = input.inputEl;
			inputEl.addClass("persian-calendar-profile-required");
			inputEl.setAttribute("aria-label", setting.nameEl.textContent ?? "");
			inputEl.setAttribute("aria-required", "true");
			inputEl.setAttribute("dir", key === "profileName" ? "auto" : "ltr");
			this.requiredInputs.set(key, inputEl);
			input
				.setValue(this.getControlValue(key) ?? "")
				.onChange((value) => this.setControlValue(key, value));
			if (folderSuggest) {
				suggest = new FolderSuggest(this.plugin.app, inputEl);
				suggest.onSelect((folder) => {
					input.setValue(folder.path);
					this.setControlValue(key, folder.path);
					suggest?.close();
				});
			}
			this.updateFieldError(key);
		});
		return () => {
			suggest?.close();
			if (this.requiredInputs.get(key) === inputEl) this.requiredInputs.delete(key);
		};
	}

	private async commit() {
		if (this.saving) return;
		this.validationAttempted = true;
		for (const key of REQUIRED_FIELDS) this.updateFieldError(key);
		if (REQUIRED_FIELDS.some((key) => this.isMissing(key))) return;
		this.saving = true;
		const draft = {
			...this.draft,
			name: this.draft.name.trim(),
			notes: noteStorage(this.draft.notes),
		};
		const next = this.source
			? this.list.map((p) => (p.id === draft.id ? draft : p))
			: [...this.list, draft];
		try {
			await this.plugin.saveProfiles(next, this.expected);
			this.close();
		} catch (e) {
			this.saving = false;
			new Notice(t("profiles.failed") + " " + String(e));
		}
	}

	private renderHeader(container: HTMLElement): HTMLElement {
		const direction = getDirection();
		container.setAttribute("dir", direction);
		const header = container.createEl("header", {
			cls: "persian-calendar-profile-page-header",
			attr: { dir: direction },
		});
		container.prepend(header);
		header.createEl("h2", {
			cls: "persian-calendar-profile-page-title",
			text: t(this.source ? "profiles.edit" : "profiles.add"),
		});
		const actions = header.createDiv({ cls: "persian-calendar-profile-page-actions" });
		new ButtonComponent(actions).setButtonText(t("modal.confirmModal.cancelBtn")).onClick(() => {
			if (!this.saving) this.close();
		});
		new ButtonComponent(actions)
			.setButtonText(t("profiles.save"))
			.setCta()
			.onClick(() => this.commit());
		return header;
	}

	getSettingDefinitions(container: HTMLElement): SettingDefinitionItem[] {
		return [
			{
				name: t("profiles.name"),
				render: (setting) => {
					const cleanup = this.renderRequiredField(setting, "profileName");
					let header: HTMLElement | undefined;
					let disposed = false;
					// Obsidian reconciles the settings cards after the render callback returns.
					queueMicrotask(() => {
						if (!disposed && container.contains(setting.settingEl))
							header = this.renderHeader(container);
					});
					return () => {
						disposed = true;
						header?.remove();
						cleanup();
					};
				},
			},
			...getPathSettings((setting, key) => this.renderRequiredField(setting, key, true)),
			...getTemplateSettings(),
		];
	}
}
