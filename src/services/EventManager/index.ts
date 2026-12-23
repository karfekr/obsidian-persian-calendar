import type { TAbstractFile } from "obsidian";
import { debounce, TFile, TFolder } from "obsidian";
import type PersianCalendarPlugin from "src/main";

export default class EventManager {
	private hasLayoutReady = false;
	private isLayoutReady = false;
	private destroyed = false;
	private layoutReadyTimer: number | null = null;
	private readonly pendingCreateTimers = new Set<number>();
	private timeline = debounce(() => this.plugin.refreshTimeline?.(), 150, true);
	private debouncedRefresh = debounce(() => {
		this.plugin.refreshCalendarViews();
	}, 50);
	private debouncedNavigationRefresh = debounce(() => {
		this.plugin.noteNavigation?.refreshAll();
	}, 50);
	private debouncedVaultEventsRefresh = debounce(() => {
		void this.plugin.vaultEventService.refresh().then(() => {
			this.plugin.refreshCalendarViews();
		});
	}, 150);

	constructor(private plugin: PersianCalendarPlugin) {
		this.plugin.app.workspace.onLayoutReady(() => {
			if (this.destroyed) return;
			this.hasLayoutReady = true;
			this.layoutReadyTimer = window.setTimeout(() => {
				this.layoutReadyTimer = null;
				if (!this.destroyed) {
					this.isLayoutReady = true;
				}
			}, 3000);
		});
	}

	public destroy(): void {
		this.destroyed = true;
		this.timeline.cancel?.();
		if (this.layoutReadyTimer !== null) {
			window.clearTimeout(this.layoutReadyTimer);
			this.layoutReadyTimer = null;
		}
		for (const timer of this.pendingCreateTimers) {
			window.clearTimeout(timer);
		}
		this.pendingCreateTimers.clear();
		(this.debouncedRefresh as { cancel?: () => void }).cancel?.();
		(this.debouncedNavigationRefresh as { cancel?: () => void }).cancel?.();
		(this.debouncedVaultEventsRefresh as { cancel?: () => void }).cancel?.();
	}

	registerEvents() {
		this.registerFileCreateEvent();
		this.registerFileModifyEvent();
		this.registerFileDeleteEvent();
		this.registerFileRenameEvent();
		this.plugin.registerEvent(
			this.plugin.app.metadataCache.on("changed", (file, _data, cache) => {
				this.plugin.periodicLinks.metadataChanged(file, cache.frontmatter);
				if (this.plugin.noteService?.getPeriodicNoteInfo(file)) this.timeline();
			}),
		);
		this.plugin.registerEvent(
			this.plugin.app.metadataCache.on("resolved", () => {
				this.plugin.periodicLinks.cacheResolved();
				this.plugin.refreshTasksDashboard?.();
				this.plugin.refreshPendingTimelines?.();
			}),
		);
	}

	private registerFileCreateEvent() {
		this.plugin.registerEvent(
			this.plugin.app.vault.on("create", (file: TAbstractFile) => {
				if (file instanceof TFile && file.path.endsWith(".md")) {
					this.plugin.periodicLinks.filesChanged(file);
					if (this.plugin.vaultEventService.isRelevantFile(file.path)) {
						this.debouncedVaultEventsRefresh();
					}
					if (this.hasLayoutReady && !this.destroyed) {
						this.handleFileUpdate();
					} else {
						this.debouncedNavigationRefresh();
					}
					if (!this.isLayoutReady || this.destroyed || this.protected(file)) return;

					const path = file.path;
					const data = this.plugin.setting?.profiles;
					const service = data ? this.plugin.noteService.current : undefined;
					const timer = window.setTimeout(() => {
						this.pendingCreateTimers.delete(timer);
						if (
							!this.destroyed &&
							file.path === path &&
							data === this.plugin.setting?.profiles &&
							(!service || service.valid) &&
							!this.protected(file)
						) {
							void this.plugin.placeholder.insertPersianDate(file);
						}
					}, 300);
					this.pendingCreateTimers.add(timer);
				}
			}),
		);
	}

	private registerFileModifyEvent() {
		this.plugin.registerEvent(
			this.plugin.app.vault.on("modify", async (file: TAbstractFile) => {
				if (file instanceof TFile && file.path.endsWith(".md")) {
					const isNewFile = Date.now() - file.stat.ctime < 2000;

					if (isNewFile && !this.protected(file)) {
						await this.plugin.placeholder.insertPersianDate(file);
					}

					if (this.plugin.vaultEventService.isRelevantFile(file.path)) {
						this.debouncedVaultEventsRefresh();
					}
					this.debouncedRefresh();
				}
			}),
		);
	}

	private registerFileDeleteEvent() {
		this.plugin.registerEvent(
			this.plugin.app.vault.on("delete", (file) => {
				if ((file instanceof TFile && file.path.endsWith(".md")) || file instanceof TFolder) {
					this.plugin.periodicLinks.filesChanged(file);
					if (file instanceof TFolder || this.plugin.vaultEventService.isRelevantFile(file.path)) {
						this.debouncedVaultEventsRefresh();
					}
					this.handleFileUpdate();
				}
			}),
		);
	}

	private registerFileRenameEvent() {
		this.plugin.registerEvent(
			this.plugin.app.vault.on("rename", async (file, oldPath) => {
				const isFolder = file instanceof TFolder;
				const isMarkdown = file instanceof TFile && file.path.endsWith(".md");
				const service = this.plugin.vaultEventService;
				const wasRelevant = service.isRelevantFile(oldPath);
				const moved = (isFolder || isMarkdown) && service.moveSources(oldPath, file.path, isFolder);

				if (isFolder || wasRelevant || (isMarkdown && service.isRelevantFile(file.path))) {
					this.debouncedVaultEventsRefresh();
				}

				if (isFolder || isMarkdown || oldPath.endsWith(".md")) {
					this.plugin.periodicLinks.filesChanged(file);
					this.handleFileUpdate();
				}
				if (moved) await this.plugin.saveSetting();
			}),
		);
	}

	private protected(file: TFile) {
		const service = this.plugin.noteService;
		return (
			service?.writing.has(file.path) ||
			(this.plugin.setting?.profiles && service.isTemplate(file.path))
		);
	}
	private handleFileUpdate() {
		this.timeline();
		this.debouncedRefresh();
		this.debouncedNavigationRefresh();
	}
}
