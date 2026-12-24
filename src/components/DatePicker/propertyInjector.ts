import { setIcon } from "obsidian";
import DatePicker from "src/components/DatePicker";
import { onLocalChange, t } from "src/languages";
import type PersianCalendarPlugin from "src/main";

const DATE_PROPERTY_SELECTOR = '.metadata-property-value[data-property-type="date"]';
const DATE_PICKER_BUTTON_CLASS = "persian-calendar__datepicker-button";

const buttonSelector = "button." + DATE_PICKER_BUTTON_CLASS;
const marker = "persian-calendar__metadata-date";

export function registerDatePickerPropertyInjector(plugin: PersianCalendarPlugin): () => void {
	const observers = new Map<Document, MutationObserver>();
	function update(field: HTMLElement) {
		const button = field.querySelector<HTMLButtonElement>(buttonSelector);
		if (!field.querySelector('input[type="date"]')) {
			if (button) remove(button);
			return;
		}
		if (button) return;
		const btn = field.createEl("button", {
			cls: DATE_PICKER_BUTTON_CLASS + " persian-calendar",
			type: "button",
		});
		field.addClass(marker);
		setIcon(btn, "calendar-heart");
		btn.title = t("modal.datePicker.tooltip");
		btn.onclick = () => {
			const input = field.querySelector<HTMLInputElement>('input[type="date"]');
			if (!input) return;
			new DatePicker(plugin.app, plugin.setting, input.value || null, (out) => {
				if (!btn.isConnected || !field.contains(input)) return;
				input.focus();
				input.value = out;
				input.dispatchEvent(new InputEvent("input", { bubbles: true }));
				input.dispatchEvent(new Event("change", { bubbles: true }));
			}).open();
		};
	}
	function remove(button: HTMLButtonElement) {
		button.onclick = null;
		button.parentElement?.removeClass(marker);
		button.remove();
	}
	function observe(doc: Document) {
		if (observers.has(doc)) return;
		const observer = new MutationObserver((records) => {
			for (const record of records) {
				const field = (record.target as Element).closest<HTMLElement>(DATE_PROPERTY_SELECTOR);
				if (field?.isConnected) update(field);
				for (const node of record.addedNodes) {
					if (node.nodeType !== 1 || !node.isConnected) continue;
					const element = node as HTMLElement;
					if (element.matches(DATE_PROPERTY_SELECTOR)) update(element);
					element.querySelectorAll<HTMLElement>(DATE_PROPERTY_SELECTOR).forEach(update);
				}
				for (const node of record.removedNodes) {
					if (node.nodeType !== 1 || node.isConnected) continue;
					(node as HTMLElement).querySelectorAll<HTMLButtonElement>(buttonSelector).forEach(remove);
				}
			}
		});
		observers.set(doc, observer);
		doc.body.querySelectorAll<HTMLElement>(DATE_PROPERTY_SELECTOR).forEach(update);
		observer.observe(doc.body, { childList: true, subtree: true });
	}
	function disconnect(doc: Document) {
		observers.get(doc)?.disconnect();
		observers.delete(doc);
		doc.body.querySelectorAll<HTMLButtonElement>(buttonSelector).forEach(remove);
	}
	const { workspace } = plugin.app;
	observe(window.document);
	workspace.iterateAllLeaves((leaf) => {
		const doc = leaf.view?.containerEl?.ownerDocument;
		if (doc) observe(doc);
	});
	plugin.registerEvent(workspace.on("window-open", (_, win) => observe(win.document)));
	plugin.registerEvent(workspace.on("window-close", (_, win) => disconnect(win.document)));
	const unsubscribe = onLocalChange(() => {
		for (const doc of observers.keys())
			doc.body.querySelectorAll<HTMLButtonElement>(buttonSelector).forEach((button) => {
				button.title = t("modal.datePicker.tooltip");
			});
	});
	return () => {
		unsubscribe();
		for (const doc of observers.keys()) disconnect(doc);
	};
}
