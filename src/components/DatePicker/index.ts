import { CalendarDate } from "@internationalized/date";
import type { App } from "obsidian";
import { Modal, Platform, setIcon, setTooltip } from "obsidian";
import { JALALI_MONTHS_NAME } from "src/constants";
import { t } from "src/languages";
import type { TDateFormat, TLocale, TSetting } from "src/types";
import { getWeekdayTehran, jalaliToGregorian } from "src/utils/dateUtils";
import { toDayFormat } from "src/utils/formatters";
import {
	buildMonthChoices,
	buildMonthMatrix,
	buildYearGrid,
	computePopoverPosition,
	formatGregorianSummary,
	formatJalaliAriaLabel,
	formatPickerNumber,
	getWeekdayLabels,
	getYearRangeStart,
	parseInitialDate,
	PERSIAN_CALENDAR,
	todayJalali,
} from "./model";
import type { DatePickerDayCell, DatePickerView } from "./model";

export interface DatePickerOptions {
	anchorEl?: HTMLElement;
}

const FOCUSABLE_SELECTOR =
	'button:not([disabled]):not([tabindex="-1"]), [tabindex="0"]:not([disabled])';

export default class DatePicker extends Modal {
	private setting: TSetting;
	private currentJalali: CalendarDate;
	private onSelect: (val: string) => void;
	private outputMode: TDateFormat;
	private anchorEl: HTMLElement | null;
	private view: DatePickerView = "days";
	private yearRangeStart: number;
	private popoverEl: HTMLElement | null = null;
	private surfaceEl: HTMLElement | null = null;
	private previewEl: HTMLElement | null = null;
	private isPopoverOpen = false;
	private pendingFocus: "active-cell" | "month-trigger" | "year-trigger" | null = null;
	private cleanupListeners: (() => void) | null = null;

	constructor(
		app: App,
		setting: TSetting,
		initial: string | null,
		cb: (val: string) => void,
		options?: DatePickerOptions,
	) {
		super(app);
		this.setting = setting;
		const parsed = parseInitialDate(initial);
		this.currentJalali = parsed.date;
		this.outputMode = parsed.outputMode;
		this.yearRangeStart = getYearRangeStart(this.currentJalali.year);
		this.onSelect = cb;
		this.anchorEl = options?.anchorEl ?? null;
	}

	private get language(): TLocale {
		return this.setting.language === "fa" ? "fa" : "en";
	}

	private get isRtl(): boolean {
		return this.language === "fa";
	}

	private shouldUsePopover(): boolean {
		return (
			!Platform.isMobile &&
			this.anchorEl !== null &&
			this.anchorEl.isConnected !== false &&
			typeof this.anchorEl.getBoundingClientRect === "function"
		);
	}

	override open(): void {
		if (this.shouldUsePopover()) {
			this.openPopover();
			return;
		}
		super.open();
	}

	override close(): void {
		if (this.isPopoverOpen) {
			this.closePopover(true);
			return;
		}
		super.close();
	}

	onOpen(): void {
		const dir = this.isRtl ? "rtl" : "ltr";
		this.containerEl.classList.add("persian-calendar__datepicker-container", "persian-calendar");
		this.modalEl?.classList.add("persian-calendar__datepicker-modal");
		this.modalEl?.setAttribute("dir", dir);
		this.modalEl?.setAttribute("aria-label", t("modal.datePicker.title"));
		this.surfaceEl = this.contentEl;
		this.view = "days";
		this.yearRangeStart = getYearRangeStart(this.currentJalali.year);
		this.pendingFocus = "active-cell";
		this.attachSurfaceKeyListener(this.contentEl, () => this.close());
		this.render();
	}

	onClose(): void {
		this.detachListeners();
		this.previewEl = null;
		this.surfaceEl = null;
		this.contentEl.replaceChildren();
	}

	private openPopover(): void {
		if (!this.anchorEl) return;
		this.closePopover(false);
		const doc = this.anchorEl.ownerDocument;
		const win = doc.defaultView ?? window;
		const dir = this.isRtl ? "rtl" : "ltr";
		const popover = doc.createElement("div");
		popover.className = "persian-calendar persian-calendar__datepicker-popover";
		popover.setAttribute("role", "dialog");
		popover.setAttribute("aria-modal", "true");
		popover.setAttribute("aria-label", t("modal.datePicker.title"));
		popover.setAttribute("dir", dir);
		doc.body.appendChild(popover);

		this.popoverEl = popover;
		this.surfaceEl = popover;
		this.isPopoverOpen = true;
		this.view = "days";
		this.yearRangeStart = getYearRangeStart(this.currentJalali.year);
		this.pendingFocus = "active-cell";

		this.render();
		this.positionPopover(win);

		const handlePointerDown = (event: Event) => {
			const target = event.target as Node | null;
			if (!target) return;
			if (popover.contains(target) || this.anchorEl?.contains(target)) return;
			this.closePopover(false);
		};
		const handleReposition = () => {
			if (!this.anchorEl?.isConnected) {
				this.closePopover(false);
				return;
			}
			this.positionPopover(win);
		};
		const handleKeyDown = (event: KeyboardEvent) => {
			this.handleDialogKeyDown(event, popover, () => this.closePopover(true));
		};

		doc.addEventListener("pointerdown", handlePointerDown, true);
		doc.addEventListener("keydown", handleKeyDown, true);
		win.addEventListener("resize", handleReposition);
		win.addEventListener("scroll", handleReposition, true);

		this.cleanupListeners = () => {
			doc.removeEventListener("pointerdown", handlePointerDown, true);
			doc.removeEventListener("keydown", handleKeyDown, true);
			win.removeEventListener("resize", handleReposition);
			win.removeEventListener("scroll", handleReposition, true);
		};
	}

	private closePopover(restoreFocus: boolean): void {
		if (!this.isPopoverOpen && !this.popoverEl) return;
		this.isPopoverOpen = false;
		this.detachListeners();
		const anchor = this.anchorEl;
		this.popoverEl?.remove();
		this.popoverEl = null;
		this.surfaceEl = null;
		this.previewEl = null;
		if (restoreFocus && anchor?.isConnected && typeof anchor.focus === "function") {
			anchor.focus({ preventScroll: true });
		}
	}

	private positionPopover(win: Window): void {
		if (!this.popoverEl || !this.anchorEl) return;
		const anchorRect = this.anchorEl.getBoundingClientRect();
		const popoverRect = this.popoverEl.getBoundingClientRect();
		const pos = computePopoverPosition(
			anchorRect,
			{ width: popoverRect.width || 276, height: popoverRect.height || 340 },
			{ width: win.innerWidth, height: win.innerHeight },
			this.isRtl,
		);
		this.popoverEl.style.top = `${pos.top}px`;
		this.popoverEl.style.left = `${pos.left}px`;
		this.popoverEl.setAttribute("data-placement", pos.placement);
	}

	private attachSurfaceKeyListener(container: HTMLElement, closeDialog: () => void): void {
		const handleKeyDown = (event: KeyboardEvent) => {
			this.handleDialogKeyDown(event, container, closeDialog);
		};
		container.addEventListener("keydown", handleKeyDown, true);
		this.cleanupListeners = () => {
			container.removeEventListener("keydown", handleKeyDown, true);
		};
	}

	private detachListeners(): void {
		this.cleanupListeners?.();
		this.cleanupListeners = null;
	}

	private handleDialogKeyDown(
		event: KeyboardEvent,
		container: HTMLElement,
		closeDialog: () => void,
	): void {
		if (event.isComposing) return;
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			if (this.view !== "days") {
				const targetFocus = this.view === "months" ? "month-trigger" : "year-trigger";
				this.view = "days";
				this.pendingFocus = targetFocus;
				this.render();
				return;
			}
			closeDialog();
			return;
		}
		if (event.key === "Tab") {
			const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
			if (focusables.length === 0) return;
			const first = focusables[0];
			const last = focusables[focusables.length - 1];
			const active = container.ownerDocument?.activeElement as HTMLElement | null;
			if (event.shiftKey && (!active || active === first || !container.contains(active))) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && (!active || active === last || !container.contains(active))) {
				event.preventDefault();
				first.focus();
			}
		}
	}

	private render(): void {
		const host = this.surfaceEl ?? this.contentEl;
		host.replaceChildren();
		this.previewEl = null;

		const root = host.createDiv({ cls: "persian-calendar__datepicker" });
		root.setAttribute("dir", this.isRtl ? "rtl" : "ltr");
		root.setAttribute("data-view", this.view);

		this.renderHeader(root);

		const body = root.createDiv({ cls: "persian-calendar__datepicker-body" });
		if (this.view === "days") {
			this.renderDaysGrid(body);
		} else if (this.view === "months") {
			this.renderMonthsGrid(body);
		} else {
			this.renderYearsGrid(body);
		}

		this.renderPreviewBar(root);
		this.renderFooter(root);

		if (this.isPopoverOpen && this.popoverEl) {
			const win = this.popoverEl.ownerDocument.defaultView ?? window;
			this.positionPopover(win);
		}
		this.applyPendingFocus(root);
	}

	private renderHeader(container: HTMLElement): void {
		const header = container.createDiv({ cls: "persian-calendar__datepicker-header" });
		const titleGroup = header.createDiv({ cls: "persian-calendar__datepicker-title-group" });

		if (this.view === "days") {
			const monthBtn = titleGroup.createEl("button", {
				cls: "persian-calendar__datepicker-title-btn",
				text: JALALI_MONTHS_NAME[this.language][this.currentJalali.month],
				type: "button",
				attr: {
					"aria-label": t("modal.datePicker.selectMonth"),
					"aria-expanded": "false",
					"data-dp-focus": "month-trigger",
				},
			});
			monthBtn.onclick = () => {
				this.view = "months";
				this.pendingFocus = "active-cell";
				this.render();
			};

			const yearBtn = titleGroup.createEl("button", {
				cls: "persian-calendar__datepicker-title-btn persian-calendar__datepicker-year-btn",
				text: formatPickerNumber(this.currentJalali.year, this.language),
				type: "button",
				attr: {
					"aria-label": t("modal.datePicker.selectYear"),
					"aria-expanded": "false",
					"data-dp-focus": "year-trigger",
				},
			});
			yearBtn.onclick = () => {
				this.yearRangeStart = getYearRangeStart(this.currentJalali.year);
				this.view = "years";
				this.pendingFocus = "active-cell";
				this.render();
			};
		} else if (this.view === "months") {
			const yearBtn = titleGroup.createEl("button", {
				cls: "persian-calendar__datepicker-title-btn persian-calendar__datepicker-year-btn",
				text: formatPickerNumber(this.currentJalali.year, this.language),
				type: "button",
				attr: {
					"aria-label": t("modal.datePicker.selectYear"),
					"aria-expanded": "false",
					"data-dp-focus": "year-trigger",
				},
			});
			yearBtn.onclick = () => {
				this.yearRangeStart = getYearRangeStart(this.currentJalali.year);
				this.view = "years";
				this.pendingFocus = "active-cell";
				this.render();
			};
		} else {
			const startLabel = formatPickerNumber(this.yearRangeStart, this.language);
			const endLabel = formatPickerNumber(this.yearRangeStart + 11, this.language);
			titleGroup.createSpan({
				cls: "persian-calendar__datepicker-range-label",
				text: `${startLabel} – ${endLabel}`,
			});
		}

		const nav = header.createDiv({ cls: "persian-calendar__datepicker-nav-group" });
		const prevLabel =
			this.view === "days"
				? t("modal.datePicker.prevMonth")
				: this.view === "months"
					? t("modal.datePicker.prevYear")
					: t("modal.datePicker.prevYears");
		const nextLabel =
			this.view === "days"
				? t("modal.datePicker.nextMonth")
				: this.view === "months"
					? t("modal.datePicker.nextYear")
					: t("modal.datePicker.nextYears");

		const prevBtn = nav.createEl("button", {
			cls: "clickable-icon persian-calendar__datepicker-nav",
			type: "button",
			attr: { "aria-label": prevLabel, title: prevLabel },
		});
		setIcon(prevBtn, "chevron-left");
		prevBtn.onclick = () => {
			if (this.view === "days") this.shiftMonth(-1);
			else if (this.view === "months") this.shiftYear(-1);
			else this.shiftYearRange(-12);
		};

		const nextBtn = nav.createEl("button", {
			cls: "clickable-icon persian-calendar__datepicker-nav",
			type: "button",
			attr: { "aria-label": nextLabel, title: nextLabel },
		});
		setIcon(nextBtn, "chevron-right");
		nextBtn.onclick = () => {
			if (this.view === "days") this.shiftMonth(1);
			else if (this.view === "months") this.shiftYear(1);
			else this.shiftYearRange(12);
		};
	}

	private renderDaysGrid(container: HTMLElement): void {
		const grid = container.createDiv({
			cls: "persian-calendar__datepicker-grid",
			attr: {
				role: "grid",
				"aria-label": `${JALALI_MONTHS_NAME[this.language][this.currentJalali.month]} ${formatPickerNumber(this.currentJalali.year, this.language)}`,
			},
		});

		const weekdays = getWeekdayLabels(this.language);
		const weekdayRow = grid.createDiv({
			cls: "persian-calendar__datepicker-weekdays",
			attr: { role: "row" },
		});
		for (const weekday of weekdays) {
			weekdayRow.createDiv({
				cls: ["persian-calendar__datepicker-weekday", ...(weekday.isWeekend ? ["is-weekend"] : [])],
				text: weekday.short,
				attr: { role: "columnheader", "aria-label": weekday.full },
			});
		}

		const cells = buildMonthMatrix(
			this.currentJalali.year,
			this.currentJalali.month,
			this.currentJalali,
		);
		const daysBody = grid.createDiv({
			cls: "persian-calendar__datepicker-days",
			attr: { role: "rowgroup" },
		});

		for (let weekIndex = 0; weekIndex < 6; weekIndex++) {
			const row = daysBody.createDiv({
				cls: "persian-calendar__datepicker-week",
				attr: { role: "row" },
			});
			for (let col = 0; col < 7; col++) {
				const cell = cells[weekIndex * 7 + col];
				this.renderDayCell(row, cell, weekdays[col].full);
			}
		}
	}

	private renderDayCell(row: HTMLElement, cell: DatePickerDayCell, weekdayFull: string): void {
		const classList = ["persian-calendar__datepicker-day"];
		if (!cell.isCurrentMonth) classList.push("is-outside");
		if (cell.isToday) classList.push("is-today");
		if (cell.isSelected) classList.push("is-selected");
		if (cell.isWeekend) classList.push("is-weekend");

		const ariaLabel = formatJalaliAriaLabel(cell, weekdayFull, this.language);
		const dayBtn = row.createEl("button", {
			cls: classList,
			text: formatPickerNumber(cell.day, this.language),
			type: "button",
			attr: {
				role: "gridcell",
				"aria-label": ariaLabel,
				"aria-selected": String(cell.isSelected),
				...(cell.isToday ? { "aria-current": "date" } : {}),
				...(cell.isSelected ? { "data-dp-focus": "active-cell" } : {}),
				tabindex: cell.isSelected ? "0" : "-1",
			},
		});

		const showCellPreview = () => {
			this.updatePreview(cell.gregorian);
		};
		dayBtn.addEventListener("pointerenter", showCellPreview);
		dayBtn.addEventListener("focus", showCellPreview);
		dayBtn.onclick = () => {
			this.selectDate(cell.date);
		};
		dayBtn.addEventListener("keydown", (event) => {
			this.handleDayKeyDown(event, cell.date);
		});
	}

	private renderMonthsGrid(container: HTMLElement): void {
		const grid = container.createDiv({
			cls: "persian-calendar__datepicker-choice-grid",
			attr: { role: "grid", "aria-label": t("modal.datePicker.selectMonth") },
		});
		const choices = buildMonthChoices(this.currentJalali.year, this.currentJalali, this.language);
		for (const choice of choices) {
			const classes = ["persian-calendar__datepicker-choice"];
			if (choice.isCurrent) classes.push("is-today");
			if (choice.isSelected) classes.push("is-selected");
			const btn = grid.createEl("button", {
				cls: classes,
				text: choice.name,
				type: "button",
				attr: {
					"aria-selected": String(choice.isSelected),
					...(choice.isSelected ? { "data-dp-focus": "active-cell" } : {}),
					tabindex: choice.isSelected ? "0" : "-1",
				},
			});
			btn.onclick = () => {
				this.currentJalali = this.currentJalali.set({ month: choice.month });
				this.view = "days";
				this.pendingFocus = "active-cell";
				this.render();
			};
			btn.addEventListener("keydown", (event) => {
				this.handleChoiceKeyDown(event, choice.month - 1, 12, (nextIdx) => {
					this.currentJalali = this.currentJalali.set({ month: nextIdx + 1 });
					this.pendingFocus = "active-cell";
					this.render();
				});
			});
		}
	}

	private renderYearsGrid(container: HTMLElement): void {
		const grid = container.createDiv({
			cls: "persian-calendar__datepicker-choice-grid",
			attr: { role: "grid", "aria-label": t("modal.datePicker.selectYear") },
		});
		const choices = buildYearGrid(this.yearRangeStart, this.currentJalali);
		const selectedInRange = choices.some((choice) => choice.isSelected);
		for (let idx = 0; idx < choices.length; idx++) {
			const choice = choices[idx];
			const isTabStop = choice.isSelected || (!selectedInRange && idx === 0);
			const classes = ["persian-calendar__datepicker-choice"];
			if (choice.isCurrent) classes.push("is-today");
			if (choice.isSelected) classes.push("is-selected");
			const btn = grid.createEl("button", {
				cls: classes,
				text: formatPickerNumber(choice.year, this.language),
				type: "button",
				attr: {
					"aria-selected": String(choice.isSelected),
					...(isTabStop ? { "data-dp-focus": "active-cell" } : {}),
					tabindex: isTabStop ? "0" : "-1",
				},
			});
			btn.onclick = () => {
				this.currentJalali = this.currentJalali.set({ year: choice.year });
				this.view = "days";
				this.pendingFocus = "active-cell";
				this.render();
			};
			btn.addEventListener("keydown", (event) => {
				this.handleChoiceKeyDown(event, idx, 12, (nextIdx) => {
					const targetYear = this.yearRangeStart + nextIdx;
					this.currentJalali = this.currentJalali.set({ year: targetYear });
					this.pendingFocus = "active-cell";
					this.render();
				});
			});
		}
	}

	private renderPreviewBar(container: HTMLElement): void {
		const gregorian = jalaliToGregorian(
			this.currentJalali.year,
			this.currentJalali.month,
			this.currentJalali.day,
		);
		this.previewEl = container.createDiv({
			cls: "persian-calendar__datepicker-preview",
			text: formatGregorianSummary(gregorian, this.language),
		});
	}

	private updatePreview(gregorian: { gy: number; gm: number; gd: number }): void {
		this.previewEl?.setText(formatGregorianSummary(gregorian, this.language));
	}

	private renderFooter(container: HTMLElement): void {
		const footer = container.createDiv({ cls: "persian-calendar__datepicker-footer" });
		const outputFormatLabel = t("modal.datePicker.outputFormat");
		const toggle = footer.createDiv({
			cls: "persian-calendar__output-toggle",
			attr: {
				role: "radiogroup",
				"aria-label": outputFormatLabel,
				title: outputFormatLabel,
			},
		});

		const options: Array<{ mode: TDateFormat; label: string }> = [
			{ mode: "jalali", label: t("modal.datePicker.jalali") },
			{ mode: "gregorian", label: t("modal.datePicker.gregorian") },
		];
		for (const opt of options) {
			const isActive = this.outputMode === opt.mode;
			const optionBtn = toggle.createEl("button", {
				cls: ["persian-calendar__output-option", ...(isActive ? ["active"] : [])],
				text: opt.label,
				type: "button",
				attr: {
					role: "radio",
					"aria-checked": String(isActive),
				},
			});
			optionBtn.onclick = () => {
				if (this.outputMode === opt.mode) return;
				this.setOutputMode(opt.mode);
			};
		}

		const todayLabel = t("modal.datePicker.goToToday");
		const todayBtn = footer.createEl("button", {
			cls: "clickable-icon persian-calendar__go-current",
			type: "button",
			attr: { "aria-label": todayLabel },
		});
		setIcon(todayBtn, "locate-fixed");
		setTooltip(todayBtn, todayLabel);
		todayBtn.onclick = () => {
			this.goToCurrent();
		};
	}

	private handleDayKeyDown(event: KeyboardEvent, date: CalendarDate): void {
		if (event.isComposing) return;
		const forward = this.isRtl ? -1 : 1;
		let nextDate: CalendarDate;
		switch (event.key) {
			case "ArrowLeft":
				nextDate = date.add({ days: -forward });
				break;
			case "ArrowRight":
				nextDate = date.add({ days: forward });
				break;
			case "ArrowUp":
				nextDate = date.subtract({ days: 7 });
				break;
			case "ArrowDown":
				nextDate = date.add({ days: 7 });
				break;
			case "Home": {
				const offset = (getWeekdayTehran(date) + 1) % 7;
				nextDate = date.subtract({ days: offset });
				break;
			}
			case "End": {
				const offset = (getWeekdayTehran(date) + 1) % 7;
				nextDate = date.add({ days: 6 - offset });
				break;
			}
			case "PageUp":
				nextDate = event.shiftKey ? date.subtract({ years: 1 }) : date.subtract({ months: 1 });
				break;
			case "PageDown":
				nextDate = event.shiftKey ? date.add({ years: 1 }) : date.add({ months: 1 });
				break;
			case "Enter":
			case " ":
				event.preventDefault();
				this.selectDate(date);
				return;
			default:
				return;
		}
		event.preventDefault();
		this.currentJalali = nextDate;
		this.yearRangeStart = getYearRangeStart(nextDate.year);
		this.pendingFocus = "active-cell";
		this.render();
	}

	private handleChoiceKeyDown(
		event: KeyboardEvent,
		index: number,
		count: number,
		onMove: (nextIndex: number) => void,
	): void {
		if (event.isComposing) return;
		const forward = this.isRtl ? -1 : 1;
		let delta: number;
		switch (event.key) {
			case "ArrowLeft":
				delta = -forward;
				break;
			case "ArrowRight":
				delta = forward;
				break;
			case "ArrowUp":
				delta = -3;
				break;
			case "ArrowDown":
				delta = 3;
				break;
			default:
				return;
		}
		event.preventDefault();
		const nextIndex = (index + delta + count) % count;
		onMove(nextIndex);
	}

	private applyPendingFocus(root: HTMLElement): void {
		const target = this.pendingFocus;
		this.pendingFocus = null;
		if (!target) return;
		const el = root.querySelector<HTMLElement>(`[data-dp-focus="${target}"]`);
		el?.focus({ preventScroll: true });
	}

	private setOutputMode(mode: TDateFormat): void {
		this.outputMode = mode;
		this.render();
	}

	private selectDate(date: CalendarDate): void {
		this.currentJalali = new CalendarDate(PERSIAN_CALENDAR, date.year, date.month, date.day);
		const gregorian = jalaliToGregorian(date.year, date.month, date.day);
		const formatted =
			this.outputMode === "gregorian"
				? toDayFormat(gregorian.gy, gregorian.gm, gregorian.gd)
				: toDayFormat(date.year, date.month, date.day);
		// Dismiss the popover without returning focus inside the property container
		// so Obsidian does not suppress syncing the updated frontmatter value.
		if (this.isPopoverOpen) {
			this.closePopover(false);
		} else {
			this.close();
		}
		this.onSelect(formatted);
	}

	private goToCurrent(): void {
		this.currentJalali = todayJalali();
		this.yearRangeStart = getYearRangeStart(this.currentJalali.year);
		this.view = "days";
		this.pendingFocus = "active-cell";
		this.render();
	}

	private shiftMonth(delta: number): void {
		this.currentJalali = this.currentJalali.add({ months: delta });
		this.yearRangeStart = getYearRangeStart(this.currentJalali.year);
		this.render();
	}

	private shiftYear(delta: number): void {
		this.currentJalali = this.currentJalali.add({ years: delta });
		this.yearRangeStart = getYearRangeStart(this.currentJalali.year);
		this.render();
	}

	private shiftYearRange(delta: number): void {
		this.yearRangeStart += delta;
		this.render();
	}
}
