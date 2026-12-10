import type { App } from "obsidian";
import { TFile, TFolder } from "obsidian";
import { createNoteModal, Notice } from "src/components";
import { t } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import NotePathBuilder from "src/services/NotePathBuilder";
import type {
	TDateEngineContext,
	TJalali,
	TNoteNavTarget,
	TOpenNoteMode,
	TPeriodicNoteInfo,
} from "src/types";
import { jalaliMonthLength } from "src/utils/dateUtils";
import {
	detectDailyNoteDate,
	detectPeriodicNoteInfo,
	findWeeklyNoteFile,
	getNoteFileAtPath,
	resolveJalaliFromContext,
} from "./periodicDetection";
import {
	applyTemplateIfConfigured,
	ensureFolderExistsForPath,
	openNoteInWorkspace,
	type TPeriodicNoteKind,
} from "./workspaceActions";

export default class NoteService {
	private readonly pathBuilder: NotePathBuilder;

	constructor(
		private readonly app: App,
		private readonly plugin: PersianCalendarPlugin,
	) {
		this.pathBuilder = new NotePathBuilder(plugin);
	}

	public getDailyNoteDate(file: TFile): TJalali | null {
		return detectDailyNoteDate(this.pathBuilder, file);
	}

	public getPeriodicNoteInfo(file: TFile): TPeriodicNoteInfo | null {
		return detectPeriodicNoteInfo(this.pathBuilder, this.plugin.setting, file);
	}

	public resolveJalaliFromContext(ctx: TDateEngineContext): TJalali | null {
		return resolveJalaliFromContext(ctx);
	}

	private async openOrCreateNoteWithConfirm(options: {
		filePath: string;
		confirmTitle: string;
		confirmMessage: string;
		noteType?: TPeriodicNoteKind;
		openMode?: TOpenNoteMode;
	}) {
		const { filePath, confirmTitle, confirmMessage, noteType, openMode = "current" } = options;

		const existing = this.app.vault.getAbstractFileByPath(filePath);
		if (existing instanceof TFile) {
			await openNoteInWorkspace(this.app, existing, openMode);
			return;
		}

		if (existing instanceof TFolder) {
			Notice(`Cannot create note because a folder already exists:\n${filePath}`);
			return;
		}

		if (this.plugin.setting.askForCreateNote) {
			const confirmed = await createNoteModal(this.app, {
				title: confirmTitle,
				message: confirmMessage,
			});

			if (!confirmed) return;
		}

		if (!(await ensureFolderExistsForPath(this.app, filePath))) {
			return;
		}

		let createdFile: TFile;
		try {
			createdFile = await this.app.vault.create(filePath, "");
		} catch {
			const retry = this.app.vault.getAbstractFileByPath(filePath);
			if (!(retry instanceof TFile)) {
				Notice(`Failed to create note:\n${filePath}`);
				return;
			}
			createdFile = retry;
		}

		if (noteType) {
			await applyTemplateIfConfigured(this.app, this.plugin, createdFile, noteType);
		}

		await openNoteInWorkspace(this.app, createdFile, openMode);
		this.plugin.refreshViews();
	}

	public getWeeksWithNotes(jy: number): number[] {
		const result: number[] = [];
		for (let weekNumber = 1; weekNumber <= 53; weekNumber++) {
			if (this.getWeeklyNoteFile(jy, weekNumber)) {
				result.push(weekNumber);
			}
		}
		return result;
	}

	public getWeeklyNoteFile(jy: number, weekNumber: number): TFile | null {
		return findWeeklyNoteFile(this.app, this.pathBuilder, jy, weekNumber);
	}

	public getSeasonsWithNotes(jy: number): number[] {
		const result: number[] = [];
		for (let seasonNumber = 1; seasonNumber <= 4; seasonNumber++) {
			if (this.getPeriodicNoteFile({ mode: "seasonal", jy, seasonNumber })) {
				result.push(seasonNumber);
			}
		}
		return result;
	}

	public getDailyNoteFile(jy: number, jm: number, jd: number): TFile | null {
		return getNoteFileAtPath(this.app, this.pathBuilder.buildDailyNotePath(jy, jm, jd).filePath);
	}

	public getPeriodicNoteFile(target: TNoteNavTarget): TFile | null {
		switch (target.mode) {
			case "daily":
				return this.getDailyNoteFile(target.jy, target.jm, target.jd);
			case "weekly":
				return this.getWeeklyNoteFile(target.weekYear, target.weekNumber);
			case "monthly":
				return this.getMonthlyNoteFile(target.jy, target.jm);
			case "seasonal":
				return this.getSeasonalNoteFile(target.jy, target.seasonNumber);
			case "yearly":
				return this.getYearlyNoteFile(target.jy);
		}
	}

	public getMonthlyNoteFile(jy: number, jm: number): TFile | null {
		return getNoteFileAtPath(this.app, this.pathBuilder.buildMonthlyNotePath(jy, jm).filePath);
	}

	public getSeasonalNoteFile(jy: number, seasonNumber: number): TFile | null {
		return getNoteFileAtPath(
			this.app,
			this.pathBuilder.buildSeasonalNotePath(jy, seasonNumber).filePath,
		);
	}

	public getYearlyNoteFile(jy: number): TFile | null {
		return getNoteFileAtPath(this.app, this.pathBuilder.buildYearlyNotePath(jy).filePath);
	}

	private async deleteNoteWithConfirm(options: {
		file: TFile | null;
		confirmTitle: string;
		confirmMessage: string;
		errorNotice: string;
	}) {
		const { file, confirmTitle, confirmMessage, errorNotice } = options;
		if (!file) return;

		if (this.plugin.setting.askForDeleteNote) {
			const confirmed = await createNoteModal(this.app, {
				title: confirmTitle,
				message: confirmMessage,
			});

			if (!confirmed) return;
		}

		try {
			await this.app.fileManager.trashFile(file);
			this.plugin.refreshViews();
		} catch {
			Notice(errorNotice);
		}
	}

	public async deleteDailyNote(jy: number, jm: number, jd: number) {
		const { dateString } = this.pathBuilder.buildDailyNotePath(jy, jm, jd);
		await this.deleteNoteWithConfirm({
			file: this.getDailyNoteFile(jy, jm, jd),
			confirmTitle: t("modal.deleteDailyNote.title"),
			confirmMessage: t("modal.deleteDailyNote.message").replace("{date}", dateString),
			errorNotice: t("notice.error.dailyNoteDeleteFailed"),
		});
	}

	public async deleteWeeklyNote(jy: number, weekNumber: number) {
		const weekLabel = String(weekNumber).padStart(2, "0");
		await this.deleteNoteWithConfirm({
			file: this.getWeeklyNoteFile(jy, weekNumber),
			confirmTitle: t("modal.deleteWeeklyNote.title"),
			confirmMessage: t("modal.deleteWeeklyNote.message")
				.replace("{week}", weekLabel)
				.replace("{year}", String(jy)),
			errorNotice: t("notice.error.weeklyNoteDeleteFailed"),
		});
	}

	public async deleteMonthlyNote(jy: number, jm: number) {
		const { jMonthName } = this.pathBuilder.buildMonthlyNotePath(
			jy,
			jm,
			this.plugin.setting.language,
		);
		await this.deleteNoteWithConfirm({
			file: this.getMonthlyNoteFile(jy, jm),
			confirmTitle: t("modal.deleteMonthlyNote.title"),
			confirmMessage: t("modal.deleteMonthlyNote.message")
				.replace("{month}", jMonthName)
				.replace("{year}", String(jy)),
			errorNotice: t("notice.error.monthlyNoteDeleteFailed"),
		});
	}

	public async deleteSeasonalNote(jy: number, seasonNumber: number) {
		const { seasonName } = this.pathBuilder.buildSeasonalNotePath(
			jy,
			seasonNumber,
			this.plugin.setting.language,
		);
		await this.deleteNoteWithConfirm({
			file: this.getSeasonalNoteFile(jy, seasonNumber),
			confirmTitle: t("modal.deleteSeasonalNote.title"),
			confirmMessage: t("modal.deleteSeasonalNote.message")
				.replace("{season}", seasonName)
				.replace("{year}", String(jy)),
			errorNotice: t("notice.error.seasonalNoteDeleteFailed"),
		});
	}

	public async deleteYearlyNote(jy: number) {
		await this.deleteNoteWithConfirm({
			file: this.getYearlyNoteFile(jy),
			confirmTitle: t("modal.deleteYearlyNote.title"),
			confirmMessage: t("modal.deleteYearlyNote.message").replace("{year}", String(jy)),
			errorNotice: t("notice.error.yearlyNoteDeleteFailed"),
		});
	}

	public getDaysWithNotes(jy: number, jm: number): number[] {
		const result: number[] = [];
		const daysInMonth = jalaliMonthLength(jy, jm);

		for (let jd = 1; jd <= daysInMonth; jd++) {
			if (this.getDailyNoteFile(jy, jm, jd)) {
				result.push(jd);
			}
		}

		return result;
	}

	public async openOrCreateDailyNote(
		jy: number,
		jm: number,
		jd: number,
		openMode: TOpenNoteMode = "current",
	) {
		const { filePath, dateString } = this.pathBuilder.buildDailyNotePath(jy, jm, jd);
		const isFa = this.plugin.setting.language === "fa";

		await this.openOrCreateNoteWithConfirm({
			filePath,
			confirmTitle: isFa ? "ایجاد روزنوشت جدید" : "Create New Daily Note",
			confirmMessage: isFa
				? `روزنوشت \u202A${dateString}\u202C ایجاد شود؟`
				: `Create daily note for ${dateString}?`,
			noteType: "daily",
			openMode,
		});
	}

	public async openOrCreateWeeklyNote(
		jy: number,
		weekNumber: number,
		openMode: TOpenNoteMode = "current",
	) {
		const filePath =
			this.getWeeklyNoteFile(jy, weekNumber)?.path ??
			this.pathBuilder.buildWeeklyNotePath(jy, weekNumber).filePath;
		const weekLabel = String(weekNumber).padStart(2, "0");
		const isFa = this.plugin.setting.language === "fa";

		await this.openOrCreateNoteWithConfirm({
			filePath,
			confirmTitle: isFa ? "ایجاد هفته‌نوشت جدید" : "Create New Weekly Note",
			confirmMessage: isFa
				? `هفته‌نوشت هفته‌ی ${weekLabel}ام سال ${jy} ایجاد شود؟`
				: `Create weekly note for week ${weekLabel} of ${jy}?`,
			noteType: "weekly",
			openMode,
		});
	}

	public async openOrCreateMonthlyNote(
		jy: number,
		jm: number,
		openMode: TOpenNoteMode = "current",
	) {
		const { filePath, jMonthName } = this.pathBuilder.buildMonthlyNotePath(jy, jm);
		const isFa = this.plugin.setting.language === "fa";

		await this.openOrCreateNoteWithConfirm({
			filePath,
			confirmTitle: isFa ? "ایجاد ماه‌نوشت جدید" : "Create New Monthly Note",
			confirmMessage: isFa
				? `ماه‌نوشت ${jMonthName} ${jy} ایجاد شود؟`
				: `Create monthly note for ${jMonthName} ${jy}?`,
			noteType: "monthly",
			openMode,
		});
	}

	public async openOrCreateSeasonalNote(
		jy: number,
		seasonNumber: number,
		openMode: TOpenNoteMode = "current",
	) {
		const { filePath, seasonName } = this.pathBuilder.buildSeasonalNotePath(jy, seasonNumber);
		const isFa = this.plugin.setting.language === "fa";

		await this.openOrCreateNoteWithConfirm({
			filePath,
			confirmTitle: isFa ? "ایجاد فصل‌نوشت جدید" : "Create New Seasonal Note",
			confirmMessage: isFa
				? `فصل‌نوشت ${seasonName} ${jy} ایجاد شود؟`
				: `Create seasonal note for ${seasonName} ${jy}?`,
			noteType: "seasonal",
			openMode,
		});
	}

	public async openOrCreateYearlyNote(jy: number, openMode: TOpenNoteMode = "current") {
		const { filePath } = this.pathBuilder.buildYearlyNotePath(jy);
		const isFa = this.plugin.setting.language === "fa";

		await this.openOrCreateNoteWithConfirm({
			filePath,
			confirmTitle: isFa ? "ایجاد سال‌نوشت جدید" : "Create New Yearly Note",
			confirmMessage: isFa ? `سال‌نوشت ${jy} ایجاد شود؟` : `Create yearly note for ${jy}?`,
			noteType: "yearly",
			openMode,
		});
	}
}
