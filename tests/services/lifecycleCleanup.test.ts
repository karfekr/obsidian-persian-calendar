import { deferred } from "../helpers/deferred";
import type { App } from "obsidian";
import type * as Obsidian from "obsidian";
import NoteNavigation from "src/components/NoteNavigation";
import { MarkdownView, TFile } from "obsidian";
import DatePicker from "src/components/DatePicker";
import { registerDatePickerPropertyInjector } from "src/components/DatePicker/propertyInjector";
import { SocialLinks } from "src/components";
import createNoteModal from "src/components/ConfirmModal";
import { setLocal } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import CommandRegistry from "src/services/CommandRegistry";
import EventManager from "src/services/EventManager";
import LiveExpression from "src/services/LiveExpression";
import { afterEach, describe, expect, it, vi } from "vitest";

const { openedModals } = vi.hoisted(() => ({
	openedModals: [] as Array<{
		close: () => void;
		onOpen: () => void;
		onClose: () => void;
		contentEl: {
			createEl: ReturnType<typeof vi.fn>;
			createDiv: ReturnType<typeof vi.fn>;
		};
	}>,
}));

vi.mock("obsidian", async (importOriginal) => {
	const actual = await importOriginal<typeof Obsidian>();

	class ModalMock {
		contentEl = {
			replaceChildren: vi.fn(),
			createEl: vi.fn(() => ({})),
			createDiv: vi.fn(() => ({
				createEl: vi.fn(() => ({ onclick: undefined })),
			})),
		};
		modalEl = {
			classList: { add: vi.fn() },
			setAttribute: vi.fn(),
		};
		constructor(public app: App) {}
		open() {
			openedModals.push(this);
			this.onOpen();
		}
		close() {
			this.onClose();
		}
		onOpen() {}
		onClose() {}
	}

	return {
		...actual,
		Modal: ModalMock,
	};
});

afterEach(() => {
	openedModals.length = 0;
	setLocal("en");
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("Lifecycle ownership and cleanup hardening", () => {
	it("CommandRegistry.destroy removes registered commands and unsubscribes from locale changes", () => {
		const addCommand = vi.fn((cmd: { id: string }) => cmd);
		const removeCommand = vi.fn();
		const plugin = {
			addCommand,
			removeCommand,
			activateView: vi.fn(),
			noteNavigation: { toggle: vi.fn() },
			noteService: {},
			placeholder: {},
			app: { workspace: { getActiveFile: () => null } },
			setting: {},
		} as unknown as PersianCalendarPlugin;

		const registry = new CommandRegistry(plugin);
		registry.init();

		const registeredCount = addCommand.mock.calls.length;
		expect(registeredCount).toBeGreaterThan(0);

		registry.destroy();
		expect(removeCommand).toHaveBeenCalledTimes(registeredCount);

		addCommand.mockClear();
		setLocal("fa");
		expect(addCommand).not.toHaveBeenCalled();
	});

	it("EventManager.destroy cancels pending layout-ready and file creation placeholder timers", async () => {
		vi.useFakeTimers();
		vi.stubGlobal("window", globalThis);

		let layoutReadyCb: (() => void) | undefined;
		let createCb: ((file: TFile) => void) | undefined;
		const insertPersianDate = vi.fn(async () => {});

		const plugin = {
			app: {
				vault: {
					on: (event: string, cb: (file: TFile) => void) => {
						if (event === "create") createCb = cb;
						return {};
					},
				},
				workspace: {
					onLayoutReady: (cb: () => void) => {
						layoutReadyCb = cb;
					},
				},
				metadataCache: {
					on: () => ({}),
				},
			},
			registerEvent: vi.fn(),
			refreshCalendarViews: vi.fn(),
			noteNavigation: { refreshAll: vi.fn() },
			periodicLinks: { filesChanged: vi.fn() },
			vaultEventService: { isRelevantFile: () => false, refresh: vi.fn(async () => {}) },
			placeholder: { insertPersianDate },
		} as unknown as PersianCalendarPlugin;

		const manager = new EventManager(plugin);
		manager.registerEvents();

		layoutReadyCb?.();
		await vi.advanceTimersByTimeAsync(3000);

		const createdFile = Object.assign(new TFile(), {
			path: "Notes/New.md",
			basename: "New",
		});
		createCb?.(createdFile);
		manager.destroy();

		await vi.advanceTimersByTimeAsync(500);
		expect(insertPersianDate).not.toHaveBeenCalled();
	});

	it.each(["Proceed?", ""])(
		"ConfirmModal renders the supplied text and resolves to false on close (%s)",
		async (message) => {
			const promise = createNoteModal({} as App, { title: "Confirm", message });
			expect(openedModals).toHaveLength(1);
			const modal = openedModals[0];
			expect(modal.contentEl.createEl).toHaveBeenCalledWith("h2", { text: "Confirm" });
			expect(modal.contentEl.createEl).toHaveBeenCalledTimes(message ? 2 : 1);

			modal.close();
			await expect(promise).resolves.toBe(false);
		},
	);

	it("ConfirmModal uses identical button placement and preserves destructive styling when destructive is true", async () => {
		const createPromise = createNoteModal({} as App, {
			title: "Create daily note «1405-01-02»?",
			message: "",
			confirmText: "Create",
		});
		const createModal = openedModals[0];
		const createButtonsDiv = createModal.contentEl.createDiv.mock.results[0].value as {
			createEl: ReturnType<typeof vi.fn>;
		};
		expect(createButtonsDiv.createEl.mock.calls).toEqual([
			["button", { text: "Cancel", cls: "persian-calendar__cmodal-cancel" }],
			["button", { text: "Create", cls: "persian-calendar__cmodal-confirm" }],
		]);
		createModal.close();
		await expect(createPromise).resolves.toBe(false);

		const deletePromise = createNoteModal({} as App, {
			title: "Delete daily note «1405-01-02»?",
			message: "",
			confirmText: "Delete",
			destructive: true,
		});
		const deleteModal = openedModals[1];
		const deleteButtonsDiv = deleteModal.contentEl.createDiv.mock.results[0].value as {
			createEl: ReturnType<typeof vi.fn>;
		};
		expect(deleteButtonsDiv.createEl.mock.calls).toEqual([
			["button", { text: "Cancel", cls: "persian-calendar__cmodal-cancel" }],
			[
				"button",
				{
					text: "Delete",
					cls: [
						"persian-calendar__cmodal-confirm",
						"persian-calendar__cmodal-confirm--destructive",
						"mod-warning",
					],
				},
			],
		]);
		deleteModal.close();
		await expect(deletePromise).resolves.toBe(false);
	});

	it("LiveExpression handles deferred workspace views without containerEl during construction", () => {
		const win = Object.assign(new EventTarget(), {
			document: Object.assign(new EventTarget(), { visibilityState: "visible" }),
		});
		vi.stubGlobal("window", win);

		const plugin = {
			app: {
				workspace: {
					iterateAllLeaves: (visit: (leaf: unknown) => void) => {
						visit({ view: {} });
						visit({});
					},
					on: () => ({}),
					offref: vi.fn(),
				},
			},
		} as unknown as PersianCalendarPlugin;

		const liveExpression = new LiveExpression(plugin);
		expect(() => liveExpression.destroy()).not.toThrow();
	});

	it("SocialLinks cleans up its locale listeners when the registered cleanup runs", () => {
		const links: Array<{ title: string }> = [];
		const container = {
			createDiv: () => ({
				createEl: () => {
					const el = { title: "" };
					links.push(el);
					return el;
				},
			}),
		} as unknown as HTMLElement;

		let cleanup: (() => void) | undefined;
		SocialLinks(container, {
			registerCleanup: (fn) => {
				cleanup = fn;
			},
		});

		const initialTitle = links[0].title;
		setLocal("fa");
		const faTitle = links[0].title;
		expect(faTitle).not.toBe(initialTitle);

		cleanup?.();
		setLocal("en");
		expect(links[0].title).toBe(faTitle);
	});
});

it("owns initial and popout date controls across locale changes, close and re-enable", () => {
	function property() {
		const buttons: {
			onclick: unknown;
			title: string;
			remove: () => void;
			parentElement: unknown;
		}[] = [];
		const field = {
			addClass: vi.fn(),
			removeClass: vi.fn(),
			querySelector: (selector: string) => (selector.startsWith("input") ? {} : buttons[0]),
			createEl: () => {
				const button = {
					onclick: null,
					title: "",
					parentElement: field,
					remove: () => {
						buttons.pop();
					},
				};
				buttons.push(button);
				return button;
			},
		};
		return {
			buttons,
			document: {
				body: {
					querySelectorAll: (selector: string) =>
						selector.startsWith(".metadata") ? [field] : buttons,
				},
			},
		};
	}
	const main = property(),
		pop = property();
	vi.stubGlobal("window", main);
	const callbacks: MutationCallback[] = [];
	vi.stubGlobal(
		"MutationObserver",
		class {
			constructor(callback: MutationCallback) {
				callbacks.push(callback);
			}
			observe() {}
			disconnect() {}
		},
	);
	const events = new Map<string, (owner: unknown, win: unknown) => void>();
	const plugin = {
		app: {
			workspace: {
				on: (name: string, handler: never) => events.set(name, handler),
				iterateAllLeaves: vi.fn(),
			},
		},
		registerEvent: vi.fn(),
	} as unknown as PersianCalendarPlugin;
	const cleanup = registerDatePickerPropertyInjector(plugin);
	events.get("window-open")?.(null, pop);
	const first = main.buttons[0];
	const title = first.title;
	setLocal("fa");
	expect(first.title).not.toBe(title);
	expect(pop.buttons[0].title).toBe(first.title);
	const target = { closest: () => null };
	const detached = { nodeType: 1, isConnected: false, querySelectorAll: () => main.buttons };
	callbacks[0](
		[{ target, removedNodes: [detached], addedNodes: [] }] as unknown as MutationRecord[],
		{} as MutationObserver,
	);
	expect(first.onclick).toBeNull();
	expect(main.buttons).toHaveLength(0);
	const field = main.document.body.querySelectorAll(".metadata")[0];
	Object.assign(field, { isConnected: true });
	callbacks[0](
		[
			{ target: { closest: () => field }, removedNodes: [], addedNodes: [] },
		] as unknown as MutationRecord[],
		{} as MutationObserver,
	);
	expect(main.buttons).toHaveLength(1);
	events.get("window-close")?.(null, pop);
	expect(pop.buttons).toHaveLength(0);
	cleanup();
	expect(first.onclick).toBeNull();
	expect(main.buttons).toHaveLength(0);
	const stop = registerDatePickerPropertyInjector(plugin);
	expect(main.buttons).toHaveLength(1);
	stop();
});

it("refreshes mounted Today navigation only on a changed Tehran day and unsubscribes", () => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date("2025-03-20T20:29:00Z"));
	const root = { remove: vi.fn() };
	vi.stubGlobal("createDiv", () => root);
	vi.stubGlobal(
		"MutationObserver",
		class {
			observe() {}
			disconnect() {}
		},
	);
	const view = Object.assign(new MarkdownView({} as never), {
		file: new TFile(),
		getMode: () => "preview",
		contentEl: { querySelector: () => null },
		containerEl: { doc: { adoptNode: () => root } },
	});
	let tick = () => {};
	const off = vi.fn();
	const subscribe = vi.fn((_cadence: string, listener: () => void) => {
		tick = listener;
		return off;
	});
	const plugin = {
		app: { workspace: { getLeavesOfType: () => [{ view }] } },
		liveExpression: { subscribe },
		setting: {
			showInNoteNavigation: true,
			language: "en",
			weekCalculation: "jalali-first-week-start",
		},
		noteService: { owner: () => ({ info: { type: "daily", jy: 1403, jm: 12, jd: 30 } }) },
	} as unknown as PersianCalendarPlugin;
	const nav = new NoteNavigation(plugin);
	const render = vi
		.spyOn(
			nav as unknown as { render: (root: HTMLElement, model: { isCurrent: boolean }) => void },
			"render",
		)
		.mockImplementation(() => {});
	nav.refreshAll();
	tick();
	expect(render).toHaveBeenCalledOnce();
	expect(render.mock.calls[0][1].isCurrent).toBe(true);
	vi.setSystemTime(new Date("2025-03-20T20:31:00Z"));
	tick();
	expect(render.mock.calls[1][1].isCurrent).toBe(false);
	expect(subscribe).toHaveBeenCalledOnce();
	nav.destroy();
	expect(off).toHaveBeenCalledOnce();
});

describe("DatePicker property injection compatibility", () => {
	interface MockButton {
		cls: string;
		type: string;
		title: string;
		onclick: (() => void) | null;
		isConnected: boolean;
		parentElement: MockField | null;
		remove: () => void;
	}
	interface MockInput {
		value: string;
		events: Event[];
		focus: ReturnType<typeof vi.fn>;
		dispatchEvent: (event: Event) => boolean;
	}
	interface MockCustomInput {
		ownerDocument: { activeElement: unknown };
		events: Event[];
		contains: (node: unknown) => boolean;
		dispatchEvent: (event: Event) => boolean;
	}
	interface MockField {
		propertyType: string;
		propertyKey: string;
		isConnected: boolean;
		classes: Set<string>;
		buttons: MockButton[];
		nativeInput: MockInput | null;
		nativeDateTimeInput: MockInput | null;
		nativeTimeInput: MockInput | null;
		customInput: MockCustomInput | null;
		nonFileContext: boolean;
		getAttribute: (name: string) => string | null;
		addClass: (cls: string) => void;
		removeClass: (cls: string) => void;
		matches: (selector: string) => boolean;
		closest: (selector: string) => { getAttribute: (name: string) => string | null } | null;
		contains: (node: unknown) => boolean;
		querySelector: (selector: string) => unknown;
		querySelectorAll: (selector: string) => unknown[];
		createEl: (tag: string, opts?: { cls?: string; type?: string }) => MockButton;
	}

	const DATE_SELECTOR =
		'.metadata-property-value[data-property-type="date"], .metadata-property-value[data-property-type="datetime"]';
	const CONTROL_SELECTOR = 'input[type="date"], input[type="datetime-local"], .date-input';

	function createMockField(options: {
		propertyType?: string;
		propertyKey?: string;
		nativeInput?: string | null;
		nativeDateTimeInput?: string | null;
		nativeTimeInput?: string | null;
		customInput?: boolean;
		nonFileContext?: boolean;
	}): MockField {
		const createInput = (value: string): MockInput => ({
			value,
			events: [],
			focus: vi.fn(),
			dispatchEvent(event: Event) {
				this.events.push(event);
				return true;
			},
		});
		const field: MockField = {
			propertyType: options.propertyType ?? "date",
			propertyKey: options.propertyKey ?? "due",
			isConnected: true,
			classes: new Set<string>(),
			buttons: [],
			nativeInput:
				options.nativeInput !== undefined && options.nativeInput !== null
					? createInput(options.nativeInput)
					: null,
			nativeDateTimeInput:
				options.nativeDateTimeInput !== undefined && options.nativeDateTimeInput !== null
					? createInput(options.nativeDateTimeInput)
					: null,
			nativeTimeInput:
				options.nativeTimeInput !== undefined && options.nativeTimeInput !== null
					? createInput(options.nativeTimeInput)
					: null,
			customInput: options.customInput
				? {
						ownerDocument: { activeElement: null },
						events: [],
						contains: () => false,
						dispatchEvent(event: Event) {
							this.events.push(event);
							return true;
						},
					}
				: null,
			nonFileContext: options.nonFileContext ?? false,
			getAttribute(name) {
				return name === "data-property-type" ? this.propertyType : null;
			},
			addClass(cls) {
				this.classes.add(cls);
			},
			removeClass(cls) {
				this.classes.delete(cls);
			},
			matches(selector) {
				if (selector === DATE_SELECTOR) {
					return this.propertyType === "date" || this.propertyType === "datetime";
				}
				if (selector === '.metadata-property-value[data-property-type="date"]') {
					return this.propertyType === "date";
				}
				if (selector === '.metadata-property-value[data-property-type="datetime"]') {
					return this.propertyType === "datetime";
				}
				return false;
			},
			closest(selector) {
				if (selector.includes(".bases-metadata-value")) {
					return this.nonFileContext ? { getAttribute: () => null } : null;
				}
				if (selector === ".metadata-property") {
					return {
						getAttribute: (name) => (name === "data-property-key" ? this.propertyKey : null),
					};
				}
				if (selector === DATE_SELECTOR) {
					return this.propertyType === "date" || this.propertyType === "datetime" ? this : null;
				}
				return null;
			},
			contains(node) {
				return (
					node === this.nativeInput ||
					node === this.nativeDateTimeInput ||
					node === this.nativeTimeInput ||
					node === this.customInput ||
					this.buttons.includes(node as MockButton)
				);
			},
			querySelector(selector) {
				if (selector === "button.persian-calendar__datepicker-button") {
					return this.buttons[0] ?? null;
				}
				if (selector === 'input[type="date"]') {
					return this.nativeInput;
				}
				if (selector === 'input[type="datetime-local"]') {
					return this.nativeDateTimeInput;
				}
				if (selector === 'input[type="time"]') {
					return this.nativeTimeInput;
				}
				if (selector === ".date-input") {
					return this.customInput;
				}
				if (selector === CONTROL_SELECTOR) {
					return this.nativeInput ?? this.nativeDateTimeInput ?? this.customInput;
				}
				return null;
			},
			querySelectorAll(selector) {
				if (selector === "button.persian-calendar__datepicker-button") {
					return [...this.buttons];
				}
				return [];
			},
			createEl(_tag, opts) {
				const button: MockButton = {
					cls: opts?.cls ?? "",
					type: opts?.type ?? "",
					title: "",
					onclick: null,
					isConnected: true,
					parentElement: this,
					remove: () => {
						button.isConnected = false;
						button.parentElement = null;
						const index = this.buttons.indexOf(button);
						if (index !== -1) this.buttons.splice(index, 1);
					},
				};
				this.buttons.push(button);
				return button;
			},
		};
		return field;
	}

	function setupHost(
		leaves: Array<{ file: TFile; fields: MockField[] }>,
		frontmatters: Record<string, Record<string, unknown>> = {},
		options?: {
			processFrontMatter?: (
				file: TFile,
				updater: (fm: Record<string, unknown>) => void,
			) => Promise<void>;
		},
	) {
		const callbacks: MutationCallback[] = [];
		const observeSpy = vi.fn();
		const disconnectSpy = vi.fn();
		const metadataListeners = new Map<string, Set<(file: TFile) => void>>();
		const offref = vi.fn((ref: { event: string; cb: (file: TFile) => void }) => {
			metadataListeners.get(ref.event)?.delete(ref.cb);
		});
		vi.stubGlobal(
			"MutationObserver",
			class {
				constructor(callback: MutationCallback) {
					callbacks.push(callback);
				}
				observe = observeSpy;
				disconnect = disconnectSpy;
			},
		);
		const allFields = () => leaves.flatMap((leaf) => leaf.fields);
		const doc = {
			body: {
				querySelectorAll: (selector: string) => {
					if (selector === DATE_SELECTOR) {
						return allFields().filter(
							(field) => field.propertyType === "date" || field.propertyType === "datetime",
						);
					}
					if (selector === "button.persian-calendar__datepicker-button") {
						return allFields().flatMap((field) => [...field.buttons]);
					}
					return [];
				},
			},
		};
		vi.stubGlobal("window", { document: doc });
		vi.spyOn(DatePicker.prototype, "onOpen").mockImplementation(() => {});

		const processFrontMatter = vi.fn(
			options?.processFrontMatter ??
				(async (file: TFile, updater: (fm: Record<string, unknown>) => void) => {
					const fm = frontmatters[file.path] ?? {};
					frontmatters[file.path] = fm;
					updater(fm);
				}),
		);
		const plugin = {
			app: {
				workspace: {
					on: () => ({}),
					iterateAllLeaves: (cb: (leaf: unknown) => void) => {
						for (const entry of leaves) {
							cb({
								view: {
									file: entry.file,
									containerEl: {
										ownerDocument: doc,
										contains: (node: unknown) => entry.fields.includes(node as MockField),
									},
								},
							});
						}
					},
				},
				metadataCache: {
					on: (event: string, cb: (file: TFile) => void) => {
						let set = metadataListeners.get(event);
						if (!set) {
							set = new Set();
							metadataListeners.set(event, set);
						}
						set.add(cb);
						return { event, cb };
					},
					offref,
					getFileCache: (file: TFile) =>
						frontmatters[file.path] ? { frontmatter: frontmatters[file.path] } : null,
				},
				fileManager: { processFrontMatter },
			},
			setting: { language: "en" },
			registerEvent: vi.fn(),
		} as unknown as PersianCalendarPlugin;

		const emitMetadataChanged = (file: TFile) => {
			for (const cb of metadataListeners.get("changed") ?? []) cb(file);
		};

		return {
			callbacks,
			observeSpy,
			disconnectSpy,
			processFrontMatter,
			plugin,
			offref,
			emitMetadataChanged,
		};
	}

	it("injects into Obsidian 1.16+ desktop .date-input without native input and updates frontmatter preserving key case", async () => {
		const file = new TFile();
		file.path = "Notes/A.md";
		const populated = createMockField({ propertyKey: "StartDate", customInput: true });
		const empty = createMockField({ propertyKey: "dueDate", customInput: true });
		const frontmatters: Record<string, Record<string, unknown>> = {
			"Notes/A.md": { StartDate: "2026-12-27", dueDate: null },
		};
		const { plugin, observeSpy, processFrontMatter } = setupHost(
			[{ file, fields: [populated, empty] }],
			frontmatters,
		);

		const stop = registerDatePickerPropertyInjector(plugin);
		try {
			expect(observeSpy).toHaveBeenCalledWith(expect.anything(), {
				childList: true,
				subtree: true,
				attributes: true,
				attributeFilter: ["data-property-type"],
			});
			expect(populated.buttons).toHaveLength(1);
			expect(empty.buttons).toHaveLength(1);
			expect(populated.classes.has("persian-calendar__metadata-date")).toBe(true);
			expect(empty.classes.has("persian-calendar__metadata-date")).toBe(true);

			populated.buttons[0].onclick?.();
			const picker = openedModals.at(-1) as unknown as {
				currentJalali: { year: number; month: number; day: number };
				outputMode: string;
				onSelect: (val: string) => void;
			};
			expect(picker.outputMode).toBe("gregorian");
			expect(picker.currentJalali.year).toBe(1405);
			expect(picker.currentJalali.month).toBe(10);
			expect(picker.currentJalali.day).toBe(6);

			picker.onSelect("2026-12-31");
			await Promise.resolve();
			expect(processFrontMatter).toHaveBeenCalledTimes(1);
			expect(frontmatters["Notes/A.md"]).toEqual({ StartDate: "2026-12-31", dueDate: null });

			empty.buttons[0].onclick?.();
			const emptyPicker = openedModals.at(-1) as unknown as { onSelect: (val: string) => void };
			emptyPicker.onSelect("1405-02-31");
			await Promise.resolve();
			expect(frontmatters["Notes/A.md"].dueDate).toBe("1405-02-31");
		} finally {
			stop();
		}
	});

	it("updates native mobile .date-input.mod-native directly without duplicate processFrontMatter writes and falls back for Jalali-only dates", async () => {
		vi.stubGlobal("InputEvent", Event);
		const file = new TFile();
		file.path = "Notes/Mobile.md";
		const field = createMockField({
			propertyKey: "review",
			nativeInput: "2026-12-27",
			customInput: true,
		});
		const blurSpy = vi.fn();
		const activeDoc = { activeElement: null as unknown };
		Object.assign(field.nativeInput!, {
			ownerDocument: activeDoc,
			blur: blurSpy,
			focus: vi.fn(() => {
				activeDoc.activeElement = field.nativeInput;
			}),
		});
		const frontmatters: Record<string, Record<string, unknown>> = {
			"Notes/Mobile.md": { review: "2026-12-27", other: "keep" },
		};
		const { plugin, processFrontMatter, callbacks } = setupHost(
			[{ file, fields: [field] }],
			frontmatters,
		);

		const stop = registerDatePickerPropertyInjector(plugin);
		try {
			expect(field.buttons).toHaveLength(1);
			callbacks[0](
				[{ type: "childList", target: field, addedNodes: [], removedNodes: [] }] as never,
				{} as MutationObserver,
			);
			expect(field.buttons).toHaveLength(1);

			// Valid Gregorian date updates the native input synchronously with zero duplicate processFrontMatter write.
			field.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2027-01-01",
			);
			await Promise.resolve();
			expect(field.nativeInput!.value).toBe("2027-01-01");
			expect(field.nativeInput!.events.map((e) => e.type)).toEqual(["input", "change"]);
			expect(blurSpy).toHaveBeenCalledTimes(1);
			expect(processFrontMatter).not.toHaveBeenCalled();

			// Simulate HTML5 <input type="date"> rejecting a Jalali-only date ("1405-02-31").
			let storedVal = "2027-01-01";
			Object.defineProperty(field.nativeInput!, "value", {
				get: () => storedVal,
				set: (v: string) => {
					storedVal = v === "1405-02-31" ? "" : v;
				},
				configurable: true,
			});
			field.nativeInput!.events.length = 0;
			blurSpy.mockClear();

			field.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"1405-02-31",
			);
			await Promise.resolve();
			expect(storedVal).toBe("2027-01-01");
			expect(field.nativeInput!.events).toHaveLength(0);
			expect(blurSpy).not.toHaveBeenCalled();
			expect(processFrontMatter).toHaveBeenCalledTimes(1);
			expect(frontmatters["Notes/Mobile.md"]).toEqual({
				review: "1405-02-31",
				other: "keep",
			});
		} finally {
			stop();
		}
	});

	it("serializes repeated .date-input writes, skips superseded values, preserves key casing on empty keys, and serves pending reads before metadataCache refreshes", async () => {
		const file = new TFile();
		file.path = "Notes/Repeated.md";
		const startField = createMockField({ propertyKey: "StartDate", customInput: true });
		const endField = createMockField({ propertyKey: "EndDate", customInput: true });
		// StartDate exists (populated), EndDate is missing from frontmatter (empty/unwritten).
		const frontmatters: Record<string, Record<string, unknown>> = {
			"Notes/Repeated.md": { StartDate: "2026-12-20", keepMe: true },
		};
		const firstWrite = deferred<void>();
		const calls: Array<{ keySnapshot: Record<string, unknown> }> = [];
		const { plugin, processFrontMatter, offref, emitMetadataChanged } = setupHost(
			[{ file, fields: [startField, endField] }],
			frontmatters,
			{
				processFrontMatter: async (targetFile, updater) => {
					if (calls.length === 0) await firstWrite.promise;
					const fm = frontmatters[targetFile.path];
					updater(fm);
					calls.push({ keySnapshot: { ...fm } });
				},
			},
		);

		const stop = registerDatePickerPropertyInjector(plugin);
		try {
			// Rapid repeated selections on StartDate + a selection on EndDate while write 1 is paused.
			startField.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2026-12-21",
			);
			startField.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2026-12-22",
			);
			startField.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"1405-02-31",
			);
			endField.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2027-01-15",
			);

			// Reopening before metadataCache refreshes reads the latest pending value, not the stale cache.
			startField.buttons[0].onclick?.();
			const reopened = openedModals.at(-1) as unknown as {
				outputMode: string;
				currentJalali: { year: number; month: number; day: number };
			};
			expect(reopened.outputMode).toBe("jalali");
			expect(reopened.currentJalali).toMatchObject({ year: 1405, month: 2, day: 31 });

			// Only write 1 is in flight (serialized per file).
			expect(processFrontMatter).toHaveBeenCalledTimes(1);
			firstWrite.resolve();
			await vi.waitFor(() => {
				expect(calls).toHaveLength(3);
			});

			// Write 1 skipped mutating StartDate because it was superseded by "1405-02-31";
			// stale "2026-12-22" was never sent; "1405-02-31" and EndDate both landed cleanly.
			expect(processFrontMatter).toHaveBeenCalledTimes(3);
			expect(calls[0].keySnapshot).toEqual({ StartDate: "2026-12-20", keepMe: true });
			expect(frontmatters["Notes/Repeated.md"]).toEqual({
				StartDate: "1405-02-31",
				EndDate: "2027-01-15",
				keepMe: true,
			});

			// Once metadataCache emits changed, pending entries clear and external updates take effect.
			emitMetadataChanged(file);
			frontmatters["Notes/Repeated.md"].StartDate = "2026-12-27";
			startField.buttons[0].onclick?.();
			const afterCache = openedModals.at(-1) as unknown as {
				outputMode: string;
				currentJalali: { year: number; month: number; day: number };
			};
			expect(afterCache.outputMode).toBe("gregorian");
			expect(afterCache.currentJalali).toMatchObject({ year: 1405, month: 10, day: 6 });

			// Failed write clears pending value instead of masking persisted data.
			processFrontMatter.mockRejectedValueOnce(new Error("write failed"));
			startField.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2028-05-05",
			);
			await vi.waitFor(() => {
				expect(processFrontMatter).toHaveBeenCalledTimes(4);
			});
			await Promise.resolve();
			startField.buttons[0].onclick?.();
			const afterFail = openedModals.at(-1) as unknown as {
				outputMode: string;
				currentJalali: { year: number; month: number; day: number };
			};
			expect(afterFail.outputMode).toBe("gregorian");
			expect(afterFail.currentJalali).toMatchObject({ year: 1405, month: 10, day: 6 });
		} finally {
			stop();
			expect(offref).toHaveBeenCalledTimes(1);
		}
	});

	it("falls back to DOM paste/focusout for non-file .date-input and input/change/blur for legacy native inputs", () => {
		class FakeDataTransfer {
			data = new Map<string, string>();
			setData(type: string, value: string) {
				this.data.set(type, value);
			}
			getData(type: string) {
				return this.data.get(type) ?? "";
			}
		}
		class FakeClipboardEvent extends Event {
			clipboardData: FakeDataTransfer | undefined;
			constructor(type: string, init?: EventInit & { clipboardData?: FakeDataTransfer }) {
				super(type, init);
				this.clipboardData = init?.clipboardData;
			}
		}
		vi.stubGlobal("DataTransfer", FakeDataTransfer);
		vi.stubGlobal("ClipboardEvent", FakeClipboardEvent);
		vi.stubGlobal("InputEvent", Event);

		const baseFile = new TFile();
		baseFile.path = "Views/Items.base";
		const basesCustomField = createMockField({
			propertyKey: "date",
			customInput: true,
			nonFileContext: true,
		});
		const legacyNonFileField = createMockField({
			propertyKey: "date",
			nativeInput: "",
			nonFileContext: true,
		});
		const { plugin, processFrontMatter } = setupHost([
			{ file: baseFile, fields: [basesCustomField, legacyNonFileField] },
		]);

		const stop = registerDatePickerPropertyInjector(plugin);
		try {
			basesCustomField.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2026-12-30",
			);
			expect(processFrontMatter).not.toHaveBeenCalled();
			const customEvents = basesCustomField.customInput!.events;
			expect(customEvents.map((e) => e.type)).toEqual(["paste", "focusout"]);
			expect((customEvents[0] as FakeClipboardEvent).clipboardData?.getData("text/plain")).toBe(
				"2026-12-30",
			);

			legacyNonFileField.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2026-12-31",
			);
			expect(legacyNonFileField.nativeInput!.value).toBe("2026-12-31");
			expect(legacyNonFileField.nativeInput!.events.map((e) => e.type)).toEqual([
				"input",
				"change",
				"blur",
			]);
		} finally {
			stop();
		}
	});

	it("handles property type changes, direct button removal, and guards against stale writes across panes", async () => {
		const fileA = new TFile();
		fileA.path = "Notes/A.md";
		const fileB = new TFile();
		fileB.path = "Notes/B.md";
		const fieldA = createMockField({
			propertyType: "text",
			propertyKey: "alpha",
			customInput: true,
		});
		const fieldB = createMockField({
			propertyType: "date",
			propertyKey: "beta",
			customInput: true,
		});
		const frontmatters: Record<string, Record<string, unknown>> = {
			"Notes/A.md": { alpha: "2026-12-27" },
			"Notes/B.md": { beta: "2026-12-20" },
		};
		const { plugin, callbacks, processFrontMatter } = setupHost(
			[
				{ file: fileA, fields: [fieldA] },
				{ file: fileB, fields: [fieldB] },
			],
			frontmatters,
		);

		const stop = registerDatePickerPropertyInjector(plugin);
		try {
			expect(fieldA.buttons).toHaveLength(0);
			expect(fieldB.buttons).toHaveLength(1);

			// Change property A from text -> date via attribute mutation
			fieldA.propertyType = "date";
			callbacks[0](
				[{ type: "attributes", target: fieldA, addedNodes: [], removedNodes: [] }] as never,
				{} as MutationObserver,
			);
			expect(fieldA.buttons).toHaveLength(1);

			// Direct button removal (as in Obsidian's valueEl.empty()) clears onclick
			const buttonA = fieldA.buttons[0];
			buttonA.isConnected = false;
			const detachedButton = {
				onclick: buttonA.onclick,
				isConnected: false,
				nodeType: 1,
				parentElement: null,
				matches: (selector: string) => selector === "button.persian-calendar__datepicker-button",
				querySelectorAll: () => [],
				remove: vi.fn(),
			};
			callbacks[0](
				[
					{
						type: "childList",
						target: fieldA,
						addedNodes: [],
						removedNodes: [detachedButton],
					},
				] as never,
				{} as MutationObserver,
			);
			expect(detachedButton.onclick).toBeNull();

			// Change property A from date -> text cleans up button and marker
			fieldA.propertyType = "text";
			callbacks[0](
				[{ type: "attributes", target: fieldA, addedNodes: [], removedNodes: [] }] as never,
				{} as MutationObserver,
			);
			expect(fieldA.buttons).toHaveLength(0);
			expect(fieldA.classes.has("persian-calendar__metadata-date")).toBe(false);

			// Stale write guard: property key changes while picker is open
			fieldB.buttons[0].onclick?.();
			const pickerB = openedModals.at(-1) as unknown as { onSelect: (val: string) => void };
			fieldB.propertyKey = "renamed";
			pickerB.onSelect("2027-02-02");
			await Promise.resolve();
			expect(processFrontMatter).not.toHaveBeenCalled();

			// Restoring the key targets fileB specifically (not fileA)
			fieldB.propertyKey = "beta";
			fieldB.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2027-02-03",
			);
			await Promise.resolve();
			expect(processFrontMatter).toHaveBeenCalledTimes(1);
			expect(frontmatters["Notes/B.md"].beta).toBe("2027-02-03");
			expect(frontmatters["Notes/A.md"].alpha).toBe("2026-12-27");
		} finally {
			stop();
		}
	});

	it("injects into datetime .date-input fields, preserves time/seconds/timezone across Jalali and Gregorian modes, and keeps empty values date-only", async () => {
		const file = new TFile();
		file.path = "Notes/DateTime.md";
		const localField = createMockField({
			propertyType: "datetime",
			propertyKey: "CreatedAt",
			customInput: true,
		});
		const tzField = createMockField({
			propertyType: "datetime",
			propertyKey: "scheduled",
			customInput: true,
		});
		const jalaliField = createMockField({
			propertyType: "datetime",
			propertyKey: "reminder",
			customInput: true,
		});
		const emptyField = createMockField({
			propertyType: "datetime",
			propertyKey: "emptyTime",
			customInput: true,
		});
		const frontmatters: Record<string, Record<string, unknown>> = {
			"Notes/DateTime.md": {
				CreatedAt: "2026-12-27T14:35:22",
				scheduled: "2026-12-27T00:15:30.250+03:30",
				reminder: "1405-10-06T09:05:45",
				emptyTime: null,
			},
		};
		const { plugin, processFrontMatter } = setupHost(
			[{ file, fields: [localField, tzField, jalaliField, emptyField] }],
			frontmatters,
		);

		const stop = registerDatePickerPropertyInjector(plugin);
		try {
			expect(localField.buttons).toHaveLength(1);
			expect(tzField.buttons).toHaveLength(1);
			expect(jalaliField.buttons).toHaveLength(1);
			expect(emptyField.buttons).toHaveLength(1);
			expect(localField.classes.has("persian-calendar__metadata-date")).toBe(true);

			// Gregorian datetime with seconds
			localField.buttons[0].onclick?.();
			const localPicker = openedModals.at(-1) as unknown as {
				outputMode: string;
				currentJalali: { year: number; month: number; day: number };
				onSelect: (val: string) => void;
			};
			expect(localPicker.outputMode).toBe("gregorian");
			expect(localPicker.currentJalali).toMatchObject({ year: 1405, month: 10, day: 6 });
			localPicker.onSelect("2026-12-31");
			await vi.waitFor(() => {
				expect(frontmatters["Notes/DateTime.md"].CreatedAt).toBe("2026-12-31T14:35:22");
			});

			// Timezone-aware datetime with fractional seconds (no day shift, exact suffix preserved)
			tzField.buttons[0].onclick?.();
			const tzPicker = openedModals.at(-1) as unknown as {
				outputMode: string;
				currentJalali: { year: number; month: number; day: number };
				onSelect: (val: string) => void;
			};
			expect(tzPicker.outputMode).toBe("gregorian");
			expect(tzPicker.currentJalali).toMatchObject({ year: 1405, month: 10, day: 6 });
			tzPicker.onSelect("2027-01-02");
			await vi.waitFor(() => {
				expect(frontmatters["Notes/DateTime.md"].scheduled).toBe("2027-01-02T00:15:30.250+03:30");
			});

			// Jalali output mode preserves time and seconds
			jalaliField.buttons[0].onclick?.();
			const jalaliPicker = openedModals.at(-1) as unknown as {
				outputMode: string;
				currentJalali: { year: number; month: number; day: number };
				onSelect: (val: string) => void;
			};
			expect(jalaliPicker.outputMode).toBe("jalali");
			expect(jalaliPicker.currentJalali).toMatchObject({ year: 1405, month: 10, day: 6 });
			jalaliPicker.onSelect("1405-02-31");
			await vi.waitFor(() => {
				expect(frontmatters["Notes/DateTime.md"].reminder).toBe("1405-02-31T09:05:45");
			});

			// Empty datetime leaves time uninitialized (no custom time default)
			emptyField.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2026-12-29",
			);
			await vi.waitFor(() => {
				expect(frontmatters["Notes/DateTime.md"].emptyTime).toBe("2026-12-29");
			});

			expect(processFrontMatter).toHaveBeenCalledTimes(4);
		} finally {
			stop();
		}
	});

	it("updates native datetime-local inputs directly and falls back to frontmatter for Jalali dates, timezone offsets, stripped seconds, and empty inputs", async () => {
		vi.stubGlobal("InputEvent", Event);
		const file = new TFile();
		file.path = "Notes/NativeDateTime.md";
		const field = createMockField({
			propertyType: "datetime",
			propertyKey: "meeting",
			nativeDateTimeInput: "2026-12-27T14:35:22",
			customInput: true,
		});
		const blurSpy = vi.fn();
		const activeDoc = { activeElement: null as unknown };
		Object.assign(field.nativeDateTimeInput!, {
			ownerDocument: activeDoc,
			blur: blurSpy,
			focus: vi.fn(() => {
				activeDoc.activeElement = field.nativeDateTimeInput;
			}),
		});
		const frontmatters: Record<string, Record<string, unknown>> = {
			"Notes/NativeDateTime.md": { meeting: "2026-12-27T14:35:22" },
		};
		const { plugin, processFrontMatter } = setupHost([{ file, fields: [field] }], frontmatters);

		const stop = registerDatePickerPropertyInjector(plugin);
		try {
			// Direct native update when browser accepts exact Gregorian datetime string
			field.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2027-01-01",
			);
			await Promise.resolve();
			expect(field.nativeDateTimeInput!.value).toBe("2027-01-01T14:35:22");
			expect(field.nativeDateTimeInput!.events.map((e) => e.type)).toEqual(["input", "change"]);
			expect(blurSpy).toHaveBeenCalledTimes(1);
			expect(processFrontMatter).not.toHaveBeenCalled();

			// Native time edit keeps the selected date unchanged and is picked up on next selection
			field.nativeDateTimeInput!.value = "2027-01-01T16:45:09";
			frontmatters["Notes/NativeDateTime.md"].meeting = "2027-01-01T16:45:09";
			field.nativeDateTimeInput!.events.length = 0;
			blurSpy.mockClear();

			field.buttons[0].onclick?.();
			const afterTimeEdit = openedModals.at(-1) as unknown as {
				currentJalali: { year: number; month: number; day: number };
				onSelect: (val: string) => void;
			};
			expect(afterTimeEdit.currentJalali).toMatchObject({ year: 1405, month: 10, day: 11 });
			afterTimeEdit.onSelect("2027-01-05");
			await Promise.resolve();
			expect(field.nativeDateTimeInput!.value).toBe("2027-01-05T16:45:09");
			expect(processFrontMatter).not.toHaveBeenCalled();

			// Native minute-precision input truncates seconds & timezone; frontmatter suffix is preserved via fallback
			frontmatters["Notes/NativeDateTime.md"].meeting = "2027-01-05T16:45:09+03:30";
			let storedVal = "2027-01-05T16:45";
			Object.defineProperty(field.nativeDateTimeInput!, "value", {
				get: () => storedVal,
				set: (v: string) => {
					storedVal = v.includes("+") || v.startsWith("1405-") || v === "2027-01-09" ? "" : v;
				},
				configurable: true,
			});
			field.nativeDateTimeInput!.events.length = 0;
			blurSpy.mockClear();

			field.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2027-01-06",
			);
			await vi.waitFor(() => {
				expect(frontmatters["Notes/NativeDateTime.md"].meeting).toBe("2027-01-06T16:45:09+03:30");
			});
			expect(storedVal).toBe("2027-01-05T16:45");
			expect(field.nativeDateTimeInput!.events).toHaveLength(0);

			// Jalali-only datetime falls back to processFrontMatter preserving seconds & timezone
			field.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"1405-02-31",
			);
			await vi.waitFor(() => {
				expect(frontmatters["Notes/NativeDateTime.md"].meeting).toBe("1405-02-31T16:45:09+03:30");
			});

			// Empty datetime-local rejects bare date; falls back to frontmatter without inventing a time
			storedVal = "";
			frontmatters["Notes/NativeDateTime.md"].meeting = null;
			field.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2027-01-09",
			);
			await vi.waitFor(() => {
				expect(frontmatters["Notes/NativeDateTime.md"].meeting).toBe("2027-01-09");
			});
			expect(storedVal).toBe("");
			expect(processFrontMatter).toHaveBeenCalledTimes(3);
		} finally {
			stop();
		}
	});

	it("preserves concurrent native time edits when a queued datetime frontmatter write executes", async () => {
		const file = new TFile();
		file.path = "Notes/Concurrent.md";
		const field = createMockField({
			propertyType: "datetime",
			propertyKey: "updated",
			customInput: true,
		});
		const frontmatters: Record<string, Record<string, unknown>> = {
			"Notes/Concurrent.md": { updated: "2026-12-27T14:35:22" },
		};
		const gate = deferred<void>();
		let callCount = 0;
		const { plugin } = setupHost([{ file, fields: [field] }], frontmatters, {
			processFrontMatter: async (targetFile, updater) => {
				callCount += 1;
				if (callCount === 1) await gate.promise;
				updater(frontmatters[targetFile.path]);
			},
		});

		const stop = registerDatePickerPropertyInjector(plugin);
		try {
			field.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2026-12-31",
			);

			// Simulate native time edit arriving before the queued write executes
			frontmatters["Notes/Concurrent.md"].updated = "2026-12-27T19:20:45";
			gate.resolve();

			await vi.waitFor(() => {
				expect(frontmatters["Notes/Concurrent.md"].updated).toBe("2026-12-31T19:20:45");
			});
		} finally {
			stop();
		}
	});

	it("updates only the date input for split date+time controls and switches cleanly between date, datetime, and text", async () => {
		vi.stubGlobal("InputEvent", Event);
		const file = new TFile();
		file.path = "Notes/Switch.md";
		const splitField = createMockField({
			propertyType: "datetime",
			propertyKey: "splitEvent",
			nativeInput: "2026-12-27",
			nativeTimeInput: "13:45:10",
		});
		const switchField = createMockField({
			propertyType: "date",
			propertyKey: "event",
			customInput: true,
		});
		const frontmatters: Record<string, Record<string, unknown>> = {
			"Notes/Switch.md": {
				splitEvent: "2026-12-27T13:45:10",
				event: "2026-12-27",
			},
		};
		const { plugin, callbacks, processFrontMatter } = setupHost(
			[{ file, fields: [splitField, switchField] }],
			frontmatters,
		);

		const stop = registerDatePickerPropertyInjector(plugin);
		try {
			// Split date+time: updates only input[type="date"], leaves input[type="time"] untouched
			splitField.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2026-12-30",
			);
			await Promise.resolve();
			expect(splitField.nativeInput!.value).toBe("2026-12-30");
			expect(splitField.nativeTimeInput!.value).toBe("13:45:10");
			expect(splitField.nativeTimeInput!.events).toHaveLength(0);
			expect(processFrontMatter).not.toHaveBeenCalled();

			// Switch date -> datetime with existing time in frontmatter
			switchField.propertyType = "datetime";
			frontmatters["Notes/Switch.md"].event = "2026-12-27T08:30:00";
			callbacks[0](
				[{ type: "attributes", target: switchField, addedNodes: [], removedNodes: [] }] as never,
				{} as MutationObserver,
			);
			expect(switchField.buttons).toHaveLength(1);
			switchField.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2026-12-31",
			);
			await vi.waitFor(() => {
				expect(frontmatters["Notes/Switch.md"].event).toBe("2026-12-31T08:30:00");
			});

			// Switch datetime -> date writes date-only value
			switchField.propertyType = "date";
			callbacks[0](
				[{ type: "attributes", target: switchField, addedNodes: [], removedNodes: [] }] as never,
				{} as MutationObserver,
			);
			expect(switchField.buttons).toHaveLength(1);
			switchField.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2027-01-03",
			);
			await vi.waitFor(() => {
				expect(frontmatters["Notes/Switch.md"].event).toBe("2027-01-03");
			});

			// Switch date -> datetime -> text cleans up button and marker
			switchField.propertyType = "datetime";
			callbacks[0](
				[{ type: "attributes", target: switchField, addedNodes: [], removedNodes: [] }] as never,
				{} as MutationObserver,
			);
			expect(switchField.buttons).toHaveLength(1);
			switchField.propertyType = "text";
			callbacks[0](
				[{ type: "attributes", target: switchField, addedNodes: [], removedNodes: [] }] as never,
				{} as MutationObserver,
			);
			expect(switchField.buttons).toHaveLength(0);
			expect(switchField.classes.has("persian-calendar__metadata-date")).toBe(false);
		} finally {
			stop();
		}
	});

	it("preserves time in non-file native datetime-local inputs and leaves empty non-file datetime-local inputs uninitialized", () => {
		vi.stubGlobal("InputEvent", Event);
		const baseFile = new TFile();
		baseFile.path = "Views/Items.base";
		const populated = createMockField({
			propertyType: "datetime",
			propertyKey: "when",
			nativeDateTimeInput: "2026-12-27T11:22:33",
			nonFileContext: true,
		});
		const empty = createMockField({
			propertyType: "datetime",
			propertyKey: "whenEmpty",
			nativeDateTimeInput: "",
			nonFileContext: true,
		});
		let emptyVal = "";
		Object.defineProperty(empty.nativeDateTimeInput!, "value", {
			get: () => emptyVal,
			set: (v: string) => {
				emptyVal = v === "2026-12-30" ? "" : v;
			},
			configurable: true,
		});
		const { plugin, processFrontMatter } = setupHost([
			{ file: baseFile, fields: [populated, empty] },
		]);

		const stop = registerDatePickerPropertyInjector(plugin);
		try {
			populated.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2026-12-30",
			);
			expect(populated.nativeDateTimeInput!.value).toBe("2026-12-30T11:22:33");
			expect(populated.nativeDateTimeInput!.events.map((e) => e.type)).toEqual([
				"input",
				"change",
				"blur",
			]);

			empty.buttons[0].onclick?.();
			(openedModals.at(-1) as unknown as { onSelect: (val: string) => void }).onSelect(
				"2026-12-30",
			);
			expect(emptyVal).toBe("");
			expect(empty.nativeDateTimeInput!.events).toHaveLength(0);
			expect(processFrontMatter).not.toHaveBeenCalled();
		} finally {
			stop();
		}
	});
});
