import { Platform } from "obsidian";
import { isCustomEventColor } from "src/constants/customEventColors";
import type { TLocale } from "src/types";
import type { TCalendarEvent } from "src/utils/eventUtils";

export default class Tooltip {
	private tooltipWrapperSelector = ".persian-calendar--tooltip-wrapper";
	private tooltipSelector = ".persian-calendar__tooltip";
	private offsetX = 10;
	private offsetY = 10;
	private visibleTooltip: HTMLElement | null = null;
	private readonly wrappers = new Set<HTMLElement>();
	private activeTouchCleanup: (() => void) | null = null;

	private getOrCreateTooltip(doc: Document, local: TLocale): HTMLElement {
		let wrapper = doc.querySelector<HTMLElement>(this.tooltipWrapperSelector);

		if (!wrapper) {
			wrapper = doc.body.createDiv({
				cls: "persian-calendar persian-calendar--tooltip-wrapper",
			});
		}
		this.wrappers.add(wrapper);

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

	public showTooltip(e: MouseEvent | TouchEvent, events: TCalendarEvent[], local: TLocale): void {
		const { doc, win } = e;
		const tooltip = this.getOrCreateTooltip(doc, local);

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

		let x: number | undefined;
		let y: number | undefined;

		if (e.instanceOf(MouseEvent)) {
			x = e.pageX;
			y = e.pageY;
		} else if (Platform.isMobile && e.type === "touchstart") {
			x = e.touches[0].pageX;
			y = e.touches[0].pageY;

			this.activeTouchCleanup?.();
			const hideOnTouch = () => {
				this.hideTooltip();
			};
			const timer = win.setTimeout(() => {
				doc.addEventListener("touchstart", hideOnTouch);
				doc.addEventListener("touchend", hideOnTouch);
				doc.addEventListener("touchcancel", hideOnTouch);
			}, 0);

			this.activeTouchCleanup = () => {
				win.clearTimeout(timer);
				doc.removeEventListener("touchstart", hideOnTouch);
				doc.removeEventListener("touchend", hideOnTouch);
				doc.removeEventListener("touchcancel", hideOnTouch);
			};
		}

		if (x === undefined || y === undefined) return;

		tooltip.setCssProps({
			"--persian-calendar-tooltip-left": "0px",
			"--persian-calendar-tooltip-top": "0px",
		});

		if (this.visibleTooltip !== tooltip) this.hideTooltip();
		this.visibleTooltip = tooltip;
		tooltip.addClass("is-visible");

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
		this.activeTouchCleanup?.();
		this.activeTouchCleanup = null;
		this.visibleTooltip?.removeClass("is-visible");
		this.visibleTooltip = null;
	}

	public destroy(): void {
		this.hideTooltip();
		for (const wrapper of this.wrappers) {
			wrapper.remove();
		}
		this.wrappers.clear();
	}
}
