import { TFile, setIcon } from "obsidian";
import type { EventRef } from "obsidian";
import DatePicker from "src/components/DatePicker";
import { onLocalChange, t } from "src/languages";
import type PersianCalendarPlugin from "src/main";

const DATE_PROPERTY_SELECTOR = '.metadata-property-value[data-property-type="date"]';
const NATIVE_DATE_INPUT_SELECTOR = 'input[type="date"]';
const CUSTOM_DATE_INPUT_SELECTOR = ".date-input";
const DATE_CONTROL_SELECTOR = `${NATIVE_DATE_INPUT_SELECTOR}, ${CUSTOM_DATE_INPUT_SELECTOR}`;
const NON_FILE_PROPERTY_CONTEXT_SELECTOR =
	".bases-metadata-value, .filter-rhs-container, .bases-group-add-line, .markdown-embed";
const DATE_PICKER_BUTTON_CLASS = "persian-calendar__datepicker-button";

const buttonSelector = "button." + DATE_PICKER_BUTTON_CLASS;
const marker = "persian-calendar__metadata-date";

interface PropertyTarget {
	file: TFile;
	key: string;
	rawKey: string;
}

interface PendingPropertyWrite {
	value: string;
	token: number;
	settled: boolean;
}

function pendingValueKey(filePath: string, lowerKey: string): string {
	return `${filePath}\0${lowerKey}`;
}

function findDateControl(field: HTMLElement): HTMLElement | null {
	return field.querySelector<HTMLElement>(DATE_CONTROL_SELECTOR);
}

function findNativeDateInput(field: HTMLElement): HTMLInputElement | null {
	return field.querySelector<HTMLInputElement>(NATIVE_DATE_INPUT_SELECTOR);
}

function findFrontmatterKey(frontmatter: Record<string, unknown>, lowerKey: string): string | null {
	return Object.keys(frontmatter).find((candidate) => candidate.toLowerCase() === lowerKey) ?? null;
}

function resolveFileProperty(
	plugin: PersianCalendarPlugin,
	field: HTMLElement,
): PropertyTarget | null {
	if (typeof field.closest !== "function") return null;
	if (field.closest(NON_FILE_PROPERTY_CONTEXT_SELECTOR)) return null;
	const raw = field.closest(".metadata-property")?.getAttribute("data-property-key");
	const rawKey = raw?.trim();
	const key = rawKey?.toLowerCase();
	if (!rawKey || !key) return null;

	let match: PropertyTarget | null = null;
	plugin.app.workspace.iterateAllLeaves((leaf) => {
		if (match) return;
		const container = leaf.view?.containerEl;
		if (!container || typeof container.contains !== "function" || !container.contains(field)) {
			return;
		}
		const file = (leaf.view as { file?: unknown } | undefined)?.file;
		if (file instanceof TFile) match = { file, key, rawKey };
	});
	return match;
}

function applyNativeDateValue(input: HTMLInputElement, value: string): boolean {
	const win = input.ownerDocument?.defaultView ?? window;
	const InputEventCtor =
		typeof win.InputEvent === "function"
			? win.InputEvent
			: typeof InputEvent === "function"
				? InputEvent
				: Event;
	const EventCtor = typeof win.Event === "function" ? win.Event : Event;
	const previousValue = input.value;
	input.value = value;
	if (input.value !== value) {
		input.value = previousValue;
		return false;
	}
	if (typeof input.focus === "function") input.focus();
	input.dispatchEvent(new InputEventCtor("input", { bubbles: true }));
	input.dispatchEvent(new EventCtor("change", { bubbles: true }));
	if (typeof input.blur === "function" && input.ownerDocument?.activeElement === input) {
		input.blur();
	} else {
		input.dispatchEvent(new EventCtor("blur", { bubbles: true }));
	}
	return true;
}

function applyCustomDateValue(dateInput: HTMLElement, value: string): void {
	const win = dateInput.ownerDocument?.defaultView ?? window;
	const ClipboardEventCtor =
		typeof win.ClipboardEvent === "function"
			? win.ClipboardEvent
			: typeof ClipboardEvent === "function"
				? ClipboardEvent
				: undefined;
	const DataTransferCtor =
		typeof win.DataTransfer === "function"
			? win.DataTransfer
			: typeof DataTransfer === "function"
				? DataTransfer
				: undefined;
	if (!ClipboardEventCtor || !DataTransferCtor) return;
	const clipboardData = new DataTransferCtor();
	clipboardData.setData("text/plain", value);
	dateInput.dispatchEvent(
		new ClipboardEventCtor("paste", {
			clipboardData,
			bubbles: true,
			cancelable: true,
		}),
	);
	const active = dateInput.ownerDocument?.activeElement as HTMLElement | null;
	if (active && typeof active.blur === "function" && dateInput.contains(active)) {
		active.blur();
		return;
	}
	const FocusEventCtor =
		typeof win.FocusEvent === "function"
			? win.FocusEvent
			: typeof FocusEvent === "function"
				? FocusEvent
				: undefined;
	const focusOutEvent = FocusEventCtor
		? new FocusEventCtor("focusout", { bubbles: true, relatedTarget: null })
		: new Event("focusout", { bubbles: true });
	dateInput.dispatchEvent(focusOutEvent);
}

export function registerDatePickerPropertyInjector(plugin: PersianCalendarPlugin): () => void {
	const observers = new Map<Document, MutationObserver>();
	const pendingValues = new Map<string, PendingPropertyWrite>();
	const latestTokens = new Map<string, number>();
	const fileWriteChains = new Map<string, Promise<void>>();
	let nextToken = 0;
	let disposed = false;

	function clearPendingIfCurrent(entryKey: string, token: number): void {
		if (pendingValues.get(entryKey)?.token === token) {
			pendingValues.delete(entryKey);
		}
		if (latestTokens.get(entryKey) === token) {
			latestTokens.delete(entryKey);
		}
	}

	function supersedePending(filePath: string, lowerKey: string): void {
		const entryKey = pendingValueKey(filePath, lowerKey);
		const token = ++nextToken;
		latestTokens.set(entryKey, token);
		pendingValues.delete(entryKey);
	}

	function readPropertyValue(field: HTMLElement, target: PropertyTarget | null): string | null {
		const input = findNativeDateInput(field);
		if (input?.value) return input.value;
		if (target) {
			const pending = pendingValues.get(pendingValueKey(target.file.path, target.key));
			if (pending) return pending.value;
			const frontmatter = plugin.app.metadataCache?.getFileCache?.(target.file)?.frontmatter;
			if (frontmatter && typeof frontmatter === "object") {
				const matchedKey = findFrontmatterKey(frontmatter, target.key);
				const raw: unknown = matchedKey !== null ? frontmatter[matchedKey] : undefined;
				if (typeof raw === "string") return raw.trim() || null;
			}
		}
		return null;
	}

	function queueFrontMatterWrite(target: PropertyTarget, value: string): void {
		const fileManager = plugin.app.fileManager;
		if (typeof fileManager?.processFrontMatter !== "function") return;
		const filePath = target.file.path;
		const entryKey = pendingValueKey(filePath, target.key);
		const token = ++nextToken;
		latestTokens.set(entryKey, token);
		pendingValues.set(entryKey, { value, token, settled: false });

		const run = async (): Promise<void> => {
			if (disposed || latestTokens.get(entryKey) !== token) return;
			let mutated = false;
			try {
				await fileManager.processFrontMatter(
					target.file,
					(frontmatter: Record<string, unknown>) => {
						if (disposed || latestTokens.get(entryKey) !== token) return;
						const matchedKey = findFrontmatterKey(frontmatter, target.key) ?? target.rawKey;
						if (frontmatter[matchedKey] === value) return;
						frontmatter[matchedKey] = value;
						mutated = true;
					},
				);
				if (disposed) return;
				const current = pendingValues.get(entryKey);
				if (current?.token === token) {
					if (mutated) {
						current.settled = true;
					} else {
						clearPendingIfCurrent(entryKey, token);
					}
				}
			} catch {
				clearPendingIfCurrent(entryKey, token);
			}
		};

		const previous = fileWriteChains.get(filePath);
		const next = previous ? previous.then(run, run) : run();
		fileWriteChains.set(filePath, next);
		void next.finally(() => {
			if (fileWriteChains.get(filePath) === next) {
				fileWriteChains.delete(filePath);
			}
		});
	}

	function writePropertyValue(
		field: HTMLElement,
		openedTarget: PropertyTarget | null,
		value: string,
	): void {
		if (openedTarget) {
			const liveTarget = resolveFileProperty(plugin, field);
			if (
				!liveTarget ||
				liveTarget.file.path !== openedTarget.file.path ||
				liveTarget.key !== openedTarget.key
			) {
				return;
			}
			const input = findNativeDateInput(field);
			if (input && field.contains(input) && applyNativeDateValue(input, value)) {
				supersedePending(liveTarget.file.path, liveTarget.key);
				return;
			}
			if (typeof plugin.app.fileManager?.processFrontMatter === "function") {
				queueFrontMatterWrite(liveTarget, value);
				return;
			}
		}

		const input = findNativeDateInput(field);
		if (input && field.contains(input)) {
			applyNativeDateValue(input, value);
			return;
		}

		const customInput = field.querySelector<HTMLElement>(CUSTOM_DATE_INPUT_SELECTOR);
		if (customInput && field.contains(customInput)) {
			applyCustomDateValue(customInput, value);
		}
	}

	function cleanupField(field: HTMLElement) {
		field.querySelectorAll<HTMLButtonElement>(buttonSelector).forEach(remove);
		field.removeClass(marker);
	}
	function update(field: HTMLElement) {
		const button = field.querySelector<HTMLButtonElement>(buttonSelector);
		if (!findDateControl(field)) {
			if (button) remove(button);
			else field.removeClass(marker);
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
			if (
				disposed ||
				btn.isConnected === false ||
				field.isConnected === false ||
				(typeof field.matches === "function" && !field.matches(DATE_PROPERTY_SELECTOR))
			) {
				return;
			}
			if (!findDateControl(field)) return;
			const openedTarget = resolveFileProperty(plugin, field);
			const initialValue = readPropertyValue(field, openedTarget);
			new DatePicker(
				plugin.app,
				plugin.setting,
				initialValue,
				(out) => {
					if (
						disposed ||
						btn.isConnected === false ||
						field.isConnected === false ||
						(typeof field.matches === "function" && !field.matches(DATE_PROPERTY_SELECTOR))
					) {
						return;
					}
					writePropertyValue(field, openedTarget, out);
				},
				{ anchorEl: btn },
			).open();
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
				if (record.type === "attributes") {
					const target = record.target as HTMLElement;
					if (typeof target.matches !== "function") continue;
					if (target.matches(DATE_PROPERTY_SELECTOR)) {
						if (target.isConnected) update(target);
					} else {
						cleanupField(target);
					}
					continue;
				}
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
					const element = node as HTMLElement;
					if (typeof element.matches === "function" && element.matches(buttonSelector)) {
						remove(element as HTMLButtonElement);
					}
					element.querySelectorAll<HTMLButtonElement>(buttonSelector).forEach(remove);
				}
			}
		});
		observers.set(doc, observer);
		doc.body.querySelectorAll<HTMLElement>(DATE_PROPERTY_SELECTOR).forEach(update);
		observer.observe(doc.body, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ["data-property-type"],
		});
	}
	function disconnect(doc: Document) {
		observers.get(doc)?.disconnect();
		observers.delete(doc);
		doc.body.querySelectorAll<HTMLButtonElement>(buttonSelector).forEach(remove);
	}
	const { workspace, metadataCache } = plugin.app;
	let metadataCacheRef: EventRef | undefined;
	if (typeof metadataCache?.on === "function") {
		metadataCacheRef = metadataCache.on("changed", (file) => {
			if (!file?.path) return;
			const prefix = `${file.path}\0`;
			for (const [entryKey, entry] of pendingValues) {
				if (entryKey.startsWith(prefix) && entry.settled) {
					clearPendingIfCurrent(entryKey, entry.token);
				}
			}
		});
	}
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
		disposed = true;
		unsubscribe();
		if (metadataCacheRef && typeof metadataCache?.offref === "function") {
			metadataCache.offref(metadataCacheRef);
		}
		pendingValues.clear();
		latestTokens.clear();
		fileWriteChains.clear();
		for (const doc of observers.keys()) disconnect(doc);
	};
}
