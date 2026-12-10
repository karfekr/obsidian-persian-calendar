import { Modal, Setting } from "obsidian";
import { getDirection, t } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import type {
	TPlaceholderMigrationPreview,
	TPlaceholderMigrationProgress,
	TPlaceholderMigrationSummary,
} from "src/services/Placeholder/migration";
import {
	executeVaultLegacyPlaceholderMigration,
	isLegacyPlaceholderMigrationRunning,
	scanVaultLegacyPlaceholders,
} from "src/services/Placeholder/migration";
import type { TDateFormatWithoutHijri } from "src/types";

const MAX_PREVIEW_FILES = 8;

function formatMessage(template: string, params: Record<string, string | number>): string {
	let output = template;
	for (const [key, value] of Object.entries(params)) {
		output = output.replace(`{${key}}`, String(value));
	}
	return output;
}

export default class PlaceholderMigrationModal extends Modal {
	private closed = false;
	private executing = false;
	private selectedDateFormat: TDateFormatWithoutHijri;
	private preview: TPlaceholderMigrationPreview | null = null;

	constructor(
		private readonly plugin: PersianCalendarPlugin,
		private readonly onCloseDone?: () => void,
	) {
		super(plugin.app);
		this.selectedDateFormat = plugin.setting.dateFormat;
	}

	onOpen(): void {
		this.closed = false;
		this.modalEl.addClass("persian-calendar", "persian-calendar__placeholder-modal");
		this.modalEl.setAttr("dir", getDirection());
		this.setTitle(t("modal.placeholderMigration.title"));

		if (isLegacyPlaceholderMigrationRunning()) {
			this.renderAlreadyRunning();
			return;
		}

		this.renderScanning();
		void this.loadPreview();
	}

	onClose(): void {
		this.closed = true;
		this.contentEl.empty();
		this.onCloseDone?.();
	}

	private renderAlreadyRunning(): void {
		const { contentEl } = this;
		contentEl.empty();

		contentEl.createEl("p", {
			text: t("modal.placeholderMigration.alreadyRunning"),
		});

		new Setting(contentEl).addButton((button) => {
			button
				.setButtonText(t("modal.placeholderMigration.closeBtn"))
				.setCta()
				.onClick(() => this.close());
		});
	}

	private renderScanning(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("p", {
			cls: "persian-calendar__migration-status",
			text: t("modal.placeholderMigration.scanning"),
		});
	}

	private async loadPreview(): Promise<void> {
		try {
			const preview = await scanVaultLegacyPlaceholders(this.app);
			if (this.closed) return;

			this.preview = preview;
			this.renderPreview(preview);
		} catch (error) {
			if (this.closed) return;
			this.renderSummary({
				status: "failed",
				scannedFiles: 0,
				modifiedFiles: 0,
				replacedPlaceholders: 0,
				failedFiles: [
					{
						path: "/",
						reason: error instanceof Error ? error.message : String(error),
					},
				],
			});
		}
	}

	private renderStatsGrid(
		container: HTMLElement,
		items: Array<{ label: string; value: number; tone?: "default" | "warning" | "error" }>,
	): void {
		const grid = container.createDiv({
			cls: "persian-calendar__migration-stats",
		});

		for (const item of items) {
			const card = grid.createDiv({
				cls: [
					"persian-calendar__migration-stat",
					...(item.tone && item.tone !== "default"
						? [`persian-calendar__migration-stat--${item.tone}`]
						: []),
				],
			});
			card.createDiv({
				cls: "persian-calendar__migration-stat-value",
				text: String(item.value),
			});
			card.createDiv({
				cls: "persian-calendar__migration-stat-label",
				text: item.label,
			});
		}
	}

	private renderPreview(preview: TPlaceholderMigrationPreview): void {
		const { contentEl } = this;
		contentEl.empty();

		if (preview.affectedFiles.length === 0 && preview.failedFiles.length === 0) {
			contentEl.createEl("p", {
				text: formatMessage(t("modal.placeholderMigration.emptyDesc"), {
					scanned: preview.scannedFiles,
				}),
			});

			new Setting(contentEl).addButton((button) => {
				button
					.setButtonText(t("modal.placeholderMigration.closeBtn"))
					.setCta()
					.onClick(() => this.close());
			});
			return;
		}

		this.renderStatsGrid(contentEl, [
			{ label: t("modal.placeholderMigration.scannedFilesLabel"), value: preview.scannedFiles },
			{
				label: t("modal.placeholderMigration.affectedFilesLabel"),
				value: preview.affectedFiles.length,
			},
			{
				label: t("modal.placeholderMigration.detectedPlaceholdersLabel"),
				value: preview.totalPlaceholders,
			},
		]);

		if (preview.failedFiles.length > 0) {
			contentEl.createEl("p", {
				cls: "persian-calendar__migration-warning",
				text: formatMessage(t("modal.placeholderMigration.scanWarnings"), {
					count: preview.failedFiles.length,
				}),
			});
		}

		if (preview.affectedFiles.length > 0) {
			new Setting(contentEl)
				.setName(t("modal.placeholderMigration.boundaryFormatName"))
				.addDropdown((dropdown) => {
					dropdown
						.addOption("gregorian", t("modal.placeholderMigration.boundaryFormatOptions.gregorian"))
						.addOption("jalali", t("modal.placeholderMigration.boundaryFormatOptions.jalali"))
						.setValue(this.selectedDateFormat)
						.onChange((value) => {
							this.selectedDateFormat = value === "jalali" ? "jalali" : "gregorian";
						});
				});

			if (
				this.plugin.setting.dateFormat === "gregorian" &&
				this.plugin.setting.dailyNoteFormat.includes("jY")
			) {
				contentEl.createEl("p", {
					cls: "persian-calendar__migration-hint",
					text: t("modal.placeholderMigration.boundaryFormatMismatchHint"),
				});
			}

			const filesWrap = contentEl.createDiv({
				cls: "persian-calendar__migration-files",
			});
			filesWrap.createEl("h4", {
				text: t("modal.placeholderMigration.previewFilesHeading"),
			});
			const list = filesWrap.createEl("ul", {
				cls: "persian-calendar__migration-file-list",
			});

			for (const item of preview.affectedFiles.slice(0, MAX_PREVIEW_FILES)) {
				const row = list.createEl("li", {
					cls: "persian-calendar__migration-file-item",
				});
				row.createEl("bdi", {
					text: item.path,
					attr: { dir: "auto" },
				});
				row.createSpan({
					cls: "persian-calendar__migration-file-count",
					text: item.count.toString(),
				});
			}

			if (preview.affectedFiles.length > MAX_PREVIEW_FILES) {
				filesWrap.createEl("p", {
					cls: "persian-calendar__migration-hint",
					text: formatMessage(t("modal.placeholderMigration.previewMoreFiles"), {
						count: preview.affectedFiles.length - MAX_PREVIEW_FILES,
					}),
				});
			}
		}

		new Setting(contentEl)
			.addButton((button) => {
				button.setButtonText(t("modal.placeholderMigration.cancelBtn")).onClick(() => {
					this.close();
				});
			})
			.addButton((button) => {
				button
					.setButtonText(t("modal.placeholderMigration.confirmBtn"))
					.setCta()
					.setDisabled(preview.affectedFiles.length === 0)
					.onClick(() => {
						void this.runMigration();
					});
			});
	}

	private async runMigration(): Promise<void> {
		if (this.executing || isLegacyPlaceholderMigrationRunning()) {
			this.renderAlreadyRunning();
			return;
		}

		this.executing = true;
		const { contentEl } = this;
		contentEl.empty();

		contentEl.createEl("h4", {
			text: t("modal.placeholderMigration.runningTitle"),
		});

		const totalHint = Math.max(1, this.preview?.scannedFiles ?? 1);
		const progressEl = contentEl.createEl("progress", {
			cls: "persian-calendar__migration-progress",
			attr: { max: String(totalHint), value: "0" },
		});
		const statusEl = contentEl.createEl("p", {
			cls: "persian-calendar__migration-status",
			text: formatMessage(t("modal.placeholderMigration.progressText"), {
				processed: 0,
				total: totalHint,
			}),
		});
		const fileEl = contentEl.createEl("bdi", {
			cls: "persian-calendar__migration-current-file",
			text: "",
			attr: { dir: "auto" },
		});

		const onProgress = (progress: TPlaceholderMigrationProgress) => {
			if (this.closed) return;
			progressEl.max = Math.max(1, progress.totalFiles);
			progressEl.value = progress.processedFiles;
			statusEl.textContent = formatMessage(t("modal.placeholderMigration.progressText"), {
				processed: progress.processedFiles,
				total: progress.totalFiles,
			});
			fileEl.textContent = progress.currentPath;
		};

		try {
			const summary = await executeVaultLegacyPlaceholderMigration(this.app, {
				dateFormat: this.selectedDateFormat,
				onProgress,
			});
			if (this.closed) return;
			this.renderSummary(summary);
		} finally {
			this.executing = false;
		}
	}

	private renderSummary(summary: TPlaceholderMigrationSummary): void {
		if (summary.status === "already-running") {
			this.renderAlreadyRunning();
			return;
		}

		const { contentEl } = this;
		contentEl.empty();

		const titleKey =
			summary.status === "completed"
				? "modal.placeholderMigration.summaryCompletedTitle"
				: summary.status === "partial-failure"
					? "modal.placeholderMigration.summaryPartialTitle"
					: "modal.placeholderMigration.summaryFailedTitle";

		contentEl.createEl("h4", {
			cls: [
				"persian-calendar__migration-summary-title",
				`persian-calendar__migration-summary-title--${summary.status}`,
			],
			text: t(titleKey),
		});

		this.renderStatsGrid(contentEl, [
			{ label: t("modal.placeholderMigration.scannedFilesLabel"), value: summary.scannedFiles },
			{ label: t("modal.placeholderMigration.modifiedFilesLabel"), value: summary.modifiedFiles },
			{
				label: t("modal.placeholderMigration.replacedPlaceholdersLabel"),
				value: summary.replacedPlaceholders,
			},
			{
				label: t("modal.placeholderMigration.failedFilesLabel"),
				value: summary.failedFiles.length,
				tone: summary.failedFiles.length > 0 ? "error" : "default",
			},
		]);

		if (summary.failedFiles.length > 0) {
			const failedWrap = contentEl.createDiv({
				cls: "persian-calendar__migration-files",
			});
			failedWrap.createEl("h4", {
				text: t("modal.placeholderMigration.failedFilesHeading"),
			});
			const list = failedWrap.createEl("ul", {
				cls: "persian-calendar__migration-file-list",
			});
			for (const failure of summary.failedFiles) {
				const item = list.createEl("li", {
					cls: "persian-calendar__migration-file-item persian-calendar__migration-file-item--failed",
				});
				item.createEl("bdi", {
					text: failure.path,
					attr: { dir: "auto" },
				});
				item.createSpan({
					cls: "persian-calendar__migration-file-error",
					text: failure.reason,
				});
			}
		}

		new Setting(contentEl).addButton((button) => {
			button
				.setButtonText(t("modal.placeholderMigration.closeBtn"))
				.setCta()
				.onClick(() => this.close());
		});
	}
}
