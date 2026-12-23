import type { App, Menu, TFile, WorkspaceLeaf } from "obsidian";
import { MarkdownView, View } from "obsidian";
import { t } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import { NoteService } from "src/services";
import type { TJalali, TSetting } from "src/types";
import { dateToJalali, getWeekStartCalculator, todayTehran } from "src/utils/dateUtils";

import CalendarRenderer from "./CalendarRenderer";
import DayTasksPanel from "../TasksDashboard/dayPanel";
import type { TActiveSeason, TActiveWeek } from "./CalendarState";
import CalendarState from "./CalendarState";

export default class CalendarView extends View {
	dailyCheckInterval: number | undefined;
	lastCheckedDate: TJalali = dateToJalali(todayTehran());
	plugin: PersianCalendarPlugin;
	setting: TSetting;
	private calendarState: CalendarState;
	private notesService: NoteService;
	private calendarRenderer: CalendarRenderer;
	private calendarHost: HTMLElement;
	private tasksHost?: HTMLElement;
	private tasksPanel?: DayTasksPanel;
	private selectedTaskDay?: TJalali;

	constructor(leaf: WorkspaceLeaf, app: App, plugin: PersianCalendarPlugin) {
		super(leaf);
		this.app = app;
		this.setting = plugin.setting;
		this.plugin = plugin;
		this.calendarState = new CalendarState();
		this.notesService = plugin.noteService ?? new NoteService(this.app, this.plugin);
		this.calendarHost = this.containerEl.createDiv({ cls: "persian-calendar-main-host" });
		this.calendarRenderer = new CalendarRenderer(
			this.calendarHost,
			this.calendarState,
			() => this.notesService.current,
			this.setting,
			() => this.plugin.getAllCustomEvents(),
			() => this.plugin.openDailyNotesTimeline(),
			{
				selectedTaskDay: () =>
					this.setting.enableTasks
						? (this.selectedTaskDay ?? dateToJalali(todayTehran()))
						: undefined,
				onSelectDay: (date) => {
					if (!this.setting.enableTasks) return;
					this.selectTaskDay(date);
				},
			},
		);
	}

	getViewType() {
		return "persian-calendar";
	}

	getDisplayText() {
		return "Persian Calendar";
	}

	getIcon() {
		return "calendar-heart";
	}

	onPaneMenu(menu: Menu, source: string) {
		super.onPaneMenu(menu, source);
		menu.addItem((item) => {
			item
				.setTitle(t("command.openDailyNotesTimeline"))
				.setIcon("list-tree")
				.onClick(() => this.plugin.openDailyNotesTimeline());
		});
	}

	async onOpen() {
		this.startDailyCheckInterval();

		this.registerEvent(
			this.app.workspace.on("active-leaf-change", () => {
				this.handleWorkspaceActivityChange();
			}),
		);

		this.registerEvent(
			this.app.workspace.on("file-open", () => {
				this.handleWorkspaceActivityChange();
			}),
		);

		this.syncActivePeriodicNote(false);

		this.render();
	}

	private handleWorkspaceActivityChange() {
		this.calendarRenderer.hideTooltip();
		if (this.app.workspace.getActiveViewOfType(CalendarView) === this) {
			return;
		}

		this.syncActivePeriodicNote();
	}

	async onClose() {
		this.stopDailyCheckInterval();
		this.calendarRenderer.hideTooltip();
		this.calendarRenderer.destroy();
		this.removeTasksPanel();
	}

	public render() {
		this.calendarRenderer.render();
		this.syncTasksPanel();
	}
	private selectTaskDay(date?: TJalali) {
		this.selectedTaskDay = date;
		this.tasksPanel?.selectDay(date);
		this.calendarRenderer.render();
	}
	private removeTasksPanel() {
		if (!this.tasksHost) return;
		this.tasksPanel?.destroy();
		this.tasksHost.remove();
		this.tasksHost = undefined;
		this.tasksPanel = undefined;
		this.selectedTaskDay = undefined;
		this.calendarHost.removeClass("with-tasks");
	}
	private syncTasksPanel() {
		if (!this.setting.enableTasks) {
			this.removeTasksPanel();
			return;
		}
		if (!this.tasksPanel) {
			this.calendarHost.addClass("with-tasks");
			this.tasksHost = this.containerEl.createDiv({ cls: "persian-calendar-tasks-sidebar" });
			this.tasksPanel = new DayTasksPanel(this.tasksHost, this.app, this.notesService, () =>
				this.selectTaskDay(),
			);
			if (this.selectedTaskDay) this.tasksPanel.selectDay(this.selectedTaskDay);
		} else this.tasksPanel.render();
	}
	public refreshTasksPanel() {
		this.syncTasksPanel();
		this.tasksPanel?.requestRefresh();
	}

	public async goToToday() {
		this.selectedTaskDay = undefined;
		this.tasksPanel?.selectDay(undefined);
		await this.calendarRenderer.goToToday();
	}

	public refreshCalendar(keepMonth = false) {
		this.syncActivePeriodicNote(false, keepMonth);
		this.render();
	}

	private getActiveWorkspaceFile(): TFile | null {
		const activeMarkdownFile = this.app.workspace.getActiveViewOfType(MarkdownView)?.file ?? null;
		if (activeMarkdownFile) {
			return activeMarkdownFile;
		}

		// Preserve active daily-note highlight when focus moves to another sidebar pane
		if (typeof this.app.workspace.getActiveFile === "function") {
			return this.app.workspace.getActiveFile();
		}

		return null;
	}

	private syncActivePeriodicNote(shouldRender = true, keepMonth = false) {
		const activeFile = this.getActiveWorkspaceFile();
		const info = activeFile ? this.notesService.getPeriodicNoteInfo(activeFile) : null;

		const nextDate: TJalali | null =
			info?.type === "daily" ? { jy: info.jy, jm: info.jm, jd: info.jd } : null;
		const nextWeek: TActiveWeek | null =
			info?.type === "weekly" ? { jy: info.weekYear, weekNumber: info.weekNumber } : null;
		const nextSeason: TActiveSeason | null =
			info?.type === "seasonal" ? { jy: info.jy, seasonNumber: info.seasonNumber } : null;

		const currentDate = this.calendarState.getActiveJDate();
		const currentWeek = this.calendarState.getActiveWeek();
		const currentSeason = this.calendarState.getActiveSeason();

		if (
			this.isSameJDate(currentDate, nextDate) &&
			this.isSameWeek(currentWeek, nextWeek) &&
			this.isSameSeason(currentSeason, nextSeason)
		) {
			return;
		}

		this.calendarState.setActiveJDate(nextDate);
		this.calendarState.setActiveWeek(nextWeek);
		this.calendarState.setActiveSeason(nextSeason);
		if (keepMonth) return;

		if (info?.type === "daily") {
			this.calendarState.setJState(info.jy, info.jm);
		} else if (info?.type === "weekly") {
			this.navigateToWeekIfNeeded(info.weekYear, info.weekNumber, info.anchor);
		} else if (info?.type === "seasonal") {
			const { jYearState } = this.calendarState.getJState();
			if (jYearState !== info.jy) {
				this.calendarState.setJState(info.jy, (info.seasonNumber - 1) * 3 + 1);
			}
		}

		if (shouldRender) {
			this.render();
		}
	}

	private monthDisplaysWeek(jy: number, jm: number, weekYear: number, weekNumber: number): boolean {
		return this.calendarState
			.getWeekNumbersForMonth(jy, jm, this.setting.weekCalculation)
			.some((week) => week.jy === weekYear && week.weekNumber === weekNumber);
	}

	private navigateToWeekIfNeeded(weekYear: number, weekNumber: number, anchor: TJalali) {
		const { jYearState, jMonthState } = this.calendarState.getJState();
		if (this.monthDisplaysWeek(jYearState, jMonthState, weekYear, weekNumber)) {
			return;
		}

		if (this.monthDisplaysWeek(anchor.jy, anchor.jm, weekYear, weekNumber)) {
			this.calendarState.setJState(anchor.jy, anchor.jm);
			return;
		}

		const end = getWeekStartCalculator(this.setting.weekCalculation).getEndOfWeek(
			weekYear,
			weekNumber,
		);
		if (this.monthDisplaysWeek(end.jy, end.jm, weekYear, weekNumber)) {
			this.calendarState.setJState(end.jy, end.jm);
			return;
		}

		this.calendarState.setJState(anchor.jy, anchor.jm);
	}

	private isSameJDate(a: TJalali | null, b: TJalali | null): boolean {
		if (!a || !b) {
			return a === b;
		}

		return a.jy === b.jy && a.jm === b.jm && a.jd === b.jd;
	}

	private isSameWeek(a: TActiveWeek | null, b: TActiveWeek | null): boolean {
		if (!a || !b) {
			return a === b;
		}

		return a.jy === b.jy && a.weekNumber === b.weekNumber;
	}

	private isSameSeason(a: TActiveSeason | null, b: TActiveSeason | null): boolean {
		if (!a || !b) {
			return a === b;
		}

		return a.jy === b.jy && a.seasonNumber === b.seasonNumber;
	}

	private startDailyCheckInterval() {
		this.stopDailyCheckInterval();
		this.dailyCheckInterval = window.setInterval(() => {
			const today = dateToJalali(todayTehran());
			if (
				today.jy !== this.lastCheckedDate.jy ||
				today.jm !== this.lastCheckedDate.jm ||
				today.jd !== this.lastCheckedDate.jd
			) {
				this.lastCheckedDate = today;
				this.render();
			}
		}, 60 * 1000);
	}

	private stopDailyCheckInterval() {
		if (this.dailyCheckInterval !== undefined) {
			window.clearInterval(this.dailyCheckInterval);
			this.dailyCheckInterval = undefined;
		}
	}
}
