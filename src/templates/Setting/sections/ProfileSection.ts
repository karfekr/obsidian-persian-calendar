import { AbstractInputSuggest, ButtonComponent, prepareFuzzySearch, setIcon } from "obsidian";
import type { Setting, SettingDefinitionItem, TFile, TFolder } from "obsidian";
import createNoteModal from "src/components/ConfirmModal";
import { DEFAULT_SETTING } from "src/constants/setting";
import { getDirection, getLocal, t } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import {
	enabledKinds,
	enablementKeys,
	getDefaultProfileId,
	kinds,
	noteEnablement,
	noteStorage,
	optionalKinds,
	profiles,
	sortProfilesByName,
	validateProfileDraft,
} from "src/services/profiles";
import type { ProfileFieldKey, ProfileValidationIssue } from "src/services/profiles";
import type { NoteEnablementKey, Profile, TSetting } from "src/types";

function extractErrorMessage(error: unknown): string {
	const raw = error instanceof Error ? error.message : String(error);
	return raw.trim() || t("profiles.failed");
}

function appendOverlapMessage(el: HTMLElement, otherName: string, otherPath: string) {
	const template = t("profiles.pathOverlap");
	const parts = template.split(/(\{profile\}|\{path\})/);
	for (const part of parts) {
		if (part === "{profile}") {
			el.createEl("bdi", { text: otherName, attr: { dir: "auto" } });
		} else if (part === "{path}") {
			el.createEl("bdi", { text: otherPath, attr: { dir: "ltr" } });
		} else if (part) {
			el.createSpan({ text: part });
		}
	}
}

function renderIssueContent(el: HTMLElement, issue: ProfileValidationIssue) {
	if (issue.code === "pathOverlap" && issue.otherName && issue.otherPath) {
		appendOverlapMessage(el, issue.otherName, issue.otherPath);
		return;
	}
	if (issue.field?.endsWith("TemplatePath")) {
		const kind = issue.field.slice(0, -"TemplatePath".length);
		const label = t(`setting.noteTypes.${kind}`);
		el.createSpan({ text: `${label}: ${issue.message}` });
		return;
	}
	el.textContent = issue.message;
}

function populateErrorElement(
	el: HTMLElement,
	issues: ProfileValidationIssue[] | string | undefined,
	direction: "ltr" | "rtl",
) {
	el.setAttribute("dir", direction);
	el.empty?.();
	const list = typeof issues === "string" ? [issues] : (issues ?? []);
	if (list.length === 0) {
		el.toggleClass?.("is-visible", false);
		el.setAttribute("hidden", "");
		return;
	}
	el.toggleClass?.("is-visible", true);
	el.removeAttribute?.("hidden");
	const icon = el.createSpan({
		cls: "persian-calendar-profile-error-icon",
		attr: { "aria-hidden": "true" },
	});
	setIcon(icon, "alert-circle");
	const textWrap = el.createSpan({ cls: "persian-calendar-profile-error-text" });
	for (const item of list) {
		const line = textWrap.createSpan({ cls: "persian-calendar-profile-error-line" });
		if (typeof item === "string") {
			line.textContent = item;
		} else {
			renderIssueContent(line, item);
		}
	}
}

export function getProfileSettings(
	plugin: PersianCalendarPlugin,
	open: (source?: Profile) => void,
	update: () => void,
): SettingDefinitionItem[] {
	const expected = plugin.setting.profiles;
	const list = profiles(plugin.setting);
	const defaultProfileId = getDefaultProfileId(plugin.setting);
	const sortedList = sortProfilesByName(list, (profile) => profile.name, getLocal(), {
		getId: (profile) => profile.id,
		defaultId: defaultProfileId,
	});
	let listErrorEl: HTMLElement | undefined;
	const showListError = (message?: string) => {
		if (!listErrorEl) return;
		populateErrorElement(listErrorEl, message, getDirection());
	};
	return [
		{
			name: t("profiles.title"),
			desc: t("profiles.desc"),
			render: (setting) => {
				setting.setClass?.("persian-calendar-profile-list-header");
				setting.addButton((b) =>
					b
						.setButtonText(t("profiles.add"))
						.setCta()
						.onClick(() => open()),
				);
				if (setting.settingEl?.createDiv) {
					listErrorEl = setting.settingEl.createDiv({
						cls: "persian-calendar-profile-form-error",
						attr: { role: "alert", "aria-live": "polite", hidden: "" },
					});
				}
			},
		},
		...sortedList.map((profile) => {
			const isDefault = profile.id === defaultProfileId;
			return {
				name: profile.name,
				render: (setting: Setting) => {
					setting.setClass("persian-calendar-profile-row");
					setting.nameEl.empty();
					setting.nameEl.createEl("bdi", { text: profile.name, attr: { dir: "auto" } });
					setting.setDesc(
						isDefault && profile.name !== t("profiles.default") ? t("profiles.default") : "",
					);
					setting.addButton((b) =>
						b.setButtonText(t("profiles.edit")).onClick(() => open(profile)),
					);
					if (!isDefault)
						setting.addExtraButton((b) =>
							b
								.setIcon("trash")
								.setTooltip(t("profiles.remove"))
								.onClick(async () => {
									showListError(undefined);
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
										showListError(extractErrorMessage(e));
									}
								}),
						);
				},
			};
		}),
	];
}

function isEnablementKey(key: string): key is NoteEnablementKey {
	return enablementKeys.some((item) => item === key);
}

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
	private readonly fieldErrors = new Map<string, HTMLElement>();
	private fieldIssues = new Map<string, ProfileValidationIssue>();
	private formIssues: ProfileValidationIssue[] = [];
	private saveError?: string;
	private formErrorEl?: HTMLElement;

	constructor(
		private readonly plugin: PersianCalendarPlugin,
		private readonly close: () => void,
		private readonly source?: Profile,
		private readonly onChange?: () => void,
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
			...noteEnablement(source ?? DEFAULT_SETTING),
		};
		if (!source) for (const kind of kinds) notes[`${kind}NotesPath`] = "";
	}

	private requiredFields(): ProfileFieldKey[] {
		return ["profileName", ...enabledKinds(this.draft).map((kind) => `${kind}NotesPath` as const)];
	}

	getControlValue(key: string): string | boolean | undefined {
		if (key === "profileName") return this.draft.name;
		if (isEnablementKey(key)) {
			return this.draft[key] ?? true;
		}
		return this.draft.notes[key as keyof Profile["notes"]];
	}

	setControlValue(key: string, value: unknown): void {
		if (this.saving) return;
		let toggled = false;
		if (isEnablementKey(key)) {
			if (typeof value !== "boolean") return;
			toggled = this.draft[key] !== value;
			this.draft[key] = value;
		} else {
			if (typeof value !== "string") return;
			if (key === "profileName") this.draft.name = value;
			else if (Object.hasOwn(this.draft.notes, key))
				this.draft.notes[key as keyof Profile["notes"]] = key.endsWith("TemplatePath")
					? value.trim()
					: value;
		}
		this.saveError = undefined;
		if (this.validationAttempted) {
			this.refreshValidation();
		} else {
			this.renderFormError();
		}
		if (toggled) {
			this.onChange?.();
		}
	}

	private buildDraft(): Profile {
		return {
			...this.draft,
			name: this.draft.name.trim(),
			notes: noteStorage(this.draft.notes),
			...noteEnablement(this.draft),
		};
	}

	private refreshValidation(): ProfileValidationIssue[] {
		const requiredFields = this.requiredFields();
		const issues = validateProfileDraft(
			this.plugin.setting,
			this.buildDraft(),
			this.list,
			Boolean(this.source),
		);
		const nextFieldIssues = new Map<string, ProfileValidationIssue>();
		const nextFormIssues: ProfileValidationIssue[] = [];
		for (const issue of issues) {
			if (issue.field && requiredFields.includes(issue.field)) {
				if (!nextFieldIssues.has(issue.field)) {
					nextFieldIssues.set(issue.field, issue);
				}
			} else {
				nextFormIssues.push(issue);
			}
		}
		this.fieldIssues = nextFieldIssues;
		this.formIssues = nextFormIssues;
		for (const key of this.requiredInputs.keys()) this.updateFieldError(key);
		this.renderFormError();
		return issues;
	}

	private updateFieldError(key: string) {
		const inputEl = this.requiredInputs.get(key);
		const issue = this.validationAttempted ? this.fieldIssues.get(key) : undefined;
		const errorId = `persian-calendar-profile-error-${key}`;
		inputEl?.setAttribute("aria-invalid", String(Boolean(issue)));
		if (issue) {
			inputEl?.setAttribute("aria-describedby", errorId);
		} else {
			inputEl?.removeAttribute?.("aria-describedby");
		}
		const errorEl = this.fieldErrors.get(key);
		if (errorEl) {
			populateErrorElement(errorEl, issue ? [issue] : undefined, getDirection());
		}
	}

	private renderFormError() {
		if (!this.formErrorEl) return;
		const items: (ProfileValidationIssue | string)[] = [];
		if (this.saveError) items.push(this.saveError);
		for (const issue of this.formIssues) items.push(issue);
		populateErrorElement(
			this.formErrorEl,
			items.length > 0 ? (items as ProfileValidationIssue[]) : undefined,
			getDirection(),
		);
	}

	private renderRequiredField(setting: Setting, key: string, folderSuggest = false) {
		let inputEl: HTMLInputElement;
		let errorEl: HTMLElement | undefined;
		let suggest: FolderSuggest | undefined;
		setting.setClass?.("persian-calendar-profile-field");
		setting.addText((input) => {
			inputEl = input.inputEl;
			inputEl.addClass("persian-calendar-profile-required");
			inputEl.setAttribute("aria-label", setting.nameEl.textContent ?? "");
			inputEl.setAttribute("aria-required", "true");
			inputEl.setAttribute("dir", key === "profileName" ? "auto" : "ltr");
			this.requiredInputs.set(key, inputEl);
			const current = this.getControlValue(key);
			input
				.setValue(typeof current === "string" ? current : "")
				.onChange((value) => this.setControlValue(key, value));
			if (folderSuggest) {
				suggest = new FolderSuggest(this.plugin.app, inputEl);
				suggest.onSelect((folder) => {
					input.setValue(folder.path);
					this.setControlValue(key, folder.path);
					suggest?.close();
				});
			}
			if (setting.settingEl?.createDiv) {
				errorEl = setting.settingEl.createDiv({
					cls: "persian-calendar-profile-field-error",
					attr: {
						id: `persian-calendar-profile-error-${key}`,
						role: "alert",
						"aria-live": "polite",
						hidden: "",
					},
				});
				this.fieldErrors.set(key, errorEl);
			}
			this.updateFieldError(key);
		});
		return () => {
			suggest?.close();
			if (this.requiredInputs.get(key) === inputEl) this.requiredInputs.delete(key);
			if (errorEl && this.fieldErrors.get(key) === errorEl) {
				this.fieldErrors.delete(key);
				errorEl.remove();
			}
		};
	}

	private async commit() {
		if (this.saving) return;
		this.validationAttempted = true;
		this.saveError = undefined;
		const issues = this.refreshValidation();
		if (issues.length > 0) {
			const firstInvalidKey = this.requiredFields().find((key) => this.fieldIssues.has(key));
			const firstInvalidEl = firstInvalidKey ? this.requiredInputs.get(firstInvalidKey) : undefined;
			firstInvalidEl?.focus?.();
			return;
		}
		this.saving = true;
		const draft = this.buildDraft();
		const next = this.source
			? this.list.map((p) => (p.id === draft.id ? draft : p))
			: [...this.list, draft];
		try {
			await this.plugin.saveProfiles(next, this.expected);
			this.close();
		} catch (e) {
			this.saving = false;
			this.saveError = extractErrorMessage(e);
			this.renderFormError();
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
		const errorBanner = header.createDiv({
			cls: "persian-calendar-profile-form-error",
			attr: { role: "alert", "aria-live": "polite", hidden: "" },
		});
		this.formErrorEl = errorBanner;
		this.renderFormError();
		return header;
	}

	getSettingDefinitions(container: HTMLElement): SettingDefinitionItem[] {
		const activeKinds = enabledKinds(this.draft);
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
						if (header && this.formErrorEl && header.contains(this.formErrorEl)) {
							this.formErrorEl = undefined;
						}
						header?.remove();
						cleanup();
					};
				},
			},
			{
				type: "group",
				heading: t("setting.sections.periodicNotes"),
				items: optionalKinds.map((kind) => ({
					name: t(`setting.periodicNotes.${kind}`),
					control: { type: "toggle" as const, key: `${kind}NotesEnabled` },
				})),
			},
			...activeKinds.map((kind) => ({
				type: "group" as const,
				heading: t(`setting.noteTypes.${kind}`),
				cls: "persian-calendar-profile-storage",
				items: [
					{
						name: t("setting.folder"),
						render: (setting: Setting) =>
							this.renderRequiredField(setting, `${kind}NotesPath`, true),
					},
					{
						name: t("setting.template"),
						control: {
							type: "file" as const,
							key: `${kind}TemplatePath`,
							filter: (file: TFile) => file.extension === "md",
						},
					},
				],
			})),
		];
	}
}
