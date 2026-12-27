import { bindCalendarButton } from "../keyboard";
import type { CalendarDate } from "@internationalized/date";
import { setIcon } from "obsidian";
import { Notice } from "src/components";
import { bindMiddleClick } from "src/components/middleClick";
import { SEASONS_NAME, WEEKDAYS_NAME } from "src/constants";
import { getDirection, t } from "src/languages";
import type { NoteService } from "src/services";
import type CalendarState from "src/templates/CalendarView/CalendarState";
import type { TCustomEvent, TLocale, TSetting } from "src/types";
import { jalaliToSeason } from "src/utils/dateUtils";
import {
	formatCellDay,
	getSecondaryCalendars,
	resolvePrimaryCalendar,
} from "src/utils/calendarLayout";
import { dateToEvents } from "src/utils/eventUtils";
import { toFaNumber } from "src/utils/formatters";

import type { CalendarDisplayOptions } from "..";
import type CalendarNavigation from "../CalendarNavigation";
import { openNoteContextMenu } from "../noteContextMenu";
import GridService from "./GridService";
import { RippleController } from "./ripple";
import Tooltip from "./Tooltip";

export default class CalendarBodyRender {
	private readonly tooltip: Tooltip;
	private readonly gridService: GridService;
	private readonly rippleController = new RippleController();
	private lastTouchTime = 0;

	constructor(
		private readonly calendarState: CalendarState,
		private readonly setting: TSetting,
		private readonly onRefresh: () => Promise<void> | void,
		private readonly navigation: CalendarNavigation,
		private readonly getCustomEvents?: () => TCustomEvent[],
		private readonly options: CalendarDisplayOptions = {},
	) {
		this.tooltip = new Tooltip();
		this.gridService = new GridService(calendarState, setting, getCustomEvents);
	}

	public hideTooltip(): void {
		this.tooltip.hideTooltip();
	}

	public destroy(): void {
		this.rippleController.destroy();
		this.tooltip.destroy();
	}

	public renderContent(
		contentEl: HTMLElement,
		notes: NoteService,
		showWeeklyNotes = this.options.showWeekNumbers !== false,
	) {
		contentEl.replaceChildren();
		const { jYearState, jMonthState } = this.calendarState.getJState();
		const jalaliDate = { jy: jYearState, jm: jMonthState };

		const gridHeader = contentEl.createDiv({
			cls: "persian-calendar__grid-header",
		});
		this.renderGridHeader(gridHeader, showWeeklyNotes);

		const gridBody = contentEl.createDiv({
			cls: "persian-calendar__grid-body",
		});
		const weeksCount = this.calendarState.getWeeksCountForMonth(jYearState, jMonthState);
		gridBody.setCssProps({ "--persian-calendar-weeks-count": String(weeksCount) });
		if (showWeeklyNotes) this.renderWeekNumbers(gridBody, jalaliDate, notes);
		this.renderDaysGrid(gridBody, jalaliDate, notes);
	}

	private renderGridHeader(
		headerEl: HTMLElement,
		showWeeklyNotes = this.options.showWeekNumbers !== false,
	) {
		if (showWeeklyNotes) {
			const refreshEl = headerEl.createDiv({
				cls: "persian-calendar__refresh",
			});

			setIcon(refreshEl, "refresh-ccw");

			refreshEl.addEventListener("click", (e) => {
				e.stopPropagation();
				void this.onRefresh();
				Notice(t("notice.success.refreshView"), getDirection());
			});
		}

		const weekdaysHeader = headerEl.createDiv({
			cls: "persian-calendar__weekday--container",
		});

		const weekdays_name = WEEKDAYS_NAME[this.setting.language];
		for (let i = 1; i <= 7; i++) {
			const fullName = weekdays_name[i];
			const shortName = fullName.charAt(0);

			weekdaysHeader.createDiv({
				cls: "persian-calendar__weekday--name",
				text: shortName,
			});
		}
	}

	public renderSeasonalNotesRow(
		containerEl: HTMLElement,
		notes: NoteService,
		local: TLocale = "fa",
	) {
		const seasonsRow = containerEl.createDiv({
			cls: "persian-calendar__seasons-row",
		});

		const { jYearState, jMonthState } = this.calendarState.getJState();

		const interactive = this.options.interactive !== false;
		const seasonState = jalaliToSeason(jMonthState);
		const activeSeason = interactive ? (this.calendarState.getActiveSeason?.() ?? null) : null;

		const seasonsWithNotes = interactive ? notes.getSeasonsWithNotes(jYearState) : [];
		const seasons = SEASONS_NAME[local];

		for (let seasonNumber = 1; seasonNumber <= 4; seasonNumber++) {
			const seasonEl = seasonsRow.createDiv({
				cls: [
					"persian-calendar__season",
					...(seasonNumber === seasonState ? ["persian-calendar__season--current"] : []),
				],
				text: seasons[seasonNumber],
			});

			if (!interactive) continue;

			if (!seasonsWithNotes.includes(seasonNumber)) {
				seasonEl.addClass("persian-calendar__season--no-note");
			}

			if (
				activeSeason &&
				activeSeason.jy === jYearState &&
				activeSeason.seasonNumber === seasonNumber
			) {
				seasonEl.addClass("persian-calendar__season--active");
			}

			this.rippleController.attach(seasonEl, `season:${jYearState}-${seasonNumber}`);

			bindCalendarButton(seasonEl, "season-" + seasonNumber);
			seasonEl.addEventListener("click", () => {
				void notes.openOrCreateSeasonalNote(jYearState, seasonNumber);
			});
			bindMiddleClick(seasonEl, () => {
				void notes.openOrCreateSeasonalNote(jYearState, seasonNumber, "tab");
			});

			seasonEl.addEventListener("contextmenu", (e) => {
				const file = notes.getSeasonalNoteFile(jYearState, seasonNumber);
				openNoteContextMenu(
					e,
					(openMode) => {
						void notes.openOrCreateSeasonalNote(jYearState, seasonNumber, openMode);
					},
					file
						? () => {
								void notes.deleteSeasonalNote(jYearState, seasonNumber);
							}
						: undefined,
					notes,
					{ mode: "seasonal", jy: jYearState, seasonNumber },
					file,
				);
			});
		}
	}

	private renderWeekNumbers(
		containerEl: HTMLElement,
		jalaliDate: { jy: number; jm: number },
		notes: NoteService,
	) {
		containerEl.querySelector(".persian-calendar__week-numbers")?.remove();

		const weekNumbersEl = containerEl.createDiv({
			cls: "persian-calendar__week-numbers",
		});

		const { jy, jm } = jalaliDate;

		const weekNumbers = this.calendarState.getWeekNumbersForMonth(
			jy,
			jm,
			this.setting.weekCalculation,
		);

		const interactive = this.options.interactive !== false;
		const isFa = this.setting.language === "fa";
		const activeWeek = interactive ? (this.calendarState.getActiveWeek?.() ?? null) : null;

		for (let i = 0; i < weekNumbers.length; i++) {
			const { jy: weekYear, weekNumber } = weekNumbers[i];

			const weekEl = weekNumbersEl.createDiv({
				cls: "persian-calendar__week-number",
				text: isFa ? toFaNumber(weekNumber) : String(weekNumber),
			});

			if (!interactive) continue;

			if (!notes.getWeeklyNoteFile(weekYear, weekNumber)) {
				weekEl.addClass("persian-calendar__no-note");
			}

			if (activeWeek && activeWeek.jy === weekYear && activeWeek.weekNumber === weekNumber) {
				weekEl.addClass("persian-calendar__week-number--active");
			}

			this.rippleController.attach(weekEl, `week:${weekYear}-${weekNumber}`);

			bindCalendarButton(weekEl, "week-" + i);
			weekEl.addEventListener("click", () => {
				void notes.openOrCreateWeeklyNote(weekYear, weekNumber);
			});
			bindMiddleClick(weekEl, () => {
				void notes.openOrCreateWeeklyNote(weekYear, weekNumber, "tab");
			});

			weekEl.addEventListener("contextmenu", (e) => {
				const file = notes.getWeeklyNoteFile(weekYear, weekNumber);
				openNoteContextMenu(
					e,
					(openMode) => {
						void notes.openOrCreateWeeklyNote(weekYear, weekNumber, openMode);
					},
					file
						? () => {
								void notes.deleteWeeklyNote(weekYear, weekNumber);
							}
						: undefined,
					notes,
					{ mode: "weekly", weekYear, weekNumber },
					file,
				);
			});
		}
	}

	private renderDaysGrid(
		containerEl: HTMLElement,
		jalaliDate: { jy: number; jm: number },
		notes: NoteService,
	) {
		this.tooltip.hideTooltip();
		const interactive = this.options.interactive !== false;
		const { jy, jm } = jalaliDate;

		const daysWithNotes = interactive ? new Set(notes.getDaysWithNotes(jy, jm)) : new Set<number>();

		const cells = this.gridService.buildMonthGrid(jy, jm);

		const attachTooltipListeners = (dayEl: HTMLElement, date: CalendarDate) => {
			const handler = (e: MouseEvent | TouchEvent) => {
				const events = dateToEvents(date, {
					showEvents: this.setting,
					hijriBase: this.setting.hijriBase,
					customEvents: this.getCustomEvents?.(),
				});
				if (events.length > 0) {
					this.tooltip.showTooltip(e, events, this.setting.language);
				}
			};

			dayEl.addEventListener("mouseenter", (e) => {
				// Ignore synthesized compatibility mouseenter events emitted after mobile touch taps
				const firesTouchEvents =
					(e as MouseEvent & { sourceCapabilities?: { firesTouchEvents?: boolean } })
						.sourceCapabilities?.firesTouchEvents === true;
				if (firesTouchEvents || Date.now() - this.lastTouchTime < 800) {
					return;
				}
				handler(e);
			});
			dayEl.addEventListener("mouseleave", () => {
				this.tooltip.hideTooltip();
			});

			dayEl.addEventListener(
				"touchstart",
				(e) => {
					this.lastTouchTime = Date.now();
					handler(e);
				},
				{ passive: true },
			);
			dayEl.addEventListener(
				"touchmove",
				() => {
					this.lastTouchTime = Date.now();
					this.tooltip.hideTooltip();
				},
				{ passive: true },
			);
			dayEl.addEventListener("touchend", () => {
				this.lastTouchTime = Date.now();
				this.tooltip.hideTooltip();
			});
			dayEl.addEventListener("touchcancel", () => {
				this.lastTouchTime = Date.now();
				this.tooltip.hideTooltip();
			});
			dayEl.addEventListener("focusout", () => {
				this.tooltip.hideTooltip();
			});
		};

		containerEl.querySelector(".persian-calendar__days")?.remove();

		const gridEl = containerEl.createDiv({
			cls: "persian-calendar__days",
		});

		const activeDate = this.calendarState.getActiveJDate();
		const primaryCalendar = resolvePrimaryCalendar(this.setting);
		const secondaryCalendars = getSecondaryCalendars(this.setting);

		for (const cell of cells) {
			const dayEl = gridEl.createDiv({
				cls: "persian-calendar__day",
			});
			if (interactive) {
				bindCalendarButton(dayEl, `day-${cell.jy}-${cell.jm}-${cell.jd}`);
			}

			dayEl.createDiv({
				cls: "persian-calendar__jalali-day",
				text: formatCellDay(cell, primaryCalendar),
			});

			if (!cell.isInCurrentMonth) {
				dayEl.addClass("persian-calendar__no-current-month");
			} else if (interactive) {
				if (daysWithNotes.has(cell.jd)) {
					dayEl.addClass("persian-calendar__day--has-note");
				} else {
					dayEl.addClass("persian-calendar__no-note");
				}
			}

			if (cell.isInCurrentMonth && secondaryCalendars.length > 0) {
				if (secondaryCalendars.length > 1) {
					dayEl.addClass("persian-calendar__day--with-corners");
				}
				// 1st secondary calendar uses the left slot, 2nd one uses the right slot
				secondaryCalendars.forEach((calendar, index) => {
					const slot = index === 0 ? "gregorian" : "hijri";
					const position = secondaryCalendars.length > 1 ? "corner" : "center";

					dayEl.createDiv({
						cls: `persian-calendar__${slot}-day--${position}`,
						text: formatCellDay(cell, calendar),
					});
				});
			}

			if (cell.isToday) {
				dayEl.addClass("persian-calendar__day--current");
				dayEl.setAttribute("aria-current", "date");
			}

			if (interactive) {
				const isActive = Boolean(
					activeDate &&
					cell.isInCurrentMonth &&
					cell.jy === activeDate.jy &&
					cell.jm === activeDate.jm &&
					cell.jd === activeDate.jd,
				);
				if (isActive) {
					dayEl.addClass("persian-calendar__day--active");
				}
				dayEl.setAttribute("aria-pressed", isActive ? "true" : "false");
			}

			if (cell.isHolidayInIran || cell.isWeekend) {
				dayEl.addClass("persian-calendar__day--holiday");

				dayEl
					.querySelectorAll(
						".persian-calendar__jalali-day, .persian-calendar__gregorian-day--center, .persian-calendar__hijri-day--center",
					)
					.forEach((el) => {
						el.addClass("persian-calendar__day--holiday");
					});
			}

			dayEl.setAttribute("data-day", cell.jd.toString());

			if (interactive) {
				const activateDay = () => {
					this.tooltip.hideTooltip();
					void notes.openOrCreateDailyNote(cell.jy, cell.jm, cell.jd);

					if (this.options.showNavigation === false) return;

					if (!cell.isInCurrentMonth && cell.jd > 15) {
						this.navigation.changeMonth("prev");
						return;
					}

					if (!cell.isInCurrentMonth && cell.jd < 15) {
						this.navigation.changeMonth("next");
						return;
					}
				};

				this.rippleController.attach(dayEl, `day:${cell.jy}-${cell.jm}-${cell.jd}`);
				dayEl.addEventListener("click", activateDay);
				bindMiddleClick(dayEl, () => {
					this.tooltip.hideTooltip();
					void notes.openOrCreateDailyNote(cell.jy, cell.jm, cell.jd, "tab");
				});
				dayEl.addEventListener("contextmenu", (e) => {
					this.tooltip.hideTooltip();
					const file = notes.getDailyNoteFile(cell.jy, cell.jm, cell.jd);
					openNoteContextMenu(
						e,
						(openMode) => {
							void notes.openOrCreateDailyNote(cell.jy, cell.jm, cell.jd, openMode);
						},
						file
							? () => {
									void notes.deleteDailyNote(cell.jy, cell.jm, cell.jd);
								}
							: undefined,
						notes,
						{ mode: "daily", jy: cell.jy, jm: cell.jm, jd: cell.jd },
						file,
					);
				});
			}

			if (
				cell.isInCurrentMonth &&
				this.options.showTooltips !== false &&
				this.options.showEvents !== false
			) {
				attachTooltipListeners(dayEl, cell.date);
			}
		}
	}
}
