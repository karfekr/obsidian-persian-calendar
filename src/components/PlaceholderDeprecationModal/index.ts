import type { App } from "obsidian";
import { Modal, Setting } from "obsidian";
import { getDirection, t } from "src/languages";
import { getRepresentativeMigrationExamples } from "src/services/Placeholder/migration";
import type { TDateFormatWithoutHijri } from "src/types";

export default class PlaceholderDeprecationModal extends Modal {
	private dismissChecked = false;

	constructor(
		app: App,
		private readonly dateFormat: TDateFormatWithoutHijri,
		private readonly onMigrate: () => void,
		private readonly onDismissPreference?: () => void,
		private readonly onCloseDone?: () => void,
	) {
		super(app);
	}

	onOpen(): void {
		this.dismissChecked = false;

		const { contentEl } = this;
		contentEl.empty();
		this.modalEl.addClass("persian-calendar", "persian-calendar__placeholder-modal");
		this.modalEl.setAttr("dir", getDirection());
		this.setTitle(t("modal.placeholderDeprecation.title"));

		const body = contentEl.createDiv({
			cls: "persian-calendar__migration-body",
		});

		body.createEl("p", {
			text: t("modal.placeholderDeprecation.intro"),
		});
		body.createEl("p", {
			text: t("modal.placeholderDeprecation.transition"),
		});
		body.createEl("p", {
			cls: "persian-calendar__migration-deadline",
			text: t("modal.placeholderDeprecation.deadline"),
		});
		body.createEl("p", {
			cls: "persian-calendar__migration-hint",
			text: t("modal.placeholderDeprecation.toolHint"),
		});

		const examplesSection = body.createDiv({
			cls: "persian-calendar__migration-examples",
		});
		examplesSection.createEl("h4", {
			text: t("modal.placeholderDeprecation.examplesHeading"),
		});

		const list = examplesSection.createEl("ul", {
			cls: "persian-calendar__migration-example-list",
		});

		for (const example of getRepresentativeMigrationExamples(this.dateFormat)) {
			const item = list.createEl("li", {
				cls: "persian-calendar__migration-example-item",
			});
			item.createEl("code", {
				text: example.legacy,
				attr: { dir: "ltr" },
			});
			item.createSpan({
				cls: "persian-calendar__migration-arrow",
				text: "→",
				attr: { "aria-hidden": "true" },
			});
			item.createEl("code", {
				text: example.modern,
				attr: { dir: "ltr" },
			});
		}

		const dismissRow = contentEl.createEl("label", {
			cls: "persian-calendar__deprecation-dismiss",
		});
		const dismissCheckbox = dismissRow.createEl("input", {
			type: "checkbox",
			cls: "persian-calendar__deprecation-checkbox",
		});
		dismissCheckbox.checked = false;
		dismissCheckbox.addEventListener("change", () => {
			this.dismissChecked = dismissCheckbox.checked;
		});
		dismissRow.createSpan({
			text: t("modal.placeholderDeprecation.dontShowAgain"),
		});

		new Setting(contentEl)
			.addButton((button) => {
				button.setButtonText(t("modal.placeholderDeprecation.laterBtn")).onClick(() => {
					this.close();
				});
			})
			.addButton((button) => {
				button
					.setButtonText(t("modal.placeholderDeprecation.migrateBtn"))
					.setCta()
					.onClick(() => {
						this.close();
						this.onMigrate();
					});
			});
	}

	onClose(): void {
		if (this.dismissChecked) {
			this.onDismissPreference?.();
		}
		this.contentEl.empty();
		this.onCloseDone?.();
	}
}
