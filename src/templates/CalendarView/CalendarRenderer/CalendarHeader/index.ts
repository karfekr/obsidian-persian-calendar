import { bindCalendarButton } from "../keyboard";
import { setIcon, setTooltip } from "obsidian";
import { t } from "src/languages";
import type { NoteService } from "src/services";
import { getDefaultProfileId, sortProfilesByName } from "src/services/profiles";
import type CalendarState from "src/templates/CalendarView/CalendarState";
import type { Profile, TSetting } from "src/types";
import { jalaliMonthToRangeDash } from "src/utils/dashUtils";
import { dateToJalali, jalaliMonthName, todayTehran } from "src/utils/dateUtils";
import { resolveCalendarDirection, resolvePrimaryCalendar } from "src/utils/calendarLayout";
import { toFaNumber } from "src/utils/formatters";

import { bindMiddleClick } from "src/components/middleClick";
import type { CalendarDisplayOptions } from "..";
import type CalendarNavigation from "../CalendarNavigation";
import { openNoteContextMenu } from "../noteContextMenu";

export default class CalendarHeaderRender {
	constructor(
		private readonly calendarState: CalendarState,
		private readonly setting: TSetting,
		private readonly navigation: CalendarNavigation,
		private readonly openTimeline?: () => Promise<void>,
		private readonly options: CalendarDisplayOptions = {},
	) {}

	public render(containerEl: HTMLElement, notes: NoteService) {
		const headerEl = containerEl.createDiv({
			cls: "persian-calendar__header",
		});

		const { jYearState, jMonthState } = this.calendarState.getJState();
		const isFa = this.setting.language === "fa";

		const headerTopEl = headerEl.createDiv({
			cls: "persian-calendar__header-top",
		});

		if (!this.options.embedded && notes.all.length > 1) {
			const selector = headerTopEl.createEl("select", {
				cls: "dropdown persian-calendar__profiles",
				attr: { "aria-label": t("profiles.switch"), dir: "auto" },
			});
			const defaultProfileId = getDefaultProfileId(notes.plugin.setting);
			const sortedServices = sortProfilesByName(
				notes.all.filter((service): service is NoteService & { profile: Profile } =>
					Boolean(service.profile),
				),
				(service) => service.profile.name,
				this.setting.language === "fa" ? "fa" : "en",
				{
					getId: (service) => service.profile.id,
					defaultId: defaultProfileId,
				},
			);
			for (const service of sortedServices)
				selector.createEl("option", { text: service.profile.name }).value = service.profile.id;
			selector.value = notes.profile?.id ?? "";
			selector.addEventListener("change", () => notes.plugin.selectProfile(selector.value));
		}

		const additionalCalendarStateEl = headerTopEl.createDiv({
			cls: "persian-calendar__additional-calendar-state",
		});

		const hijriMonthYearEl = additionalCalendarStateEl.createDiv({
			cls: "persian-calendar__hmonth-hyear",
		});

		const georgianMonthYearEl = additionalCalendarStateEl.createDiv({
			cls: "persian-calendar__gmonth-gyear",
		});

		const primaryCalendar = resolvePrimaryCalendar(this.setting);

		if (primaryCalendar === "gregorian" || this.setting.showGeorgianDates) {
			const georgianMonthRange = jalaliMonthToRangeDash(jYearState, jMonthState, {
				local: "en",
				dateFormat: "gregorian",
			});
			georgianMonthYearEl.textContent = georgianMonthRange;
		}

		if (primaryCalendar === "hijri" || this.setting.showHijriDates) {
			const hijriMonthRange = jalaliMonthToRangeDash(jYearState, jMonthState, {
				local: "fa",
				dateFormat: "hijri",
				hijriBase: this.setting.hijriBase,
			});
			hijriMonthYearEl.textContent = hijriMonthRange;
		}

		const interactive = this.options.interactive !== false;
		const today = dateToJalali(todayTehran());
		const displayedMonth = jYearState * 12 + jMonthState;
		const currentMonth = today.jy * 12 + today.jm;
		const actions = headerTopEl.createDiv({ cls: "persian-calendar__header-actions" });
		if (interactive && this.options.showNavigation !== false && displayedMonth === currentMonth) {
			const todayButton = actions.createEl("button", {
				cls: "persian-calendar__today-note",
				text: t("noteNavigation.daily.current"),
				type: "button",
				attr: { "aria-label": t("command.today") },
			});
			todayButton.addEventListener("click", () => {
				void notes.openOrCreateDailyNote(today.jy, today.jm, today.jd);
			});
			bindMiddleClick(todayButton, () => {
				void notes.openOrCreateDailyNote(today.jy, today.jm, today.jd, "tab");
			});
		} else if (this.options.showNavigation !== false && displayedMonth !== currentMonth) {
			const currentButton = actions.createEl("button", {
				cls: "persian-calendar__go-current",
				type: "button",
				attr: { "aria-label": t("noteNavigation.monthly.current") },
			});
			setIcon(currentButton, displayedMonth < currentMonth ? "step-forward" : "step-back");
			currentButton.addEventListener("click", () => {
				void this.navigation.goToToday();
			});
		}
		if (this.openTimeline) {
			const label = t("command.openDailyNotesTimeline");
			const timelineButton = actions.createEl("button", {
				cls: "persian-calendar__open-timeline",
				type: "button",
				attr: { "aria-label": label },
			});
			setIcon(timelineButton, "list-tree");
			setTooltip(timelineButton, label);
			timelineButton.addEventListener("click", () => void this.openTimeline?.());
		}

		const stateControlEl = headerEl.createDiv({
			cls: "persian-calendar__state-control",
		});

		const isRtl = resolveCalendarDirection(this.setting) === "rtl";
		const backSide = isRtl ? "right" : "left";
		const forwardSide = isRtl ? "left" : "right";

		const previousEl = stateControlEl.createDiv({
			cls: "persian-calendar__nav-previous",
		});
		if (this.options.showNavigation !== false) {
			this.createNavArrow(previousEl, `chevrons-${backSide}`, "yearly.prev", () => {
				this.navigation.changeYear("prev");
			});

			this.createNavArrow(previousEl, `chevron-${backSide}`, "monthly.prev", () => {
				this.navigation.changeMonth("prev");
			});
		}

		const jalaliStateEl = stateControlEl.createDiv({
			cls: "persian-calendar__jalali-state",
			attr: { dir: "auto" },
		});

		const monthlyEnabled = notes.isKindEnabled("monthly");
		const yearlyEnabled = notes.isKindEnabled("yearly");

		const monthEl = jalaliStateEl.createSpan({
			text: jalaliMonthName(jMonthState, this.setting.language),
			cls: [
				"persian-calendar__jmonth",
				isFa ? "persian-calendar__jmonth--fa" : "persian-calendar__jmonth--en",
				...(!monthlyEnabled ? ["persian-calendar__jmonth--disabled"] : []),
			],
		});

		const yearEl = jalaliStateEl.createSpan({
			cls: [
				"persian-calendar__jyear",
				isFa ? "persian-calendar__jyear--fa" : "persian-calendar__jyear--en",
				...(!yearlyEnabled ? ["persian-calendar__jyear--disabled"] : []),
			],
			text: isFa ? toFaNumber(jYearState) : String(jYearState),
		});

		if (interactive && yearlyEnabled) {
			bindCalendarButton(yearEl, "year");
			yearEl.addEventListener("click", (e) => {
				e.stopPropagation();
				void notes.openOrCreateYearlyNote(jYearState);
			});
			bindMiddleClick(yearEl, () => {
				void notes.openOrCreateYearlyNote(jYearState, "tab");
			});

			yearEl.addEventListener("contextmenu", (e) => {
				const file = notes.getYearlyNoteFile(jYearState);
				openNoteContextMenu(
					e,
					(openMode) => {
						void notes.openOrCreateYearlyNote(jYearState, openMode);
					},
					file
						? () => {
								void notes.deleteYearlyNote(jYearState);
							}
						: undefined,
					notes,
					{ mode: "yearly", jy: jYearState },
					file,
				);
			});
		}

		if (interactive && monthlyEnabled) {
			bindCalendarButton(monthEl, "month");
			monthEl.addEventListener("click", (e) => {
				e.stopPropagation();
				void notes.openOrCreateMonthlyNote(jYearState, jMonthState);
			});
			bindMiddleClick(monthEl, () => {
				void notes.openOrCreateMonthlyNote(jYearState, jMonthState, "tab");
			});

			monthEl.addEventListener("contextmenu", (e) => {
				const file = notes.getMonthlyNoteFile(jYearState, jMonthState);
				openNoteContextMenu(
					e,
					(openMode) => {
						void notes.openOrCreateMonthlyNote(jYearState, jMonthState, openMode);
					},
					file
						? () => {
								void notes.deleteMonthlyNote(jYearState, jMonthState);
							}
						: undefined,
					notes,
					{ mode: "monthly", jy: jYearState, jm: jMonthState },
					file,
				);
			});
		}

		const nextEl = stateControlEl.createDiv({
			cls: "persian-calendar__nav-next",
		});
		if (this.options.showNavigation !== false) {
			this.createNavArrow(nextEl, `chevron-${forwardSide}`, "monthly.next", () => {
				this.navigation.changeMonth("next");
			});

			this.createNavArrow(nextEl, `chevrons-${forwardSide}`, "yearly.next", () => {
				this.navigation.changeYear("next");
			});
		}
	}

	private createNavArrow(
		containerEl: HTMLElement,
		icon: string,
		action: string,
		onClick: () => void,
	) {
		const arrowEl = containerEl.createSpan({
			cls: "persian-calendar__arrow",
		});
		bindCalendarButton(arrowEl, action);
		arrowEl.setAttribute("aria-label", t("noteNavigation." + action, this.setting.language));
		setIcon(arrowEl, icon);
		arrowEl.addEventListener("click", onClick);
		return arrowEl;
	}
}
