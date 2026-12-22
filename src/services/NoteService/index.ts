import type { App } from "obsidian";
import { TFile, TFolder } from "obsidian";
import { createNoteModal, Notice } from "src/components";
import { t } from "src/languages";
import type { Profile, TSetting } from "src/types";
import { profiles, kinds, noteStorage, folded, unsafe } from "../profiles";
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
	buildLegacyWeeklyNotePath,
	detectDailyNoteDate,
	matches,
	detectPeriodicNoteInfo,
	findWeeklyNoteFile,
	getNoteFileAtPath,
	resolveJalaliFromContext,
} from "./periodicDetection";
import {
	applyTemplateIfConfigured,
	ensureFolderExistsForPath,
	openNoteInWorkspace,
} from "./workspaceActions";

export default class NoteService {
	readonly pathBuilder: NotePathBuilder;
	readonly setting: TSetting;
	private cached?: {
		data: TSetting["profiles"];
		items: NoteService[];
		roots: Map<string, Set<NoteService>>;
		templates: Set<string>;
	};
	private prefixes: string[] = [];
	constructor(
		private readonly app: App,
		readonly plugin: PersianCalendarPlugin,
		readonly profile?: Profile,
	) {
		this.setting = profile ? { ...plugin.setting, ...noteStorage(profile.notes) } : plugin.setting;
		this.pathBuilder = new NotePathBuilder(this);
		if (profile)
			this.prefixes = kinds.map(
				(kind) =>
					this.pathBuilder.normalizeFolderPath(this.setting[`${kind}NotesPath`]).split("[")[0],
			);
	}
	get all(): NoteService[] {
		if (this.profile) return this.plugin.noteService.all;
		const { profiles: data } = this.plugin.setting;
		if (!data) return [this];
		if (!this.cached || !this.cached.items[0].valid) {
			const items = profiles(this.setting).map((p) => new NoteService(this.app, this.plugin, p));
			const roots = new Map<string, Set<NoteService>>();
			const templates = new Set<string>();
			for (const service of items) {
				for (const prefix of service.prefixes) {
					const key = prefix.includes("/") ? prefix.split("/")[0] : "";
					if (!roots.has(key)) roots.set(key, new Set());
					roots.get(key)?.add(service);
				}
				for (const k of kinds) {
					const path = service.setting[`${k}TemplatePath`];
					if (path) templates.add(folded(path));
				}
			}
			this.cached = {
				data,
				items,
				roots,
				templates,
			};
		}
		return this.cached.items;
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
		return this.profile
			? this.plugin.setting.profiles === this.setting.profiles &&
					this.plugin.setting.weekCalculation === this.setting.weekCalculation &&
					this.plugin.setting.dailyNoteFormat === this.setting.dailyNoteFormat &&
					this.plugin.setting.monthlyNoteNaming === this.setting.monthlyNoteNaming &&
					this.plugin.setting.yearlyNoteNaming === this.setting.yearlyNoteNaming
			: !this.plugin.setting.profiles;
	}
	readonly writing = new Set<string>();
	isTemplate(path: string) {
		const root = this.plugin.noteService;
		if (root.cached?.data !== this.plugin.setting.profiles) void root.all;
		return root.cached?.templates.has(folded(path)) ?? false;
	}
	private reserved(path: string) {
		const key = folded(path);
		return (
			this.isTemplate(path) ||
			this.plugin.setting.vaultEventSources.some(
				(s) => folded(s.path.replace(/\.md$/, "") + ".md") === key,
			)
		);
	}
	private classify(path: string) {
		if (!this.valid || unsafe(path)) return null;
		const found = matches(this.pathBuilder, this.setting, path);
		if (found.length > 1 || (found.length && this.reserved(path)))
			throw Error(t("profiles.conflict"));
		return found[0] ?? null;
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
		let result: { service: NoteService; info: TPeriodicNoteInfo } | null = null;
		try {
			const root = this.plugin.noteService;
			void root.all;
			const roots = root.cached?.roots;
			const prefix = path.split("/", 1)[0];
			const wildcard = roots?.get("");
			const candidates = roots?.get(prefix);
			if (!wildcard && !candidates) return null;
			for (const service of new Set([...(candidates ?? []), ...(wildcard ?? [])])) {
				if (!service.prefixes.some((p) => path.startsWith(p))) continue;
				const info = service.classify(path);
				if (!info) continue;
				if (result) return "conflict";
				result = { service, info };
			}
		} catch {
			return "conflict";
		}
		return result;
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
		if (!this.valid) return false;
		if (!this.profile) return true;
		try {
			const match = this.resolvePath(path);
			if (!match || match === "conflict" || match.service !== this) return false;
			const info = match.info;
			if (info.type !== target.mode) return false;
			switch (info.type) {
				case "daily":
					return (
						target.mode === "daily" &&
						info.jy === target.jy &&
						info.jm === target.jm &&
						info.jd === target.jd
					);
				case "weekly":
					return (
						target.mode === "weekly" &&
						info.weekYear === target.weekYear &&
						info.weekNumber === target.weekNumber
					);
				case "monthly":
					return target.mode === "monthly" && info.jy === target.jy && info.jm === target.jm;
				case "seasonal":
					return (
						target.mode === "seasonal" &&
						info.jy === target.jy &&
						info.seasonNumber === target.seasonNumber
					);
				case "yearly":
					return target.mode === "yearly" && info.jy === target.jy;
			}
		} catch {
			return false;
		}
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
		confirmTitle: string;
		target: TNoteNavTarget;
		openMode?: TOpenNoteMode;
	}) {
		const { filePath, confirmTitle, target, openMode = "current" } = options;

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
			Notice(`Cannot create note because a folder already exists:\n${filePath}`);
			return;
		}

		if (this.plugin.setting.askForCreateNote) {
			const confirmed = await createNoteModal(this.app, {
				title: confirmTitle,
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
			let createdFile: TFile;
			try {
				createdFile = await this.app.vault.create(filePath, "");
			} catch {
				const retry = this.app.vault.getAbstractFileByPath(filePath);
				if (!(retry instanceof TFile)) {
					Notice(`Failed to create note:\n${filePath}`);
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
			if (stillOwned()) {
				await applyTemplateIfConfigured(
					this.app,
					this.plugin,
					createdFile,
					target.mode,
					stillOwned,
					this.setting[`${target.mode}TemplatePath`],
				);
			}

			if (!stillOwned()) return;
			await openNoteInWorkspace(this.app, createdFile, openMode);
			this.plugin.refreshViews();
		} finally {
			writing.delete(filePath);
		}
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
		const file = findWeeklyNoteFile(this.app, this.pathBuilder, jy, weekNumber);
		return file && this.permitted(file.path, { mode: "weekly", weekYear: jy, weekNumber })
			? file
			: null;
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
		const file = getNoteFileAtPath(
			this.app,
			this.pathBuilder.buildMonthlyNotePath(jy, jm).filePath,
		);
		return file && this.permitted(file.path, { mode: "monthly", jy, jm }) ? file : null;
	}

	public getSeasonalNoteFile(jy: number, seasonNumber: number): TFile | null {
		const file = getNoteFileAtPath(
			this.app,
			this.pathBuilder.buildSeasonalNotePath(jy, seasonNumber).filePath,
		);
		return file && this.permitted(file.path, { mode: "seasonal", jy, seasonNumber }) ? file : null;
	}

	public getYearlyNoteFile(jy: number): TFile | null {
		const file = getNoteFileAtPath(this.app, this.pathBuilder.buildYearlyNotePath(jy).filePath);
		return file && this.permitted(file.path, { mode: "yearly", jy }) ? file : null;
	}

	private async deleteNoteWithConfirm(options: {
		file: TFile | null;
		target: TNoteNavTarget;
		confirmTitle: string;
		confirmMessage: string;
		errorNotice: string;
	}) {
		const { file, confirmTitle, confirmMessage, errorNotice } = options;
		if (!file) return;
		const path = file.path;
		const valid = () =>
			this.permitted(path, options.target) &&
			(!this.profile || this.pathFor(options.target) === path) &&
			file.path === path &&
			getNoteFileAtPath(this.app, path) === file;
		if (!valid()) return;

		if (this.plugin.setting.askForDeleteNote) {
			const confirmed = await createNoteModal(this.app, {
				title: confirmTitle,
				message: this.profile
					? this.profile.name + "\n" + path + "\n" + confirmMessage
					: confirmMessage,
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
		const { dateString } = this.pathBuilder.buildDailyNotePath(jy, jm, jd);
		await this.deleteNoteWithConfirm({
			target: { mode: "daily", jy, jm, jd },
			file: this.getDailyNoteFile(jy, jm, jd),
			confirmTitle: t("modal.deleteDailyNote.title"),
			confirmMessage: t("modal.deleteDailyNote.message").replace("{date}", dateString),
			errorNotice: t("notice.error.dailyNoteDeleteFailed"),
		});
	}

	public async deleteWeeklyNote(jy: number, weekNumber: number) {
		const weekLabel = String(weekNumber).padStart(2, "0");
		await this.deleteNoteWithConfirm({
			target: { mode: "weekly", weekYear: jy, weekNumber },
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
			target: { mode: "monthly", jy, jm },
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
			target: { mode: "seasonal", jy, seasonNumber },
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
			target: { mode: "yearly", jy },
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

		await this.openOrCreateNoteWithConfirm({
			filePath,
			confirmTitle: t("modal.createNote.daily.title").replace("{date}", dateString),
			target: { mode: "daily", jy, jm, jd },
			openMode,
		});
	}

	public async openOrCreateWeeklyNote(
		jy: number,
		weekNumber: number,
		openMode: TOpenNoteMode = "current",
	) {
		const filePath = this.pathFor({ mode: "weekly", weekYear: jy, weekNumber });
		const weekLabel = String(weekNumber).padStart(2, "0");

		await this.openOrCreateNoteWithConfirm({
			filePath,
			confirmTitle: t("modal.createNote.weekly.title")
				.replace("{week}", weekLabel)
				.replace("{year}", String(jy)),
			target: { mode: "weekly", weekYear: jy, weekNumber },
			openMode,
		});
	}

	public async openOrCreateMonthlyNote(
		jy: number,
		jm: number,
		openMode: TOpenNoteMode = "current",
	) {
		const { filePath, jMonthName } = this.pathBuilder.buildMonthlyNotePath(
			jy,
			jm,
			this.plugin.setting.language,
		);

		await this.openOrCreateNoteWithConfirm({
			filePath,
			confirmTitle: t("modal.createNote.monthly.title")
				.replace("{month}", jMonthName)
				.replace("{year}", String(jy)),
			target: { mode: "monthly", jy, jm },
			openMode,
		});
	}

	public async openOrCreateSeasonalNote(
		jy: number,
		seasonNumber: number,
		openMode: TOpenNoteMode = "current",
	) {
		const { filePath, seasonName } = this.pathBuilder.buildSeasonalNotePath(
			jy,
			seasonNumber,
			this.plugin.setting.language,
		);

		await this.openOrCreateNoteWithConfirm({
			filePath,
			confirmTitle: t("modal.createNote.seasonal.title")
				.replace("{season}", seasonName)
				.replace("{year}", String(jy)),
			target: { mode: "seasonal", jy, seasonNumber },
			openMode,
		});
	}

	public async openOrCreateYearlyNote(jy: number, openMode: TOpenNoteMode = "current") {
		const { filePath } = this.pathBuilder.buildYearlyNotePath(jy);

		await this.openOrCreateNoteWithConfirm({
			filePath,
			confirmTitle: t("modal.createNote.yearly.title").replace("{year}", String(jy)),
			target: { mode: "yearly", jy },
			openMode,
		});
	}
}
