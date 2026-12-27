import type { App } from "obsidian";
import { TFile, TFolder } from "obsidian";
import { createNoteModal, Notice } from "src/components";
import { t } from "src/languages";
import type { NoteKind, Profile, TSetting } from "src/types";
import {
	enablementKeys,
	isNoteKindEnabled,
	namingKeys,
	noteEnablement,
	noteStorage,
	profiles,
} from "../profiles";
import type PersianCalendarPlugin from "src/main";
import NotePathBuilder from "src/services/NotePathBuilder";
import type {
	TDateEngineContext,
	TJalali,
	TNoteNavTarget,
	TOpenNoteMode,
	TPeriodicNoteInfo,
} from "src/types";
import { jalaliMonthLength, jalaliToCalendarDate } from "src/utils/dateUtils";
import {
	buildLegacyWeeklyNotePath,
	detectDailyNoteDate,
	detectPeriodicNoteInfo,
	findWeeklyNoteFile,
	getNoteFileAtPath,
	resolveJalaliFromContext,
} from "./periodicDetection";
import { ensureFolderExistsForPath, openNoteInWorkspace } from "./workspaceActions";
import { ProfileNoteIndex, isPermittedNoteTarget } from "./profileOwnership";

function noteFilenameFromPath(filePath: string): string {
	const name = filePath.split("/").pop() ?? filePath;
	return name.endsWith(".md") ? name.slice(0, -3) : name;
}

function formatNoteConfirmTitle(
	action: "createNote" | "deleteNote",
	mode: TNoteNavTarget["mode"],
	filePath: string,
): string {
	const filename = noteFilenameFromPath(filePath);
	return t(`modal.${action}.${mode}.title`).replace("{filename}", () => filename);
}

export default class NoteService {
	readonly pathBuilder: NotePathBuilder;
	readonly setting: TSetting;
	private index?: ProfileNoteIndex;
	constructor(
		private readonly app: App,
		readonly plugin: PersianCalendarPlugin,
		readonly profile?: Profile,
	) {
		this.setting = profile
			? {
					...plugin.setting,
					...noteStorage(profile.notes),
					...noteEnablement(profile),
				}
			: plugin.setting;
		this.pathBuilder = new NotePathBuilder(this);
	}

	private get profileIndex(): ProfileNoteIndex {
		return (this.index ??= new ProfileNoteIndex(
			this,
			(profile) => new NoteService(this.app, this.plugin, profile),
		));
	}

	get all(): NoteService[] {
		if (this.profile) return this.plugin.noteService.all;
		return this.profileIndex.all();
	}
	get current(): NoteService {
		if (!this.setting.profiles) return this;
		return this.all.find((s) => s.profile?.id === this.plugin.activeProfileId) ?? this.all[0];
	}
	private stopped = false;
	stop() {
		this.stopped = true;
	}
	get valid() {
		if (this.stopped || this.plugin.noteService?.stopped) return false;
		if (!this.profile) return !this.plugin.setting.profiles;
		const isDefault = this.profile.id === profiles(this.plugin.setting)[0].id;
		return (
			this.plugin.setting.profiles === this.setting.profiles &&
			namingKeys.every((key) => this.plugin.setting[key] === this.setting[key]) &&
			(!isDefault || enablementKeys.every((key) => this.plugin.setting[key] === this.setting[key]))
		);
	}
	readonly writing = new Set<string>();
	isKindEnabled(kind: NoteKind): boolean {
		return isNoteKindEnabled(this.setting, kind);
	}
	isTemplate(path: string) {
		return this.plugin.noteService.profileIndex.isTemplate(path);
	}
	owner(file: TFile) {
		const match = this.resolvePath(file.path);
		if (
			match &&
			match !== "conflict" &&
			match.info.type === "weekly" &&
			match.service.profile &&
			match.service.getWeeklyNoteFile(match.info.weekYear, match.info.weekNumber) !== file
		)
			return "shadowed";
		return match;
	}
	resolvePath(path: string): { service: NoteService; info: TPeriodicNoteInfo } | null | "conflict" {
		if (!this.plugin.setting.profiles) {
			const info = detectPeriodicNoteInfo(this.pathBuilder, this.setting, {
				path,
				basename: path.slice(path.lastIndexOf("/") + 1, -3),
			});
			return info ? { service: this, info } : null;
		}
		try {
			return this.plugin.noteService.profileIndex.resolvePath(path);
		} catch {
			return "conflict";
		}
	}
	public getDailyNoteDate(file: TFile): TJalali | null {
		if (!this.setting.profiles) return detectDailyNoteDate(this.pathBuilder, file);
		const info = this.getPeriodicNoteInfo(file);
		return info?.type === "daily" ? { jy: info.jy, jm: info.jm, jd: info.jd } : null;
	}
	public getPeriodicNoteInfo(file: TFile): TPeriodicNoteInfo | null {
		if (!this.setting.profiles) return detectPeriodicNoteInfo(this.pathBuilder, this.setting, file);
		const owner = this.owner(file);
		return owner &&
			typeof owner !== "string" &&
			owner.service === (this.profile ? this : this.current)
			? owner.info
			: null;
	}
	private permitted(path: string, target: TNoteNavTarget) {
		return isPermittedNoteTarget(this, path, target);
	}
	pathFor(target: TNoteNavTarget) {
		const b = this.pathBuilder;
		switch (target.mode) {
			case "daily":
				return b.buildDailyNotePath(target.jy, target.jm, target.jd).filePath;
			case "weekly":
				return (
					findWeeklyNoteFile(this.app, b, target.weekYear, target.weekNumber)?.path ??
					b.buildWeeklyNotePath(target.weekYear, target.weekNumber).filePath
				);
			case "monthly":
				return b.buildMonthlyNotePath(target.jy, target.jm).filePath;
			case "seasonal":
				return b.buildSeasonalNotePath(target.jy, target.seasonNumber).filePath;
			case "yearly":
				return b.buildYearlyNotePath(target.jy).filePath;
		}
	}
	hasWeeklyAlias(target: TNoteNavTarget) {
		if (target.mode !== "weekly" || target.weekNumber >= 10) return false;
		const legacy = buildLegacyWeeklyNotePath(this.pathBuilder, target.weekYear, target.weekNumber);
		const canonical = this.pathBuilder.buildWeeklyNotePath(
			target.weekYear,
			target.weekNumber,
		).filePath;
		return !!(
			legacy &&
			getNoteFileAtPath(this.app, legacy) &&
			getNoteFileAtPath(this.app, canonical)
		);
	}
	available(target: TNoteNavTarget) {
		if (!this.isKindEnabled(target.mode)) return false;
		const path = this.pathFor(target);
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!this.permitted(path, target) || file instanceof TFolder || (file && file.path !== path))
			return false;
		const parts = path.split("/");
		while (parts.length > 1) {
			parts.pop();
			const folder = parts.join("/");
			const parent = this.app.vault.getAbstractFileByPath(folder);
			if (parent && (!(parent instanceof TFolder) || parent.path !== folder)) return false;
		}
		return true;
	}
	open(target: TNoteNavTarget, mode: TOpenNoteMode = "current") {
		switch (target.mode) {
			case "daily":
				return this.openOrCreateDailyNote(target.jy, target.jm, target.jd, mode);
			case "weekly":
				return this.openOrCreateWeeklyNote(target.weekYear, target.weekNumber, mode);
			case "monthly":
				return this.openOrCreateMonthlyNote(target.jy, target.jm, mode);
			case "seasonal":
				return this.openOrCreateSeasonalNote(target.jy, target.seasonNumber, mode);
			case "yearly":
				return this.openOrCreateYearlyNote(target.jy, mode);
		}
	}
	public resolveJalaliFromContext(ctx: TDateEngineContext): TJalali | null {
		return resolveJalaliFromContext(ctx);
	}

	private async openOrCreateNoteWithConfirm(options: {
		filePath: string;
		target: TNoteNavTarget;
		openMode?: TOpenNoteMode;
	}) {
		const { filePath, target, openMode = "current" } = options;
		if (!this.isKindEnabled(target.mode)) return;

		const valid = () =>
			this.permitted(filePath, target) && (!this.profile || this.pathFor(target) === filePath);
		if (!valid() || (this.profile && !this.available(target))) {
			Notice(t("profiles.conflict") + " " + filePath);
			return;
		}
		const existing = this.app.vault.getAbstractFileByPath(filePath);
		if (existing instanceof TFile) {
			if (this.profile && existing.path !== filePath) {
				Notice(t("profiles.conflict"));
				return;
			}
			await openNoteInWorkspace(this.app, existing, openMode);
			return;
		}

		if (existing instanceof TFolder) {
			Notice(`${t("notice.error.noteFolder")}\n${filePath}`);
			return;
		}

		if (this.plugin.setting.askForCreateNote) {
			const confirmed = await createNoteModal(this.app, {
				title: formatNoteConfirmTitle("createNote", target.mode, filePath),
				confirmText: t("modal.createNote.confirmBtn"),
				message: "",
			});

			if (!confirmed) return;
		}

		if (!valid()) return;
		try {
			if (!(await ensureFolderExistsForPath(this.app, filePath))) return;
		} catch {
			Notice(t("profiles.folderFailed") + " " + filePath);
			return;
		}

		if (!valid()) return;
		const writing = this.plugin.noteService?.writing ?? this.writing;
		if (writing.has(filePath)) return;
		writing.add(filePath);
		try {
			// Obsidian should see the properties and body together on the first read.
			const templatePath = this.setting[`${target.mode}TemplatePath`];
			let content = "";
			if (templatePath.trim()) {
				const rendered = await this.plugin.placeholder.getTemplateContent(templatePath, {
					fileName: noteFilenameFromPath(filePath),
					fileDate:
						target.mode === "daily" ? jalaliToCalendarDate(target.jy, target.jm, target.jd) : null,
				});
				if (!valid()) return;
				if (rendered === null && this.plugin.setting.profiles)
					Notice(t("profiles.templateFailed") + " " + templatePath);
				content = rendered ?? "";
			}
			let createdFile: TFile;
			try {
				createdFile = await this.app.vault.create(filePath, content);
			} catch {
				const retry = this.app.vault.getAbstractFileByPath(filePath);
				if (!(retry instanceof TFile)) {
					Notice(`${t("notice.error.createNote")}\n${filePath}`);
					return;
				}
				if (valid() && retry.path === filePath)
					await openNoteInWorkspace(this.app, retry, openMode);
				return;
			}

			const stillOwned = () =>
				valid() &&
				createdFile.path === filePath &&
				getNoteFileAtPath(this.app, filePath) === createdFile;
			if (!stillOwned()) return;
			await openNoteInWorkspace(this.app, createdFile, openMode);
			this.plugin.refreshViews();
		} finally {
			writing.delete(filePath);
		}
	}

	public getWeeksWithNotes(jy: number): number[] {
		if (!this.isKindEnabled("weekly")) return [];
		const result: number[] = [];
		for (let weekNumber = 1; weekNumber <= 53; weekNumber++) {
			if (this.getWeeklyNoteFile(jy, weekNumber)) {
				result.push(weekNumber);
			}
		}
		return result;
	}

	public getWeeklyNoteFile(jy: number, weekNumber: number): TFile | null {
		if (!this.isKindEnabled("weekly")) return null;
		const file = findWeeklyNoteFile(this.app, this.pathBuilder, jy, weekNumber);
		return file && this.permitted(file.path, { mode: "weekly", weekYear: jy, weekNumber })
			? file
			: null;
	}

	public getSeasonsWithNotes(jy: number): number[] {
		if (!this.isKindEnabled("seasonal")) return [];
		const result: number[] = [];
		for (let seasonNumber = 1; seasonNumber <= 4; seasonNumber++) {
			if (this.getPeriodicNoteFile({ mode: "seasonal", jy, seasonNumber })) {
				result.push(seasonNumber);
			}
		}
		return result;
	}

	public getDailyNoteFile(jy: number, jm: number, jd: number): TFile | null {
		const file = getNoteFileAtPath(
			this.app,
			this.pathBuilder.buildDailyNotePath(jy, jm, jd).filePath,
		);
		return file && this.permitted(file.path, { mode: "daily", jy, jm, jd }) ? file : null;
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
		if (!this.isKindEnabled("monthly")) return null;
		const file = getNoteFileAtPath(
			this.app,
			this.pathBuilder.buildMonthlyNotePath(jy, jm).filePath,
		);
		return file && this.permitted(file.path, { mode: "monthly", jy, jm }) ? file : null;
	}

	public getSeasonalNoteFile(jy: number, seasonNumber: number): TFile | null {
		if (!this.isKindEnabled("seasonal")) return null;
		const file = getNoteFileAtPath(
			this.app,
			this.pathBuilder.buildSeasonalNotePath(jy, seasonNumber).filePath,
		);
		return file && this.permitted(file.path, { mode: "seasonal", jy, seasonNumber }) ? file : null;
	}

	public getYearlyNoteFile(jy: number): TFile | null {
		if (!this.isKindEnabled("yearly")) return null;
		const file = getNoteFileAtPath(this.app, this.pathBuilder.buildYearlyNotePath(jy).filePath);
		return file && this.permitted(file.path, { mode: "yearly", jy }) ? file : null;
	}

	private async deleteNoteWithConfirm(options: {
		file: TFile | null;
		target: TNoteNavTarget;
		errorNotice: string;
	}) {
		const { file, target, errorNotice } = options;
		if (!this.isKindEnabled(target.mode) || !file) return;
		const path = file.path;
		const valid = () =>
			this.permitted(path, target) &&
			(!this.profile || this.pathFor(target) === path) &&
			file.path === path &&
			getNoteFileAtPath(this.app, path) === file;
		if (!valid()) return;

		if (this.plugin.setting.askForDeleteNote) {
			const confirmed = await createNoteModal(this.app, {
				title: formatNoteConfirmTitle("deleteNote", target.mode, path),
				confirmText: t("modal.deleteNote.confirmBtn"),
				message: "",
				destructive: true,
			});

			if (!confirmed) return;
		}

		try {
			if (valid()) await this.app.fileManager.trashFile(file);
			this.plugin.refreshViews();
		} catch {
			Notice(errorNotice);
		}
	}

	public async deleteDailyNote(jy: number, jm: number, jd: number) {
		await this.deleteNoteWithConfirm({
			target: { mode: "daily", jy, jm, jd },
			file: this.getDailyNoteFile(jy, jm, jd),
			errorNotice: t("notice.error.dailyNoteDeleteFailed"),
		});
	}

	public async deleteWeeklyNote(jy: number, weekNumber: number) {
		await this.deleteNoteWithConfirm({
			target: { mode: "weekly", weekYear: jy, weekNumber },
			file: this.getWeeklyNoteFile(jy, weekNumber),
			errorNotice: t("notice.error.weeklyNoteDeleteFailed"),
		});
	}

	public async deleteMonthlyNote(jy: number, jm: number) {
		await this.deleteNoteWithConfirm({
			target: { mode: "monthly", jy, jm },
			file: this.getMonthlyNoteFile(jy, jm),
			errorNotice: t("notice.error.monthlyNoteDeleteFailed"),
		});
	}

	public async deleteSeasonalNote(jy: number, seasonNumber: number) {
		await this.deleteNoteWithConfirm({
			target: { mode: "seasonal", jy, seasonNumber },
			file: this.getSeasonalNoteFile(jy, seasonNumber),
			errorNotice: t("notice.error.seasonalNoteDeleteFailed"),
		});
	}

	public async deleteYearlyNote(jy: number) {
		await this.deleteNoteWithConfirm({
			target: { mode: "yearly", jy },
			file: this.getYearlyNoteFile(jy),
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
		const target: TNoteNavTarget = { mode: "daily", jy, jm, jd };

		await this.openOrCreateNoteWithConfirm({
			filePath: this.pathFor(target),
			target,
			openMode,
		});
	}

	public async openOrCreateWeeklyNote(
		jy: number,
		weekNumber: number,
		openMode: TOpenNoteMode = "current",
	) {
		const target: TNoteNavTarget = { mode: "weekly", weekYear: jy, weekNumber };

		await this.openOrCreateNoteWithConfirm({
			filePath: this.pathFor(target),
			target,
			openMode,
		});
	}

	public async openOrCreateMonthlyNote(
		jy: number,
		jm: number,
		openMode: TOpenNoteMode = "current",
	) {
		const target: TNoteNavTarget = { mode: "monthly", jy, jm };

		await this.openOrCreateNoteWithConfirm({
			filePath: this.pathFor(target),
			target,
			openMode,
		});
	}

	public async openOrCreateSeasonalNote(
		jy: number,
		seasonNumber: number,
		openMode: TOpenNoteMode = "current",
	) {
		const target: TNoteNavTarget = { mode: "seasonal", jy, seasonNumber };

		await this.openOrCreateNoteWithConfirm({
			filePath: this.pathFor(target),
			target,
			openMode,
		});
	}

	public async openOrCreateYearlyNote(jy: number, openMode: TOpenNoteMode = "current") {
		const target: TNoteNavTarget = { mode: "yearly", jy };

		await this.openOrCreateNoteWithConfirm({
			filePath: this.pathFor(target),
			target,
			openMode,
		});
	}
}
