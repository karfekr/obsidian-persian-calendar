import type { CalendarDate } from "@internationalized/date";
import { DatePicker, Notice } from "src/components";
import { dailyInTextRegex } from "src/constants";
import { getDirection, onLocalChange, t } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import {
	addCalendarDays,
	dateToJalali,
	getWeekStartCalculator,
	jalaliToSeason,
	todayTehran,
} from "src/utils/dateUtils";

export default class CommandRegistry {
	private unregisterCallbacks: (() => void)[] = [];
	private unsubscribeLocale?: () => void;

	constructor(private plugin: PersianCalendarPlugin) {}

	init() {
		this.registerAllCommands();

		// listen language change
		this.unsubscribeLocale = onLocalChange(() => {
			this.reloadCommands();
		});
	}

	destroy() {
		this.unregisterAll();
		this.unsubscribeLocale?.();
		this.unsubscribeLocale = undefined;
	}

	private register(cmd: Parameters<typeof this.plugin.addCommand>[0]) {
		this.plugin.addCommand(cmd);
		this.unregisterCallbacks.push(() => {
			this.plugin.removeCommand?.(cmd.id);
		});
	}

	private unregisterAll() {
		this.unregisterCallbacks.forEach((fn) => {
			fn();
		});
		this.unregisterCallbacks = [];
	}

	reloadCommands() {
		this.unregisterAll();
		this.registerAllCommands();
	}

	private registerAllCommands() {
		this.registerReplacePlaceholders();
		this.registerDailyNoteCommands();
		this.registerPeriodicNoteCommands();
		this.registerInsertDatePicker();
		this.registerOpenCalendarCommand();
		this.register({
			id: "open-daily-notes-timeline",
			name: t("command.openDailyNotesTimeline"),
			callback: () => this.plugin.openDailyNotesTimeline(),
		});
		this.register({
			id: "open-tasks-dashboard",
			name: t("command.openTasksDashboard"),
			checkCallback: (checking) => {
				if (!this.plugin.setting.enableTasks) return false;
				if (!checking) void this.plugin.openTasksDashboard();
				return true;
			},
		});
		this.registerToggleInNoteNavigationCommand();
	}

	private registerToggleInNoteNavigationCommand() {
		this.register({
			id: "toggle-in-note-navigation",
			name: t("command.toggleInNoteNavigation"),
			callback: async () => {
				this.plugin.setting.showInNoteNavigation = !this.plugin.setting.showInNoteNavigation;
				this.plugin.noteNavigation.refreshAll();
				await this.plugin.saveSetting();
			},
		});
	}

	private registerOpenCalendarCommand() {
		this.register({
			id: "open-persian-calendar",
			name: t("command.openCalendar"),
			callback: async () => {
				await this.plugin.activateView();
			},
		});
	}

	private registerReplacePlaceholders() {
		this.register({
			id: "replace-persian-placeholders",
			name: t("command.replace"),
			editorCallback: async (_, view) => {
				if (view.file) {
					if ((await this.plugin.placeholder.insertPersianDate(view.file)) === false) {
						Notice(t("profiles.conflict"), getDirection());
						return;
					}
					Notice(t("notice.success.placeholder"), getDirection());
				}
			},
		});
	}

	private registerDailyNoteCommands() {
		this.register({
			id: "open-todays-daily-note",
			name: t("command.today"),
			callback: async () => {
				await this.openNoteForDate(todayTehran());
			},
		});

		this.register({
			id: "open-tomorrow-daily-note",
			name: t("command.tomorrow"),
			callback: async () => {
				await this.openNoteForDate(addCalendarDays(todayTehran(), 1));
			},
		});

		this.register({
			id: "open-yesterday-daily-note",
			name: t("command.yesterday"),
			callback: async () => {
				await this.openNoteForDate(addCalendarDays(todayTehran(), -1));
			},
		});
	}

	private registerPeriodicNoteCommands() {
		this.register({
			id: "open-this-weeks-note",
			name: t("command.weekly"),
			callback: async () => {
				const now = todayTehran();
				const calculator = getWeekStartCalculator(this.plugin.setting.weekCalculation);
				const { jy, weekNumber } = calculator.getWeekNumber(now);
				await this.plugin.noteService.current.openOrCreateWeeklyNote(jy, weekNumber);
			},
		});

		this.register({
			id: "open-current-seasonal-note",
			name: t("command.seasonal"),
			callback: async () => {
				const now = todayTehran();
				const { jy, jm } = dateToJalali(now);
				const season = jalaliToSeason(jm);
				await this.plugin.noteService.current.openOrCreateSeasonalNote(jy, season);
			},
		});

		this.register({
			id: "open-current-months-note",
			name: t("command.monthly"),
			callback: async () => {
				const { jy, jm } = dateToJalali(todayTehran());
				await this.plugin.noteService.current.openOrCreateMonthlyNote(jy, jm);
			},
		});

		this.register({
			id: "open-current-years-note",
			name: t("command.yearly"),
			callback: async () => {
				const { jy } = dateToJalali(todayTehran());
				await this.plugin.noteService.current.openOrCreateYearlyNote(jy);
			},
		});
	}

	private registerInsertDatePicker() {
		this.register({
			id: "insert-date-picker",
			name: t("command.insert"),
			editorCallback: (editor) => {
				const cursor = editor.getCursor();
				const line = editor.getLine(cursor.line);

				const match = line.match(dailyInTextRegex);
				const initial = match?.[0] ?? null;

				new DatePicker(this.plugin.app, this.plugin.setting, initial, (val) => {
					if (match) {
						const start = line.indexOf(match[0]);
						editor.replaceRange(
							val,
							{ line: cursor.line, ch: start },
							{ line: cursor.line, ch: start + match[0].length },
						);
					} else {
						editor.replaceSelection(val);
					}
				}).open();
			},
		});
	}

	private async openNoteForDate(date: CalendarDate) {
		const { jy, jm, jd } = dateToJalali(date);
		await this.plugin.noteService.current.openOrCreateDailyNote(jy, jm, jd);
	}
}
