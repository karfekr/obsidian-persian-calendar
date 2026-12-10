import { setIcon } from "obsidian";
import DatePicker from "src/components/DatePicker";
import { onLocalChange, t } from "src/languages";
import type PersianCalendarPlugin from "src/main";

const DATE_PROPERTY_SELECTOR = '.metadata-property-value[data-property-type="date"]';
const DATE_PICKER_BUTTON_CLASS = "persian-calendar__datepicker-button";

function injectButtonsIntoRoot(
	plugin: PersianCalendarPlugin,
	root: HTMLElement,
	buttons: Set<HTMLButtonElement>,
): void {
	const fields = root.querySelectorAll<HTMLDivElement>(DATE_PROPERTY_SELECTOR);

	fields.forEach((field) => {
		if (field.querySelector(`.${DATE_PICKER_BUTTON_CLASS}`)) return;

		field.dataset.jalaliInjected = "1";

		const input = field.querySelector<HTMLInputElement>('input[type="date"]');
		if (!input) return;

		field.addClass("persian-calendar__metadata-date");

		const btn = field.createEl("button", {
			cls: `${DATE_PICKER_BUTTON_CLASS} persian-calendar`,
			type: "button",
		});

		setIcon(btn, "calendar-heart");
		btn.title = t("modal.datePicker.tooltip");
		buttons.add(btn);

		btn.onclick = () => {
			const val = input.value || null;

			new DatePicker(plugin.app, plugin.setting, val, (out) => {
				input.focus();
				input.value = out;
				input.dispatchEvent(new InputEvent("input", { bubbles: true }));
				input.dispatchEvent(new Event("change", { bubbles: true }));
			}).open();
		};
	});
}

/**
 * Observes property editors in Obsidian's document and injects the Jalali DatePicker button without per-element locale leaks.
 */
export function registerDatePickerPropertyInjector(plugin: PersianCalendarPlugin): () => void {
	const trackedButtons = new Set<HTMLButtonElement>();

	const observer = new MutationObserver(() => {
		injectButtonsIntoRoot(plugin, activeDocument.body, trackedButtons);
	});

	observer.observe(activeDocument.body, {
		childList: true,
		subtree: true,
	});

	const unsubscribeLocale = onLocalChange(() => {
		const tooltip = t("modal.datePicker.tooltip");
		for (const button of trackedButtons) {
			if (!button.isConnected) {
				trackedButtons.delete(button);
				continue;
			}
			button.title = tooltip;
		}
	});

	let cleaned = false;
	const cleanup = () => {
		if (cleaned) return;
		cleaned = true;
		observer.disconnect();
		unsubscribeLocale();
		trackedButtons.clear();
	};

	plugin.register(cleanup);
	return cleanup;
}
