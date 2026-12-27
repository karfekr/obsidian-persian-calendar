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
		customInput: MockCustomInput | null;
		nonFileContext: boolean;
		addClass: (cls: string) => void;
		removeClass: (cls: string) => void;
		matches: (selector: string) => boolean;
		closest: (selector: string) => { getAttribute: (name: string) => string | null } | null;
		contains: (node: unknown) => boolean;
		querySelector: (selector: string) => unknown;
		querySelectorAll: (selector: string) => unknown[];
		createEl: (tag: string, opts?: { cls?: string; type?: string }) => MockButton;
	}

	function createMockField(options: {
		propertyType?: string;
		propertyKey?: string;
		nativeInput?: string | null;
		customInput?: boolean;
		nonFileContext?: boolean;
	}): MockField {
		const field: MockField = {
			propertyType: options.propertyType ?? "date",
			propertyKey: options.propertyKey ?? "due",
			isConnected: true,
			classes: new Set<string>(),
			buttons: [],
			nativeInput:
				options.nativeInput !== undefined && options.nativeInput !== null
					? {
							value: options.nativeInput,
							events: [],
							focus: vi.fn(),
							dispatchEvent(event: Event) {
								this.events.push(event);
								return true;
							},
						}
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
			addClass(cls) {
				this.classes.add(cls);
			},
			removeClass(cls) {
				this.classes.delete(cls);
			},
			matches(selector) {
				if (selector === '.metadata-property-value[data-property-type="date"]') {
					return this.propertyType === "date";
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
				if (selector === '.metadata-property-value[data-property-type="date"]') {
					return this.propertyType === "date" ? (this as never) : null;
				}
				return null;
			},
			contains(node) {
				return (
					node === this.nativeInput ||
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
				if (selector === ".date-input") {
					return this.customInput;
				}
				if (selector === 'input[type="date"], .date-input') {
					return this.nativeInput ?? this.customInput;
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
					if (selector === '.metadata-property-value[data-property-type="date"]') {
						return allFields().filter((field) => field.propertyType === "date");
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
});
