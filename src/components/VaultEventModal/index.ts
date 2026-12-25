import type { TFile } from "obsidian";
import { AbstractInputSuggest, Modal, prepareFuzzySearch, Setting } from "obsidian";
import { getDirection, t } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import type { TVaultEventSource } from "src/types";

function generateVaultSourceId(win: Window): string {
	return (
		win.crypto?.randomUUID?.() ??
		`vault-src-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
	);
}

export default class VaultEventModal extends Modal {
	private pathSuggest?: AbstractInputSuggest<TFile>;
	private saving = false;
	private closed = false;

	constructor(
		plugin: PersianCalendarPlugin,
		private readonly source: TVaultEventSource | undefined,
		private readonly onSave: (source: TVaultEventSource) => Promise<void>,
	) {
		super(plugin.app);
	}

	onOpen(): void {
		this.closed = false;
		this.modalEl.addClass("persian-calendar");
		this.modalEl.setAttr("dir", getDirection());
		this.setTitle(t(this.source ? "setting.events.vault.edit" : "setting.events.vault.addBtn"));

		const draft: TVaultEventSource = this.source
			? { ...this.source }
			: {
					id: generateVaultSourceId(this.modalEl.win),
					path: "",
					calendar: "jalali",
					enabled: true,
				};
		const pickerEl = this.contentEl.createDiv();
		const errorEl = this.contentEl.createDiv({
			cls: "setting-item-description",
			attr: { role: "alert" },
		});

		new Setting(pickerEl)
			.setName(t("setting.events.vault.notePathLabel"))
			.setDesc(t("setting.events.vault.notePathDesc"))
			.addSearch((input) => {
				const vault = this.app.vault;
				const suggest = new (class extends AbstractInputSuggest<TFile> {
					getSuggestions(query: string): TFile[] {
						const search = prepareFuzzySearch(query);
						return vault
							.getMarkdownFiles()
							.map((file) => ({ file, score: search(file.path)?.score ?? -Infinity }))
							.filter(({ score }) => score > -Infinity)
							.sort((a, b) => b.score - a.score)
							.map(({ file }) => file);
					}

					renderSuggestion(file: TFile, el: HTMLElement): void {
						el.setText(file.path);
					}
				})(this.app, input.inputEl);
				const setPath = (path: string) => {
					draft.path = path;
					errorEl.setText("");
				};
				this.pathSuggest = suggest;
				input.setValue(draft.path).onChange((value) => {
					if (!value) setPath("");
				});
				input.inputEl.addEventListener("blur", () => {
					input.setValue(draft.path);
				});
				suggest.onSelect((file) => {
					setPath(file.path);
					input.setValue(file.path);
					suggest.close();
				});
			});

		new Setting(this.contentEl)
			.setName(t("setting.events.vault.calendarLabel"))
			.addDropdown((dropdown) => {
				dropdown
					.addOption("jalali", t("setting.events.vault.calendars.jalali"))
					.addOption("gregorian", t("setting.events.vault.calendars.gregorian"))
					.addOption("hijri", t("setting.events.vault.calendars.hijri"))
					.setValue(draft.calendar)
					.onChange((calendar) => {
						draft.calendar = calendar as TVaultEventSource["calendar"];
					});
			});

		new Setting(this.contentEl)
			.addButton((button) => {
				button.setButtonText(t("setting.events.vault.cancelBtn")).onClick(() => this.close());
			})
			.addButton((button) => {
				button
					.setButtonText(t("setting.events.vault.saveBtn"))
					.setCta()
					.onClick(() => {
						if (this.saving) return;
						if (!draft.path) {
							errorEl.setText(t("setting.events.vault.emptyNotePath"));
							return;
						}

						this.saving = true;
						errorEl.setText("");
						button.setDisabled(true);
						void this.onSave({ ...draft })
							.then(() => {
								if (!this.closed) this.close();
							})
							.catch((error: unknown) => {
								if (!this.closed) {
									errorEl.setText(
										error instanceof Error && error.message
											? error.message
											: t("notice.error.saveSettings"),
									);
								}
							})
							.finally(() => {
								this.saving = false;
								if (!this.closed) button.setDisabled(false);
							});
					});
			});
	}

	onClose(): void {
		this.closed = true;
		this.pathSuggest?.close();
		this.pathSuggest = undefined;
		this.contentEl.empty();
	}
}
