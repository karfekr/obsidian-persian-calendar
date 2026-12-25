import fs from "node:fs";
import path from "node:path";
import type * as Obsidian from "obsidian";
import { TFile } from "obsidian";
import { describe, expect, it, vi, afterEach } from "vitest";
import VaultEventModal from "src/components/VaultEventModal";
import { DEFAULT_SETTING } from "src/constants";
import { setLocal, t } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import { getEventSettings } from "src/templates/Setting/sections/EventSection";
import type { TVaultEventSource } from "src/types";
import { deferred } from "../helpers/deferred";

const { notices, resetNotices } = vi.hoisted(() => {
	const notices: string[] = [];
	return {
		notices,
		resetNotices: () => {
			notices.length = 0;
		},
	};
});

vi.mock("obsidian", async (importOriginal) => {
	const original = await importOriginal<typeof Obsidian>();

	class MockElement {
		children: MockElement[] = [];
		classes = new Set<string>();
		attrs: Record<string, string> = {};
		listeners = new Map<string, Array<(event?: unknown) => unknown>>();
		value = "";
		textContent = "";
		dir = "";
		win: Window = {} as Window;

		addClass(...classes: string[]) {
			for (const cls of classes) this.classes.add(cls);
		}

		setAttr(key: string, value: string) {
			this.attrs[key] = value;
		}

		setAttribute(key: string, value: string) {
			this.attrs[key] = value;
		}

		setText(text: string) {
			this.textContent = text;
		}

		empty() {
			this.children = [];
			this.textContent = "";
		}

		createDiv(options?: { cls?: string; attr?: Record<string, string>; text?: string }) {
			const child = new MockElement();
			if (options?.cls) child.addClass(options.cls);
			if (options?.attr) Object.assign(child.attrs, options.attr);
			if (options?.text) child.textContent = options.text;
			this.children.push(child);
			return child;
		}

		createEl(
			_tag: string,
			options?: { cls?: string; attr?: Record<string, string>; text?: string },
		) {
			return this.createDiv(options);
		}

		addEventListener(event: string, listener: (event?: unknown) => unknown) {
			const list = this.listeners.get(event) ?? [];
			list.push(listener);
			this.listeners.set(event, list);
		}
	}

	class MockSearchComponent {
		inputEl = new MockElement();
		private changeCb?: (value: string) => unknown;

		setValue(value: string) {
			this.inputEl.value = value;
			return this;
		}

		onChange(cb: (value: string) => unknown) {
			this.changeCb = cb;
			return this;
		}

		triggerChange(value: string) {
			this.inputEl.value = value;
			this.changeCb?.(value);
		}

		then(cb: (component: this) => unknown) {
			cb(this);
			return this;
		}
	}

	class MockDropdownComponent {
		value = "";
		options = new Map<string, string>();
		private changeCb?: (value: string) => unknown;

		addOption(value: string, display: string) {
			this.options.set(value, display);
			return this;
		}

		setValue(value: string) {
			this.value = value;
			return this;
		}

		onChange(cb: (value: string) => unknown) {
			this.changeCb = cb;
			return this;
		}

		triggerChange(value: string) {
			this.value = value;
			this.changeCb?.(value);
		}
	}

	class MockButtonComponent {
		text = "";
		cta = false;
		disabled = false;
		icon = "";
		tooltip = "";
		private clickCb?: (evt?: unknown) => unknown;

		setButtonText(text: string) {
			this.text = text;
			return this;
		}

		setCta() {
			this.cta = true;
			return this;
		}

		setDisabled(disabled: boolean) {
			this.disabled = disabled;
			return this;
		}

		setIcon(icon: string) {
			this.icon = icon;
			return this;
		}

		setTooltip(tooltip: string) {
			this.tooltip = tooltip;
			return this;
		}

		onClick(cb: (evt?: unknown) => unknown) {
			this.clickCb = cb;
			return this;
		}

		click() {
			return this.clickCb?.();
		}
	}

	class MockToggleComponent {
		value = false;
		private changeCb?: (value: boolean) => unknown;

		setValue(value: boolean) {
			this.value = value;
			return this;
		}

		onChange(cb: (value: boolean) => unknown) {
			this.changeCb = cb;
			return this;
		}

		triggerChange(value: boolean) {
			this.value = value;
			return this.changeCb?.(value);
		}
	}

	class MockSetting {
		settingEl = new MockElement();
		nameEl = new MockElement();
		controlEl: MockElement;
		static instances: MockSetting[] = [];
		searches: MockSearchComponent[] = [];
		dropdowns: MockDropdownComponent[] = [];
		buttons: MockButtonComponent[] = [];
		extraButtons: MockButtonComponent[] = [];
		toggles: MockToggleComponent[] = [];

		constructor(containerEl: MockElement) {
			this.controlEl = containerEl.createDiv({ cls: "setting-item-control" });
			MockSetting.instances.push(this);
		}

		setName(name: string) {
			this.nameEl.textContent = name;
			return this;
		}

		setDesc(_desc: string) {
			return this;
		}

		setClass(cls: string) {
			this.settingEl.addClass(cls);
			return this;
		}

		setDisabled(_disabled: boolean) {
			return this;
		}

		addSearch(cb: (component: MockSearchComponent) => void) {
			const component = new MockSearchComponent();
			this.searches.push(component);
			cb(component);
			return this;
		}

		addDropdown(cb: (component: MockDropdownComponent) => void) {
			const component = new MockDropdownComponent();
			this.dropdowns.push(component);
			cb(component);
			return this;
		}

		addButton(cb: (component: MockButtonComponent) => void) {
			const component = new MockButtonComponent();
			this.buttons.push(component);
			cb(component);
			return this;
		}

		addExtraButton(cb: (component: MockButtonComponent) => void) {
			const component = new MockButtonComponent();
			this.extraButtons.push(component);
			cb(component);
			return this;
		}

		addToggle(cb: (component: MockToggleComponent) => void) {
			const component = new MockToggleComponent();
			this.toggles.push(component);
			cb(component);
			return this;
		}
	}

	class MockModal {
		modalEl = new MockElement();
		contentEl = new MockElement();
		title = "";
		closed = false;

		constructor(public app: unknown) {}

		setTitle(title: string) {
			this.title = title;
		}

		open() {
			this.closed = false;
			(this as unknown as { onOpen: () => void }).onOpen();
		}

		close() {
			this.closed = true;
			(this as unknown as { onClose: () => void }).onClose();
		}
	}

	class MockNotice {
		messageEl = { dir: "" };
		constructor(message: string) {
			notices.push(message);
		}
	}

	return {
		...original,
		Modal: MockModal,
		Setting: MockSetting,
		Notice: MockNotice,
	};
});

afterEach(() => {
	setLocal("en");
	resetNotices();
	vi.restoreAllMocks();
});

async function flushMicrotasks(): Promise<void> {
	await Promise.resolve();
	await Promise.resolve();
	await Promise.resolve();
}

describe("VaultEventModal", () => {
	it("resets blurred input without returning a promise/component and guards async save rejections", async () => {
		const { Setting, AbstractInputSuggest } = (await import("obsidian")) as unknown as {
			Setting: {
				instances: Array<{
					searches: Array<{
						inputEl: {
							value: string;
							listeners: Map<string, Array<() => unknown>>;
						};
					}>;
					buttons: Array<{
						text: string;
						disabled: boolean;
						click: () => unknown;
					}>;
				}>;
			};
			AbstractInputSuggest: {
				prototype: {
					onSelect: (cb: (value: TFile, evt: MouseEvent) => unknown) => unknown;
				};
			};
		};
		Setting.instances.length = 0;

		let selectSuggestion: ((file: TFile) => void) | undefined;
		vi.spyOn(AbstractInputSuggest.prototype, "onSelect").mockImplementation(function (
			this: unknown,
			cb: (value: TFile, evt: MouseEvent) => unknown,
		) {
			selectSuggestion = (file: TFile) => {
				cb(file, {} as MouseEvent);
			};
			return this;
		});

		const saveDeferred = deferred<void>();
		const onSave = vi.fn(() => saveDeferred.promise);
		const file = new TFile();
		file.path = "Events/Family.md";
		file.basename = "Family";
		const plugin = {
			app: {
				vault: {
					getMarkdownFiles: () => [file],
				},
			},
		} as unknown as PersianCalendarPlugin;

		const modal = new VaultEventModal(plugin, undefined, onSave);
		modal.open();

		const [pickerSetting, , actionsSetting] = Setting.instances;
		const search = pickerSetting.searches[0];
		const saveButton = actionsSetting.buttons[1];
		const errorEl = (
			modal as unknown as { contentEl: { children: Array<{ textContent: string }> } }
		).contentEl.children[1];

		// Blur listener returns void rather than the SearchComponent (which is a Obsidian Thenable).
		search.inputEl.value = "unsaved-text";
		const blurListeners = search.inputEl.listeners.get("blur") ?? [];
		expect(blurListeners).toHaveLength(1);
		expect(blurListeners[0]()).toBeUndefined();
		expect(search.inputEl.value).toBe("");

		// Validation error on empty path.
		expect(saveButton.click()).toBeUndefined();
		expect(onSave).not.toHaveBeenCalled();
		expect(errorEl.textContent).toBe(t("setting.events.vault.emptyNotePath"));

		// Select file, save, ignore double-click while pending, and recover on rejection.
		selectSuggestion?.(file);
		expect(errorEl.textContent).toBe("");
		expect(search.inputEl.value).toBe("Events/Family.md");

		expect(saveButton.click()).toBeUndefined();
		expect(saveButton.disabled).toBe(true);
		expect(saveButton.click()).toBeUndefined();
		expect(onSave).toHaveBeenCalledTimes(1);

		saveDeferred.reject(new Error("Disk full"));
		await flushMicrotasks();

		expect(saveButton.disabled).toBe(false);
		expect(errorEl.textContent).toBe("Disk full");
		expect((modal as unknown as { closed: boolean }).closed).toBe(false);

		// Retry succeeds and closes the modal.
		onSave.mockResolvedValueOnce(undefined);
		expect(saveButton.click()).toBeUndefined();
		await flushMicrotasks();
		expect(onSave).toHaveBeenCalledTimes(2);
		expect((modal as unknown as { closed: boolean }).closed).toBe(true);
	});
});

describe("EventSection async callbacks", () => {
	it("reverts toggle state and notifies on save failure without returning promises", async () => {
		const { Setting } = (await import("obsidian")) as unknown as {
			Setting: {
				instances: Array<{
					toggles: Array<{
						value: boolean;
						triggerChange: (value: boolean) => unknown;
					}>;
					extraButtons: Array<{
						icon: string;
						click: () => unknown;
					}>;
				}>;
			};
		};
		Setting.instances.length = 0;

		const source: TVaultEventSource = {
			id: "src-1",
			path: "Events/Family.md",
			calendar: "jalali",
			enabled: true,
		};
		const plugin = {
			app: {
				vault: {
					getFileByPath: () => null,
				},
			},
			setting: {
				...DEFAULT_SETTING,
				showCustomEvents: true,
				vaultEventSources: [source],
			},
		} as unknown as PersianCalendarPlugin;

		const onChange = vi.fn().mockRejectedValue(new Error("Write failed"));
		const [group] = getEventSettings(plugin, onChange);
		const repoItem = "items" in group ? group.items?.at(-1) : undefined;
		if (!repoItem || !("render" in repoItem) || !repoItem.render) {
			throw new Error("Missing event repository setting");
		}

		const container = {
			createDiv: () => {
				const el = {
					addClass: vi.fn(),
					attrs: {},
					createDiv: () => ({
						addClass: vi.fn(),
						attrs: {},
						createDiv: vi.fn(),
					}),
				};
				return el;
			},
		};
		const rootSetting = new (Setting as unknown as new (el: unknown) => {
			settingEl: unknown;
			controlEl: unknown;
		})(container);
		repoItem.render(rootSetting as never, {} as never);

		const repoRow = Setting.instances[Setting.instances.length - 1];
		const toggle = repoRow.toggles[0];
		const deleteBtn = repoRow.extraButtons.find((btn) => btn.icon === "trash");
		if (!deleteBtn) throw new Error("Missing delete button");

		expect(toggle.triggerChange(false)).toBeUndefined();
		await flushMicrotasks();
		expect(toggle.value).toBe(true);
		expect(notices).toEqual([t("notice.error.saveSettings")]);

		resetNotices();
		expect(deleteBtn.click()).toBeUndefined();
		await flushMicrotasks();
		expect(notices).toEqual([t("notice.error.saveSettings")]);
	});
});

describe("Scorecard CSS compatibility", () => {
	it("avoids column-gap (multicolumn) in day.css and clip-path in daily-notes-timeline.css", () => {
		const dayCss = fs.readFileSync(
			path.resolve(process.cwd(), "src/styles/sections/day.css"),
			"utf8",
		);
		const timelineCss = fs.readFileSync(
			path.resolve(process.cwd(), "src/styles/sections/daily-notes-timeline.css"),
			"utf8",
		);

		expect(dayCss).not.toMatch(/\bcolumn-gap\s*:/);
		expect(dayCss).toMatch(
			/\.persian-calendar__days\s*\{[^}]*gap:\s*0\s+var\(--persian-calendar-gap-x-days\)/,
		);
		expect(timelineCss).not.toMatch(/\bclip-path\s*:/);
		expect(timelineCss).toMatch(
			/\.persian-calendar-timeline__announcement\s*\{[^}]*overflow:\s*hidden/,
		);
	});
});
