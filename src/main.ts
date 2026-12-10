import type { App, PluginManifest, WorkspaceLeaf } from "obsidian";
import { Plugin, setIcon } from "obsidian";
import { setAdapter } from "persian-holidays";
import { DatePicker, NoteNavigation } from "src/components";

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
import { migrateVaultLegacyPlaceholders } from "./services/Placeholder/migration";
import CalendarView from "./templates/CalendarView";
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
	placeholder: Placeholder;
	liveExpression: LiveExpression;
	dateSuggester?: SmartDateLinker;
	datePicker!: DatePicker;
	api!: ReturnType<ApiService["build"]>;

	// Managers
	commandRegistry!: CommandRegistry;
	eventManager!: EventManager;
	vaultEventService!: VaultEventService;
	versionChecker!: VersionChecker;

	private apiService!: ApiService;
	private shouldRunLegacyPlaceholderMigration = false;

	constructor(app: App, manifest: PluginManifest) {
		super(app, manifest);
		this.placeholder = new Placeholder(this);
		this.liveExpression = new LiveExpression(this);
	}

	async onload() {
		// Initialize services
		this.initializeServices();

		// Load setting
		await this.loadSetting();

		setAdapter(setDefaultEventAdapter());

		// Initialize api service
		this.apiService = new ApiService(
			() => this.setting,
			() => this.getAllCustomEvents(),
		);

		// Initialize note service
		this.noteService = new NoteService(this.app, this);
		this.periodicLinks = new PeriodicNoteLinker(this);
		this.noteNavigation = new NoteNavigation(this);

		// Register calendar view
		this.registerView("persian-calendar", (leaf) => new CalendarView(leaf, this.app, this));

		// Activate view if not already active
		this.app.workspace.onLayoutReady(() => {
			this.periodicLinks.filesChanged();
			void this.openDailyNoteOnStartup();
			void this.vaultEventService.refresh().then(() => {
				this.refreshCalendarViews();
			});
			this.noteNavigation.refreshAll();

			if (this.shouldRunLegacyPlaceholderMigration) {
				this.shouldRunLegacyPlaceholderMigration = false;
				void this.runLegacyPlaceholderMigration();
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

		// inject DatePicker button for Jalali
		const observer = new MutationObserver(() => {
			this.injectDatePickerButton(activeDocument.body);
		});

		observer.observe(activeDocument.body, {
			childList: true,
			subtree: true,
		});

		this.register(() => {
			observer.disconnect();
		});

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

		this.api = this.apiService.build();
	}

	private initializeServices() {
		this.commandRegistry = new CommandRegistry(this);
		this.eventManager = new EventManager(this);
		this.vaultEventService = new VaultEventService(this);
		this.versionChecker = new VersionChecker(this);
	}

	public getAllCustomEvents(): TCustomEvent[] {
		return this.vaultEventService.getEvents();
	}

	public refreshCalendarViews(): void {
		const leaves = this.app.workspace.getLeavesOfType("persian-calendar");
		for (const leaf of leaves) {
			if (leaf.view instanceof CalendarView) {
				leaf.view.refreshCalendar();
			}
		}
	}

	private async openDailyNoteOnStartup() {
		if (this.setting.openDailyNoteOnStartup) {
			const now = todayTehran();
			const { jy, jm, jd } = dateToJalali(now);
			await this.noteService.openOrCreateDailyNote(jy, jm, jd);
		}
	}

	private injectDatePickerButton(root: HTMLElement) {
		const fields = root.querySelectorAll<HTMLDivElement>(
			'.metadata-property-value[data-property-type="date"]',
		);

		fields.forEach((field) => {
			const existingButton = field.querySelector(".persian-calendar__datepicker-button");
			if (existingButton) return;

			field.dataset.jalaliInjected = "1";

			const input = field.querySelector<HTMLInputElement>('input[type="date"]');
			if (!input) return;

			field.addClass("persian-calendar__metadata-date");

			const btn = field.createEl("button", {
				cls: "persian-calendar__datepicker-button persian-calendar",
				type: "button",
			});

			setIcon(btn, "calendar-heart");

			const refresh = () => {
				btn.title = t("modal.datePicker.tooltip");
			};

			refresh();
			void onLocalChange(refresh);

			btn.onclick = () => {
				const val = input.value || null;

				new DatePicker(this.app, this.setting, val, (out) => {
					input.focus();
					input.value = out;
					input.dispatchEvent(new InputEvent("input", { bubbles: true }));
					input.dispatchEvent(new Event("change", { bubbles: true }));
				}).open();
			};
		});
	}

	private async runLegacyPlaceholderMigration() {
		await migrateVaultLegacyPlaceholders(this.app, this.setting.dateFormat);
		this.setting.legacyPlaceholdersMigrated = true;
		await this.saveSetting();
	}

	async loadSetting() {
		const data = (await this.loadData()) as RawStoredSettings | null;

		this.shouldRunLegacyPlaceholderMigration =
			data?.legacyPlaceholdersMigrationSeen === true && data?.legacyPlaceholdersMigrated !== true;

		this.setting = applySettingsMigrations(data);
		setLocal(this.setting.language);

		if (
			data?.legacyPathPatternsMigrated !== true ||
			data?.bracketedPathPatternsMigrated !== true ||
			data?.legacyPlaceholdersMigrationSeen !== true
		) {
			await this.saveSetting();
		}
	}

	async saveSetting() {
		await this.saveData(this.setting);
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

	refreshViews() {
		const leaves = this.app.workspace.getLeavesOfType("persian-calendar");
		leaves.forEach((leaf) => {
			if (leaf.view instanceof CalendarView) {
				leaf.view.render();
			}
		});
		this.noteNavigation?.refreshAll();
	}

	onunload() {
		this.periodicLinks?.stop();
		this.liveExpression.destroy();
		this.noteNavigation?.destroy();
		this.app.workspace.getLeavesOfType("persian-calendar").forEach((leaf) => {
			leaf.detach();
		});
	}
}
