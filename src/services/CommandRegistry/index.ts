import type { CalendarDate } from "@internationalized/date";
import { DatePicker, Notice } from "src/components";
import { dailyInTextRegex } from "src/constants";
import { getDirection, onLocalChange, t } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import type NoteService from "src/services/NoteService";
import type { OptionalNoteKind } from "src/types";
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
						Notice(t("notice.error.placeholder"), getDirection());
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
		const registerPeriodic = (
			id: string,
			name: string,
			kind: OptionalNoteKind,
			open: (service: NoteService) => Promise<void>,
		) => {
			this.register({
				id,
				name,
				checkCallback: (checking) => {
					const service = this.plugin.noteService.current;
					if (!service.isKindEnabled(kind)) return false;
					if (!checking) void open(service);
					return true;
				},
			});
		};

		registerPeriodic("open-this-weeks-note", t("command.weekly"), "weekly", async (service) => {
			const now = todayTehran();
			const calculator = getWeekStartCalculator(this.plugin.setting.weekCalculation);
			const { jy, weekNumber } = calculator.getWeekNumber(now);
			await service.openOrCreateWeeklyNote(jy, weekNumber);
		});

		registerPeriodic(
			"open-current-seasonal-note",
			t("command.seasonal"),
			"seasonal",
			async (service) => {
				const now = todayTehran();
				const { jy, jm } = dateToJalali(now);
				const season = jalaliToSeason(jm);
				await service.openOrCreateSeasonalNote(jy, season);
			},
		);

		registerPeriodic(
			"open-current-months-note",
			t("command.monthly"),
			"monthly",
			async (service) => {
				const { jy, jm } = dateToJalali(todayTehran());
				await service.openOrCreateMonthlyNote(jy, jm);
			},
		);

		registerPeriodic("open-current-years-note", t("command.yearly"), "yearly", async (service) => {
			const { jy } = dateToJalali(todayTehran());
			await service.openOrCreateYearlyNote(jy);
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
