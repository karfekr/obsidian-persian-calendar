import type { NoteService } from "src/services";
import type { TCustomEvent, TSetting } from "src/types";
import { resolveCalendarDirection } from "src/utils/calendarLayout";
import type CalendarState from "../CalendarState";
import CalendarBodyRender from "./CalendarBody";
import CalendarHeaderRender from "./CalendarHeader";
import CalendarNavigation from "./CalendarNavigation";
import { safeRender } from "./renderErrorBoundary";

export type CalendarDisplayOptions = {
	embedded?: boolean;
	showTooltips?: boolean;
	showEvents?: boolean;
	showWeekNumbers?: boolean;
	showNavigation?: boolean;
	interactive?: boolean;
};

export default class CalendarRenderer {
	private readonly headerRenderer: CalendarHeaderRender;
	private readonly bodyRenderer: CalendarBodyRender;
	private readonly navigation: CalendarNavigation;

	constructor(
		private readonly containerEl: HTMLElement,
		private readonly calendarState: CalendarState,
		private readonly resolveNotes: () => NoteService | undefined,
		private readonly setting: TSetting,
		private readonly getCustomEvents?: () => TCustomEvent[],
		openTimeline?: () => Promise<void>,
		private readonly options: CalendarDisplayOptions = {},
	) {
		this.navigation = new CalendarNavigation(this.calendarState, () => {
			this.render();
		});

		this.headerRenderer = new CalendarHeaderRender(
			this.calendarState,
			this.setting,
			this.navigation,
			openTimeline,
			this.options,
		);

		this.bodyRenderer = new CalendarBodyRender(
			this.calendarState,
			this.setting,
			() => {
				this.render();
			},
			this.navigation,
			this.getCustomEvents,
			this.options,
		);
	}

	public hideTooltip(): void {
		this.bodyRenderer.hideTooltip();
	}

	public destroy(): void {
		this.bodyRenderer.destroy();
	}

	public goToToday() {
		return this.navigation.goToToday();
	}

	public render() {
		const notes = this.resolveNotes();
		this.hideTooltip();
		const focus = this.containerEl.querySelector(":focus")?.getAttribute("data-calendar-control");
		this.containerEl.replaceChildren();
		if (!notes) return;
		const showSeasonalNotes = this.options.embedded
			? this.setting.showSeasonalNotes
			: (notes.setting?.showSeasonalNotes ??
				notes.profile?.showSeasonalNotes ??
				this.setting.showSeasonalNotes);
		const showWeeklyNotes =
			this.options.showWeekNumbers ??
			(this.options.embedded
				? this.setting.showWeeklyNotes
				: (notes.setting?.showWeeklyNotes ??
					notes.profile?.showWeeklyNotes ??
					this.setting.showWeeklyNotes));
		const containerEl = this.containerEl.createDiv({
			cls: [
				"persian-calendar",
				"persian-calendar__calendar",
				...(this.options.embedded ? ["persian-calendar__calendar--embedded"] : []),
				...(!showWeeklyNotes ? ["persian-calendar__calendar--weekless"] : []),
				...(this.options.interactive === false
					? ["persian-calendar__calendar--non-interactive"]
					: []),
			],
			attr: { dir: resolveCalendarDirection(this.setting) },
		});

		safeRender(containerEl, "header", () => {
			this.headerRenderer.render(containerEl, notes);
		});

		if (showSeasonalNotes) {
			safeRender(containerEl, "seasonalNotes", () => {
				this.bodyRenderer.renderSeasonalNotesRow(containerEl, notes, this.setting.language);
			});
		}

		safeRender(containerEl, "body", () => {
			const contentDiv = containerEl.createDiv({
				cls: "persian-calendar__content",
			});

			this.bodyRenderer.renderContent(contentDiv, notes, showWeeklyNotes);
		});
		if (focus) {
			for (const el of this.containerEl.querySelectorAll<HTMLElement>("[data-calendar-control]")) {
				if (el.getAttribute("data-calendar-control") === focus) {
					el.focus({ preventScroll: true });
					break;
				}
			}
		}
	}
}
