import type { FrontMatterCache, TAbstractFile } from "obsidian";
import Notice from "src/components/Notice";
import { t } from "src/languages";
import { TFile } from "obsidian";
import { DEFAULT_SETTING } from "src/constants";
import type NoteService from "../NoteService";
import type PersianCalendarPlugin from "src/main";
import type { TPeriodicNoteInfo } from "src/types";
import { detectPeriodicNoteInfo } from "../NoteService/periodicDetection";
import { FormatError } from "persian-date-engine";
import {
	calendarDaysBetween,
	dateToEndDayOfSeasonCalendarDate,
	getDaysInJalaliYear,
	jalaliMonthLength,
	jalaliToCalendarDate,
} from "src/utils/dateUtils";

const AUTO = "pc-auto-link";
const LINKS = "pc-links";
const skipWrite = new Error("Skip periodic note frontmatter write");
const children = {
	weekly: ["daily"],
	monthly: ["daily", "weekly"],
	seasonal: ["daily", "weekly", "monthly"],
	yearly: ["daily", "weekly", "monthly", "seasonal"],
} as const;

type Period = {
	info: TPeriodicNoteInfo;
	firstDay: number;
	length: number;
};

function dayNumber(jy: number, jm: number, jd: number): number {
	const date = jalaliToCalendarDate(jy, jm, jd);
	return date.calendar.toJulianDay(date);
}

function periodOf(info: TPeriodicNoteInfo | null): Period | null {
	if (!info) return null;
	switch (info.type) {
		case "daily":
			return { info, firstDay: dayNumber(info.jy, info.jm, info.jd), length: 1 };
		case "weekly": {
			const { jy, jm, jd } = info.anchor;
			return { info, firstDay: dayNumber(jy, jm, jd), length: 7 };
		}
		case "monthly":
			return {
				info,
				firstDay: dayNumber(info.jy, info.jm, 1),
				length: jalaliMonthLength(info.jy, info.jm),
			};
		case "seasonal": {
			const firstMonth = 3 * (info.seasonNumber - 1) + 1;
			const start = jalaliToCalendarDate(info.jy, firstMonth, 1);
			const end = dateToEndDayOfSeasonCalendarDate(start);
			return {
				info,
				firstDay: start.calendar.toJulianDay(start),
				length: calendarDaysBetween(start, end) + 1,
			};
		}
		case "yearly":
			return { info, firstDay: dayNumber(info.jy, 1, 1), length: getDaysInJalaliYear(info.jy) };
	}
}

function hasLinkProperties(fm?: FrontMatterCache): fm is FrontMatterCache {
	return !!fm && typeof fm === "object" && (AUTO in fm || LINKS in fm);
}

function sameLinks(current: unknown, desired: string[] | undefined): boolean {
	if (!desired) return current === undefined;
	return (
		Array.isArray(current) &&
		current.length === desired.length &&
		desired.every((link, index) => link === current[index])
	);
}

export default class PeriodicNoteLinker {
	private periods = new Map<TFile, Period & { service: NoteService }>();
	private managed = new Set<TFile>();
	private indexed = false;
	private revision = 0;
	private conflicts = new Set<TFile>();
	private byFirstDay?: Map<number, TFile[]>;
	private pending = new Set<TFile>();
	private allPending = false;
	private awaitingResolution = false;
	private running = false;
	private stopped = false;
	private timer?: number;

	constructor(private readonly plugin: PersianCalendarPlugin) {}

	// A non-periodic namesake can also change Obsidian's shortest unique link path.
	filesChanged(file?: TAbstractFile) {
		this.revision++;
		if (file instanceof TFile) {
			this.periods.delete(file);
			this.managed.delete(file);
			this.conflicts.delete(file);
			if (
				this.indexed &&
				file.path.endsWith(".md") &&
				this.plugin.app.vault.getFileByPath(file.path) === file
			)
				this.track(file);
		} else this.indexed = false;
		this.byFirstDay = undefined;
		this.awaitingResolution = true;
		this.allPending = true;
		this.schedule();
	}

	// A label change or promotion leaves path membership unchanged.
	rebindProfiles() {
		this.revision++;
		const services = new Map(
			this.plugin.noteService.all.map((service) => [service.profile?.id, service]),
		);
		for (const period of this.periods.values()) {
			const service = services.get(period.service.profile?.id);
			if (!service) {
				this.filesChanged();
				return;
			}
			period.service = service;
		}
		if (this.running) {
			this.allPending = true;
			this.schedule();
		}
	}
	cacheResolved() {
		// File events can precede the cache that Obsidian uses to disambiguate links.
		if (!this.awaitingResolution) return;
		this.awaitingResolution = false;
		this.allPending = true;
		this.schedule();
	}

	metadataChanged(file: TFile, frontmatter?: FrontMatterCache) {
		if (!hasLinkProperties(frontmatter)) {
			this.managed.delete(file);
			return;
		}
		this.managed.add(file);
		this.pending.add(file);
		this.schedule();
	}

	stop() {
		this.stopped = true;
		window.clearTimeout(this.timer);
	}

	private schedule() {
		if (this.stopped || this.timer !== undefined || this.running) return;
		this.timer = window.setTimeout(() => void this.flush(), 100);
	}

	private reportedConflict?: string;
	private async flush() {
		this.timer = undefined;
		this.running = true;
		try {
			this.ensureIndex();
			const conflict = this.conflicts.values().next().value?.path;
			if (conflict && conflict !== this.reportedConflict)
				Notice(t("notice.error.linksBlocked") + " " + conflict);
			this.reportedConflict = conflict;
			const files = this.allPending ? new Set(this.managed) : this.pending;
			this.pending = new Set();
			this.allPending = false;
			for (const file of files) {
				if (this.stopped) break;
				if (!file.path.endsWith(".md")) continue;
				const fm = this.plugin.app.metadataCache.getFileCache(file)?.frontmatter;
				if (!hasLinkProperties(fm)) continue;
				try {
					await this.sync(file, fm);
				} catch (error) {
					if (error !== skipWrite) {
						reportError(
							new Error(`Persian Calendar could not synchronize links for ${file.path}`, {
								cause: error,
							}),
						);
					}
				}
			}
		} catch (error) {
			this.allPending = false;
			this.pending.clear();
			reportError(error);
		} finally {
			this.running = false;
			if (this.allPending || this.pending.size) this.schedule();
		}
	}

	private track(file: TFile) {
		if (hasLinkProperties(this.plugin.app.metadataCache.getFileCache(file)?.frontmatter))
			this.managed.add(file);
		try {
			const owner = this.plugin.noteService.resolvePath(file.path);
			if (owner === "conflict") {
				this.conflicts.add(file);
				return;
			}
			if (!owner) return;
			const period = periodOf(owner.info);
			if (period) this.periods.set(file, { ...period, service: owner.service });
		} catch (error) {
			if (!(error instanceof FormatError)) this.conflicts.add(file);
		}
	}
	private ensureIndex() {
		if (this.indexed) return;
		this.periods.clear();
		this.managed.clear();
		this.conflicts.clear();
		for (const file of this.plugin.app.vault.getMarkdownFiles()) this.track(file);
		this.indexed = true;
	}
	dailyNotes() {
		this.ensureIndex();
		const active = this.plugin.noteService.current;
		const result = [];
		for (const [file, { info, service }] of this.periods) {
			if (service === active && info.type === "daily") result.push({ file, date: info });
		}
		return result;
	}
	periodicNotes(): { file: TFile; info: TPeriodicNoteInfo }[] {
		this.ensureIndex();
		const active = this.plugin.noteService.current;
		const result: { file: TFile; info: TPeriodicNoteInfo }[] = [];
		for (const [file, { info, service }] of this.periods) {
			if (service !== active || !service.isKindEnabled(info.type)) continue;
			if (
				info.type === "weekly" &&
				service.getWeeklyNoteFile(info.weekYear, info.weekNumber) !== file
			) {
				continue;
			}
			result.push({ file, info });
		}
		return result;
	}
	private childrenByFirstDay(): Map<number, TFile[]> {
		if (this.byFirstDay) return this.byFirstDay;
		const days = new Map<number, TFile[]>();
		for (const [note, period] of this.periods) {
			if (!period || period.info.type === "yearly") continue;
			if (period.info.type === "weekly") {
				const { weekYear, weekNumber } = period.info;
				if (period.service.getWeeklyNoteFile(weekYear, weekNumber) !== note) continue;
			}
			const bucket = days.get(period.firstDay);
			if (bucket) bucket.push(note);
			else days.set(period.firstDay, [note]);
		}
		for (const notes of days.values()) notes.sort((a, b) => a.path.localeCompare(b.path));
		this.byFirstDay = days;
		return days;
	}

	private linksFor(file: TFile, selection: unknown, previous: unknown): string[] | undefined {
		if (!Array.isArray(selection)) return;
		const parent = this.periods.get(file);
		if (!parent || parent.info.type === "daily") return;
		const types = children[parent.info.type].filter(
			(type) => selection.includes(type) && parent.service.isKindEnabled(type),
		);
		const links: string[] = [];
		const days = this.childrenByFirstDay();
		// Only a weekly child can start before its parent and still overlap it.
		if (types.length) {
			for (let day = parent.firstDay - 6; day < parent.firstDay + parent.length; day++) {
				for (const note of days.get(day) ?? []) {
					const child = this.periods.get(note);
					if (!child || child.service !== parent.service || day + child.length <= parent.firstDay)
						continue;
					if (!types.some((type) => type === child.info.type)) continue;
					const cache = this.plugin.app.metadataCache;
					let path = cache.fileToLinktext(note, file.path, true);
					if (
						this.plugin.setting.profiles &&
						cache.getFirstLinkpathDest &&
						cache.getFirstLinkpathDest(path, file.path) !== note
					)
						path = note.path.slice(0, -3);
					links.push(`[[${path}]]`);
				}
			}
		}
		// Keep existing references to detached files or disabled periodic notes while their parent remains managed.
		const disabledChildKinds = children[parent.info.type].filter(
			(type) => !parent.service.isKindEnabled(type),
		);
		if (Array.isArray(previous) && (this.plugin.setting.profiles || disabledChildKinds.length)) {
			const cache = this.plugin.app.metadataCache;
			const existing = new Set(links);
			const allEnabledSetting = disabledChildKinds.length
				? {
						...parent.service.setting,
						weeklyNotesEnabled: DEFAULT_SETTING.weeklyNotesEnabled,
						monthlyNotesEnabled: DEFAULT_SETTING.monthlyNotesEnabled,
						seasonalNotesEnabled: DEFAULT_SETTING.seasonalNotesEnabled,
						yearlyNotesEnabled: DEFAULT_SETTING.yearlyNotesEnabled,
					}
				: undefined;
			for (const link of previous) {
				if (
					typeof link !== "string" ||
					!link.startsWith("[[") ||
					!link.endsWith("]]") ||
					existing.has(link)
				)
					continue;
				const path = link.slice(2, -2);
				const target =
					this.plugin.app.vault.getFileByPath(path + ".md") ??
					cache.getFirstLinkpathDest?.(path, file.path);
				if (!target || this.periods.has(target)) continue;
				if (this.plugin.setting.profiles) {
					links.push(link);
					existing.add(link);
				} else if (allEnabledSetting) {
					const detected = detectPeriodicNoteInfo(
						parent.service.pathBuilder,
						allEnabledSetting,
						target,
					);
					if (detected && disabledChildKinds.some((type) => type === detected.type)) {
						links.push(link);
						existing.add(link);
					}
				}
			}
		}
		return links;
	}
	private matchesDisabledKind(file: TFile): boolean {
		const service = this.plugin.noteService;
		const allEnabledSetting = {
			...service.setting,
			weeklyNotesEnabled: DEFAULT_SETTING.weeklyNotesEnabled,
			monthlyNotesEnabled: DEFAULT_SETTING.monthlyNotesEnabled,
			seasonalNotesEnabled: DEFAULT_SETTING.seasonalNotesEnabled,
			yearlyNotesEnabled: DEFAULT_SETTING.yearlyNotesEnabled,
		};
		const detected = detectPeriodicNoteInfo(service.pathBuilder, allEnabledSetting, file);
		return !!detected && !service.isKindEnabled(detected.type);
	}

	private async sync(file: TFile, fm: FrontMatterCache) {
		const revision = this.revision;
		const parent = this.periods.get(file);
		if (this.conflicts.size || !this.indexed) return;
		if (parent && parent.info.type !== "daily" && !parent.service.isKindEnabled(parent.info.type))
			return;
		if (this.plugin.setting.profiles) {
			if (!parent || parent.info.type === "daily" || !parent.service.valid) return;
			if (typeof this.plugin.noteService.owner(file) === "string") return;
		} else if (!parent && this.matchesDisabledKind(file)) {
			return;
		}
		const desired = this.linksFor(file, fm[AUTO], fm[LINKS]);
		if (sameLinks(fm[LINKS], desired)) return;
		const path = file.path;
		await this.plugin.app.fileManager.processFrontMatter(file, (live: Record<string, unknown>) => {
			if (
				this.stopped ||
				(this.plugin.setting.profiles &&
					(!parent?.service.valid || !parent.service.getPeriodicNoteInfo(file))) ||
				revision !== this.revision ||
				file.path !== path ||
				this.plugin.app.vault.getFileByPath(path) !== file
			) {
				throw skipWrite;
			}
			// A user may have changed the selection while the atomic write was waiting.
			const links = this.linksFor(file, live[AUTO], live[LINKS]);
			if (sameLinks(live[LINKS], links)) throw skipWrite;
			if (links === undefined) delete live[LINKS];
			else live[LINKS] = links;
		});
	}
}
