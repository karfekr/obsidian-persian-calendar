import type { App, PluginManifest, WorkspaceLeaf } from "obsidian";
import Notice from "./components/Notice";
import { Plugin, setTooltip } from "obsidian";
import { setAdapter } from "persian-holidays";
import {
	NoteNavigation,
	PlaceholderDeprecationModal,
	PlaceholderMigrationModal,
} from "src/components";
import { registerDatePickerPropertyInjector } from "src/components/DatePicker/propertyInjector";

import { DEFAULT_SETTING } from "./constants";
import { onLocalChange, setLocal, t } from "./languages";
import {
	ApiService,
	applySettingsMigrations,
	CommandRegistry,
	EventManager,
	LiveExpression,
	NoteService,
	PeriodicNoteLinker,
	Placeholder,
	SmartDateLinker,
	Suggestion,
	VaultEventService,
	VersionChecker,
} from "./services";
import type { RawStoredSettings } from "./services/SettingsMigration";
import {
	noteEnablement,
	noteStorage,
	profilePatch,
	profiles,
	selectionKey,
	validateProfiles,
} from "./services/profiles";
import type { Profile } from "./types";
import CalendarView from "./templates/CalendarView";
import EmbeddedCalendar from "./templates/EmbeddedCalendar";
import DailyNotesTimeline, { DAILY_NOTES_TIMELINE_VIEW } from "./templates/DailyNotesTimeline";
import type { TimelinePreferences } from "./templates/DailyNotesTimeline/state";
import CalendarSettingTab from "./templates/Setting";
import type { TCustomEvent, TSetting } from "./types";
import { dateToJalali, todayTehran } from "./utils/dateUtils";
import { setDefaultEventAdapter } from "./utils/eventUtils/eventAdapter";

export default class PersianCalendarPlugin extends Plugin {
	// Core properties
	setting: TSetting = DEFAULT_SETTING;
	noteService!: NoteService;
	periodicLinks!: PeriodicNoteLinker;
	noteNavigation!: NoteNavigation;
	placeholder!: Placeholder;
	liveExpression!: LiveExpression;
	dateSuggester?: SmartDateLinker;
	api!: ReturnType<ApiService["build"]>;

	// Managers
	commandRegistry!: CommandRegistry;
	eventManager!: EventManager;
	vaultEventService!: VaultEventService;
	versionChecker!: VersionChecker;

	private readonly lifetime = new AbortController();
	get unloadSignal() {
		return this.lifetime.signal;
	}
	private readonly embeddedCalendars = new Set<EmbeddedCalendar>();
	private apiService!: ApiService;
	private cleanupDatePickerInjector?: () => void;
	private hasShownPlaceholderDeprecationModalThisSession = false;
	private activePlaceholderDeprecationModal: PlaceholderDeprecationModal | null = null;
	private activePlaceholderMigrationModal: PlaceholderMigrationModal | null = null;

	constructor(app: App, manifest: PluginManifest) {
		super(app, manifest);
	}

	async onload() {
		await this.loadSetting();
		if (this.unloadSignal.aborted) return;
		this.initializeServices();
		setAdapter(setDefaultEventAdapter());

		// Initialize api service
		this.apiService = new ApiService(
			() => this.setting,
			() => this.getAllCustomEvents(),
			() => this.activeProfileId,
		);

		// Initialize note service
		this.noteService = new NoteService(this.app, this);
		this.periodicLinks = new PeriodicNoteLinker(this);
		this.noteNavigation = new NoteNavigation(this);

		// Register calendar view
		this.registerView("persian-calendar", (leaf) => new CalendarView(leaf, this.app, this));
		this.registerView(
			DAILY_NOTES_TIMELINE_VIEW,
			(leaf) => new DailyNotesTimeline(leaf, this.noteService, this.setting),
		);
		const timelineRibbonIcon = this.addRibbonIcon("list-tree", t("timeline.title"), () => {
			void this.openDailyNotesTimeline();
		});
		this.register(onLocalChange(() => setTooltip(timelineRibbonIcon, t("timeline.title"))));

		// Activate view if not already active
		this.app.workspace.onLayoutReady(() => {
			if (this.unloadSignal.aborted) return;
			this.periodicLinks.filesChanged();
			void this.openDailyNoteOnStartup();
			void this.vaultEventService.refresh().then(() => {
				if (!this.unloadSignal.aborted) this.refreshCalendarViews();
			});
			this.noteNavigation.refreshAll();

			if (
				!this.setting.dismissPlaceholderDeprecationNotice &&
				!this.hasShownPlaceholderDeprecationModalThisSession
			) {
				this.showPlaceholderDeprecationModal();
			}

			if (this.app.workspace.getLeavesOfType("persian-calendar").length === 0) {
				void this.activateView();
			}
		});

		this.registerEvent(
			this.app.workspace.on("file-open", () => {
				this.noteNavigation.refreshAll();
			}),
		);
		this.registerEvent(
			this.app.workspace.on("active-leaf-change", () => {
				this.noteNavigation.refreshAll();
			}),
		);
		this.registerEvent(
			this.app.workspace.on("layout-change", () => {
				this.noteNavigation.refreshAll();
			}),
		);

		// inject DatePicker button for Jalali properties
		this.cleanupDatePickerInjector = registerDatePickerPropertyInjector(this);

		// Call parent onload
		void super.onload();

		// Register editor suggester
		this.dateSuggester = new SmartDateLinker(this);
		this.registerEditorSuggest(
			new Suggestion(this.app, [
				this.dateSuggester.toProvider(),
				this.placeholder.toProvider(),
				this.liveExpression.toProvider(),
			]),
		);

		this.registerMarkdownCodeBlockProcessor("persianCalendar", (source, el, ctx) => {
			ctx.addChild(new EmbeddedCalendar(el, this, source));
		});

		// Register live expressions (Reading View + Live Preview)
		this.registerMarkdownPostProcessor((element, context) => {
			this.liveExpression.handlePostProcess(element, context);
		});
		this.registerEditorExtension(this.liveExpression.createEditorExtension());

		// Register events
		this.eventManager.registerEvents();

		// Register setting tab
		this.addSettingTab(new CalendarSettingTab(this.app, this));

		// Register commands
		this.commandRegistry.init();

		// Check for version updates
		await this.versionChecker.checkForVersionUpdate();

		if (!this.unloadSignal.aborted) this.api = this.apiService.build();
	}

	private initializeServices() {
		this.placeholder = new Placeholder(this);
		this.liveExpression = new LiveExpression(this);
		this.commandRegistry = new CommandRegistry(this);
		this.eventManager = new EventManager(this);
		this.vaultEventService = new VaultEventService(this);
		this.versionChecker = new VersionChecker(this);
	}

	public getAllCustomEvents(): TCustomEvent[] {
		return this.vaultEventService.getEvents();
	}

	registerEmbeddedCalendar(calendar: EmbeddedCalendar): () => void {
		this.embeddedCalendars.add(calendar);
		return () => this.embeddedCalendars.delete(calendar);
	}

	public refreshCalendarViews(keepMonth = false): void {
		for (const calendar of this.embeddedCalendars) calendar.requestRefresh();
		const leaves = this.app.workspace.getLeavesOfType("persian-calendar");
		for (const leaf of leaves) {
			if (leaf.view instanceof CalendarView) {
				leaf.view.refreshCalendar(keepMonth);
			}
		}
	}

	private async openDailyNoteOnStartup() {
		if (this.setting.openDailyNoteOnStartup) {
			const now = todayTehran();
			const { jy, jm, jd } = dateToJalali(now);
			await this.noteService.current.openOrCreateDailyNote(jy, jm, jd);
		}
	}

	public showPlaceholderDeprecationModal(): void {
		if (
			this.hasShownPlaceholderDeprecationModalThisSession ||
			this.activePlaceholderDeprecationModal
		) {
			return;
		}
		this.hasShownPlaceholderDeprecationModalThisSession = true;

		const modal = new PlaceholderDeprecationModal(
			this.app,
			this.setting.dateFormat,
			() => {
				this.openPlaceholderMigrationModal();
			},
			() => {
				this.setting.dismissPlaceholderDeprecationNotice = true;
				void this.saveSetting();
			},
			() => {
				this.activePlaceholderDeprecationModal = null;
			},
		);
		this.activePlaceholderDeprecationModal = modal;
		modal.open();
	}

	public openPlaceholderMigrationModal(): void {
		if (this.activePlaceholderMigrationModal) {
			return;
		}

		const modal = new PlaceholderMigrationModal(this, () => {
			this.activePlaceholderMigrationModal = null;
		});
		this.activePlaceholderMigrationModal = modal;
		modal.open();
	}

	async loadSetting() {
		const data = (await this.loadData()) as RawStoredSettings | null;
		if (this.lifetime?.signal.aborted) return;

		if (data?.language === "fa" || data?.language === "en") setLocal(data.language);
		try {
			this.setting = applySettingsMigrations(data);
		} catch (error) {
			Notice(
				error instanceof Error ? error.message : t("notice.error.invalidSettings"),
				undefined,
				10000,
			);
			throw error;
		}
		if (!data?.language) setLocal(this.setting.language);
		let stored: unknown;
		try {
			stored = this.app.loadLocalStorage?.(selectionKey);
		} catch {
			Notice(t("profiles.localFailed"));
		}
		this.activeProfileId =
			profiles(this.setting).find((p) => p.id === stored)?.id ?? profiles(this.setting)[0].id;

		const hasLegacyVisibility =
			data !== null &&
			("showWeeklyNotes" in data ||
				"showSeasonalNotes" in data ||
				(data.profiles?.additional?.some(
					(p) => p && ("showWeeklyNotes" in p || "showSeasonalNotes" in p),
				) ??
					false));

		if (
			data === null ||
			data.legacyPathPatternsMigrated !== true ||
			data.bracketedPathPatternsMigrated !== true ||
			hasLegacyVisibility ||
			(data.timeline !== undefined &&
				JSON.stringify(data.timeline) !== JSON.stringify(this.setting.timeline))
		) {
			await this.saveSetting();
		}
	}

	activeProfileId = "default";
	private saving?: Promise<void>;
	private enqueueSave(write: () => Promise<void>) {
		const pending = this.saving ? this.saving.then(write) : write();
		const complete = () => {
			if (this.saving === queued) this.saving = undefined;
		};
		const queued = pending.then(complete, complete);
		this.saving = queued;
		return pending;
	}
	saveSetting() {
		return this.enqueueSave(() => this.saveData(this.setting));
	}
	private async updateTimelinePreferences(resolveNext: () => TimelinePreferences) {
		await this.enqueueSave(async () => {
			const next = resolveNext();
			await this.saveData({ ...this.setting, timeline: next });
			this.setting.timeline = next;
		});
		for (const { view } of this.app.workspace.getLeavesOfType(DAILY_NOTES_TIMELINE_VIEW)) {
			if (view instanceof DailyNotesTimeline) view.refreshPreferences();
		}
	}
	async saveTimelinePreferences(next: TimelinePreferences, expected: TSetting["timeline"]) {
		await this.updateTimelinePreferences(() => {
			if (this.setting.timeline !== expected) throw Error(t("timeline.saveError"));
			return next;
		});
	}
	async toggleTimelineSortOrder() {
		await this.updateTimelinePreferences(() => ({
			...this.setting.timeline,
			oldestFirst: !this.setting.timeline.oldestFirst,
		}));
	}
	async saveProfiles(list: Profile[], expected: TSetting["profiles"]) {
		await this.enqueueSave(async () => {
			if (this.setting.profiles !== expected) throw Error(t("profiles.stale"));
			const patch = profilePatch(list);
			const next = { ...this.setting, ...patch };
			validateProfiles(next);
			const before = profiles(this.setting);
			const unchanged =
				expected &&
				before.length === list.length &&
				before.every((old) =>
					list.some(
						(p) =>
							p.id === old.id &&
							JSON.stringify(noteStorage(p.notes)) === JSON.stringify(noteStorage(old.notes)) &&
							JSON.stringify(noteEnablement(p)) === JSON.stringify(noteEnablement(old)),
					),
				);
			await this.saveData(next);
			Object.assign(this.setting, patch);
			if (unchanged) this.periodicLinks.rebindProfiles();
			else this.periodicLinks.filesChanged();
		});
		if (!list.some((p) => p.id === this.activeProfileId)) this.activeProfileId = list[0].id;
		this.storeSelection(this.activeProfileId);
		this.refreshCalendarViews();
		this.refreshTimeline();
		this.noteNavigation.refreshAll();
	}
	private storeSelection(id: string) {
		try {
			this.app.saveLocalStorage?.(selectionKey, id);
		} catch {
			Notice(t("profiles.localFailed"));
		}
	}
	selectProfile(id: string) {
		if (!profiles(this.setting).some((p) => p.id === id) || id === this.activeProfileId) return;
		this.storeSelection(id);
		this.activeProfileId = id;
		this.refreshCalendarViews(true);
		this.refreshTimeline();
	}

	async activateView(): Promise<WorkspaceLeaf | null> {
		const existingLeaves = this.app.workspace.getLeavesOfType("persian-calendar");

		if (existingLeaves.length > 0) {
			void this.app.workspace.revealLeaf(existingLeaves[0]);
			return existingLeaves[0];
		}

		const rightLeaf = this.app.workspace.getRightLeaf(false);
		if (rightLeaf) {
			await rightLeaf.setViewState({
				type: "persian-calendar",
				active: true,
			});
			return rightLeaf;
		}

		return null;
	}

	async openDailyNotesTimeline(): Promise<void> {
		const { workspace } = this.app;
		const [existing] = workspace.getLeavesOfType(DAILY_NOTES_TIMELINE_VIEW);
		if (existing) {
			await workspace.revealLeaf(existing);
			workspace.setActiveLeaf(existing, { focus: true });
			return;
		}

		await workspace.getLeaf("tab").setViewState({
			type: DAILY_NOTES_TIMELINE_VIEW,
			active: true,
		});
	}

	refreshViews(syncSelection = false) {
		for (const calendar of this.embeddedCalendars) calendar.requestRefresh();
		const leaves = this.app.workspace.getLeavesOfType("persian-calendar");
		leaves.forEach((leaf) => {
			if (leaf.view instanceof CalendarView) {
				if (syncSelection) leaf.view.refreshCalendar(true);
				else leaf.view.render();
			}
		});
		this.refreshTimeline();
		this.noteNavigation?.refreshAll();
	}
	refreshTimeline() {
		for (const { view } of this.app.workspace.getLeavesOfType(DAILY_NOTES_TIMELINE_VIEW)) {
			if (view instanceof DailyNotesTimeline) view.refresh();
		}
	}

	refreshPendingTimelines() {
		for (const { view } of this.app.workspace.getLeavesOfType(DAILY_NOTES_TIMELINE_VIEW)) {
			if (view instanceof DailyNotesTimeline && view.hasPendingResults()) view.refresh();
		}
	}

	onunload() {
		this.lifetime.abort();
		this.cleanupDatePickerInjector?.();
		this.cleanupDatePickerInjector = undefined;
		this.activePlaceholderDeprecationModal?.close();
		this.activePlaceholderMigrationModal?.close();
		this.commandRegistry?.destroy();
		this.eventManager?.destroy();
		this.periodicLinks?.stop();
		this.noteService?.stop();
		for (const calendar of this.embeddedCalendars) calendar.unload();
		this.embeddedCalendars.clear();
		this.liveExpression?.destroy();
		this.noteNavigation?.destroy();
		for (const type of ["persian-calendar", DAILY_NOTES_TIMELINE_VIEW]) {
			for (const leaf of this.app.workspace.getLeavesOfType(type)) leaf.detach();
		}
	}
}
