import { isCustomEventColor } from "src/constants/customEventColors";
import type { TLocale } from "src/types";
import type { TCalendarEvent } from "src/utils/eventUtils";

type TTouchMouseEvent = MouseEvent | TouchEvent;

export default class Tooltip {
	private tooltipSelector = ".persian-calendar__tooltip";
	private offsetX = 10;
	private offsetY = 10;
	private visibleTooltip: HTMLElement | null = null;
	private readonly wrappers = new Map<Document, HTMLElement>();
	private activeDismissCleanup: (() => void) | null = null;

	private getOrCreateTooltip(doc: Document, local: TLocale): HTMLElement | null {
		let wrapper = this.wrappers.get(doc);

		if (!wrapper) {
			// Keep a wrapper per calendar instance so multiple embedded calendars do not share hover state.
			wrapper =
				doc.body?.createDiv({
					cls: "persian-calendar persian-calendar--tooltip-wrapper",
				}) ?? doc.querySelector<HTMLElement>(".persian-calendar--tooltip-wrapper");
			if (!wrapper) return null;
			this.wrappers.set(doc, wrapper);
		}

		const dir = local === "fa" ? "rtl" : "ltr";
		wrapper.setAttribute("dir", dir);

		let tooltip = wrapper.querySelector<HTMLElement>(this.tooltipSelector);

		if (!tooltip) {
			tooltip = wrapper.createDiv({
				cls: "persian-calendar__tooltip",
			});
		}

		return tooltip;
	}

	private registerDismissListeners(
		doc: Document,
		win: Window,
		sourceEvent: TTouchMouseEvent,
		isTouch: boolean,
	): void {
		this.activeDismissCleanup?.();

		const hide = () => {
			this.hideTooltip();
		};
		const hideOnOtherTouch = (ev: Event) => {
			if (ev !== sourceEvent) {
				this.hideTooltip();
			}
		};
		const hideOnVisibilityChange = () => {
			if (doc.visibilityState === "hidden") {
				this.hideTooltip();
			}
		};

		doc.addEventListener?.("scroll", hide, { capture: true, passive: true });
		doc.addEventListener?.("visibilitychange", hideOnVisibilityChange);
		win.addEventListener?.("scroll", hide, { passive: true });
		win.addEventListener?.("blur", hide);

		let autoHideTimer: number | undefined;

		if (isTouch) {
			doc.addEventListener?.("pointerdown", hide, { capture: true, passive: true });
			doc.addEventListener?.("touchstart", hideOnOtherTouch, { capture: true, passive: true });
			doc.addEventListener?.("touchmove", hide, { capture: true, passive: true });
			doc.addEventListener?.("touchend", hide, { capture: true, passive: true });
			doc.addEventListener?.("touchcancel", hide, { capture: true, passive: true });
			doc.addEventListener?.("click", hide, { capture: true, passive: true });
			doc.addEventListener?.("focusout", hide, { passive: true });
			if (typeof win.setTimeout === "function") {
				autoHideTimer = win.setTimeout(hide, 2500);
			}
		}

		this.activeDismissCleanup = () => {
			if (autoHideTimer !== undefined && typeof win.clearTimeout === "function") {
				win.clearTimeout(autoHideTimer);
			}
			doc.removeEventListener?.("scroll", hide, { capture: true });
			doc.removeEventListener?.("visibilitychange", hideOnVisibilityChange);
			win.removeEventListener?.("scroll", hide);
			win.removeEventListener?.("blur", hide);

			if (isTouch) {
				doc.removeEventListener?.("pointerdown", hide, { capture: true });
				doc.removeEventListener?.("touchstart", hideOnOtherTouch, { capture: true });
				doc.removeEventListener?.("touchmove", hide, { capture: true });
				doc.removeEventListener?.("touchend", hide, { capture: true });
				doc.removeEventListener?.("touchcancel", hide, { capture: true });
				doc.removeEventListener?.("click", hide, { capture: true });
				doc.removeEventListener?.("focusout", hide);
			}
		};
	}

	public showTooltip(e: TTouchMouseEvent, events: TCalendarEvent[], local: TLocale): void {
		const { doc, win } = e;

		let x: number | undefined;
		let y: number | undefined;
		let isTouch = false;

		if ("pageX" in e) {
			x = e.pageX;
			y = e.pageY;
		} else if (e.type === "touchstart") {
			const touch = e.touches[0] ?? e.changedTouches[0];
			if (!touch) return;
			x = touch.pageX;
			y = touch.pageY;
			isTouch = true;
		}

		if (x === undefined || y === undefined) return;

		const tooltip = this.getOrCreateTooltip(doc, local);
		if (!tooltip) return;

		tooltip.replaceChildren();

		for (const event of events) {
			const cls = ["persian-calendar__tooltip-event"];

			if (event.isCustom) {
				cls.push("persian-calendar__tooltip-event--custom");
			}

			if (event.isHolidayInIran) {
				cls.push("persian-calendar__day--holiday");
			}

			const row = tooltip.createDiv({
				cls,
				text: event.title[local],
			});
			if (event.isCustom && isCustomEventColor(event.color)) {
				row.setCssProps({
					"--persian-calendar-tooltip-event-accent": `var(--color-${event.color})`,
				});
			}
		}

		tooltip.setCssProps({
			"--persian-calendar-tooltip-left": "0px",
			"--persian-calendar-tooltip-top": "0px",
		});

		if (this.visibleTooltip !== tooltip) this.hideTooltip();
		this.visibleTooltip = tooltip;
		tooltip.addClass("is-visible");
		this.registerDismissListeners(doc, win, e, isTouch);

		const tooltipWidth = tooltip.offsetWidth;
		const tooltipHeight = tooltip.offsetHeight;
		const viewportWidth = win.innerWidth;
		const viewportHeight = win.innerHeight;

		let left = x - tooltipWidth - this.offsetX;

		if (left < 0) {
			left = x + this.offsetX;

			if (left + tooltipWidth > viewportWidth) {
				left = Math.max(0, viewportWidth - tooltipWidth - this.offsetX);
			}
		}

		let top = y + this.offsetY;

		if (top + tooltipHeight > viewportHeight + win.scrollY) {
			top = y - tooltipHeight - this.offsetY;
		}

		tooltip.setCssProps({
			"--persian-calendar-tooltip-left": `${left}px`,
			"--persian-calendar-tooltip-top": `${top}px`,
		});
	}

	public hideTooltip(): void {
		this.activeDismissCleanup?.();
		this.activeDismissCleanup = null;
		this.visibleTooltip?.removeClass("is-visible");
		this.visibleTooltip = null;
	}

	public destroy(): void {
		this.hideTooltip();
		for (const wrapper of this.wrappers.values()) {
			wrapper.remove?.();
		}
		this.wrappers.clear();
	}
}
