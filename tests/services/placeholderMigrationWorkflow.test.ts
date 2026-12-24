import type { App, PluginManifest } from "obsidian";
import type * as Obsidian from "obsidian";
import { TFile } from "obsidian";
import { setAdapter } from "persian-holidays";
import { DEFAULT_SETTING } from "src/constants";
import { setLocal } from "src/languages";
import PersianCalendarPlugin from "src/main";
import NoteService from "src/services/NoteService";
import Placeholder from "src/services/Placeholder";
import {
	analyzeLegacyPlaceholdersInContent,
	executeVaultLegacyPlaceholderMigration,
	getLegacyPlaceholderMigrationMap,
	getRepresentativeMigrationExamples,
	migrateLegacyPlaceholdersInContent,
	scanVaultLegacyPlaceholders,
} from "src/services/Placeholder/migration";
import type { TSetting } from "src/types";
import { setDefaultEventAdapter } from "src/utils/eventUtils/eventAdapter";
import { vi } from "vitest";

type MockNode = {
	tag: string;
	text: string;
	attrs: Record<string, string>;
	classes: Set<string>;
	children: MockNode[];
	checked?: boolean;
	listeners: Record<string, Array<() => void>>;
	max?: number;
	value?: number;
	textContent: string;
	onclick?: () => void;
	addEventListener: (event: string, cb: () => void) => void;
	empty: () => void;
	replaceChildren: (...nodes: MockNode[]) => void;
	appendChild: (child: MockNode) => MockNode;
	classList: { add: (...cls: string[]) => void };
	addClass: (...cls: string[]) => void;
	setAttr: (k: string, v: string) => void;
	setAttribute: (k: string, v: string) => void;
	createEl: (
		tag: string,
		opts?: {
			cls?: string | string[];
			text?: string;
			type?: string;
			attr?: Record<string, string>;
		},
	) => MockNode;
	createDiv: (opts?: {
		cls?: string | string[];
		text?: string;
		attr?: Record<string, string>;
	}) => MockNode;
	createSpan: (opts?: {
		cls?: string | string[];
		text?: string;
		attr?: Record<string, string>;
	}) => MockNode;
};

function findNode(root: MockNode, predicate: (node: MockNode) => boolean): MockNode | null {
	if (predicate(root)) return root;
	for (const child of root.children) {
		const found = findNode(child, predicate);
		if (found) return found;
	}
	return null;
}

function setModalDismissCheckbox(modalContent: MockNode, checked: boolean): MockNode {
	const checkbox = findNode(modalContent, (n) => n.tag === "input" && n.attrs.type === "checkbox");
	if (!checkbox) {
		throw new Error("Expected dismissal checkbox in modal");
	}
	checkbox.checked = checked;
	for (const cb of checkbox.listeners.change ?? []) {
		cb();
	}
	return checkbox;
}

function makeMockNode(tag = "div", text = ""): MockNode {
	const node: MockNode = {
		tag,
		text,
		attrs: {},
		classes: new Set(),
		children: [],
		listeners: {},
		get textContent() {
			return node.text;
		},
		set textContent(val: string) {
			node.text = val;
		},
		addEventListener(event: string, cb: () => void) {
			node.listeners[event] ??= [];
			node.listeners[event].push(cb);
		},
		empty() {
			node.children = [];
			node.text = "";
			const activeModal = openedModals.at(-1)?.instance;
			if (activeModal && activeModal.contentEl === node) {
				activeModal.buttons.length = 0;
			}
		},
		replaceChildren(...nodes: MockNode[]) {
			node.empty();
			for (const child of nodes) {
				node.appendChild(child);
			}
		},
		appendChild(child: MockNode) {
			node.children.push(child);
			return child;
		},
		classList: {
			add(...cls: string[]) {
				node.addClass(...cls);
			},
		},
		addClass(...cls: string[]) {
			for (const c of cls) node.classes.add(c);
		},
		setAttr(k: string, v: string) {
			node.attrs[k] = v;
		},
		setAttribute(k: string, v: string) {
			node.setAttr(k, v);
		},
		createEl(childTag, opts) {
			const child = makeMockNode(childTag, opts?.text ?? "");
			if (opts?.type) {
				child.attrs.type = opts.type;
			}
			if (opts?.cls) {
				const list = Array.isArray(opts.cls) ? opts.cls : [opts.cls];
				child.addClass(...list);
			}
			if (opts?.attr) {
				Object.assign(child.attrs, opts.attr);
			}
			node.children.push(child);
			return child;
		},
		createDiv(opts) {
			return node.createEl("div", opts);
		},
		createSpan(opts) {
			return node.createEl("span", opts);
		},
	};
	return node;
}

const openedModals: Array<{
	instance: {
		title?: string;
		buttons: Array<{ text: string; isCta: boolean; disabled: boolean; click: () => void }>;
		close: () => void;
		contentEl: MockNode;
		modalEl: MockNode;
	};
}> = [];

vi.mock("obsidian", async (importOriginal) => {
	const actual = await importOriginal<typeof Obsidian>();

	class ModalMock {
		app: unknown;
		contentEl = makeMockNode("div");
		modalEl = makeMockNode("div");
		title = "";
		buttons: Array<{ text: string; isCta: boolean; disabled: boolean; click: () => void }> = [];

		constructor(app: unknown) {
			this.app = app;
		}
		setTitle(title: string) {
			this.title = title;
		}
		open() {
			openedModals.push({ instance: this });
			this.onOpen();
		}
		close() {
			this.onClose();
		}
		onOpen() {}
		onClose() {}
	}

	class SettingMock {
		constructor(private readonly containerEl: MockNode) {}
		setName() {
			return this;
		}
		setDesc() {
			return this;
		}
		addDropdown(
			cb: (dropdown: {
				addOption: (k: string, v: string) => unknown;
				setValue: (v: string) => unknown;
				onChange: (fn: (v: string) => void) => unknown;
			}) => void,
		) {
			const dropdown = {
				addOption: () => dropdown,
				setValue: () => dropdown,
				onChange: () => dropdown,
			};
			cb(dropdown);
			return this;
		}
		addButton(
			cb: (btn: {
				setButtonText: (t: string) => unknown;
				setCta: () => unknown;
				setDisabled: (d: boolean) => unknown;
				onClick: (fn: () => void) => unknown;
			}) => void,
		) {
			const record = { text: "", isCta: false, disabled: false, click: () => {} };
			const btn = {
				setButtonText: (text: string) => {
					record.text = text;
					return btn;
				},
				setCta: () => {
					record.isCta = true;
					return btn;
				},
				setDisabled: (disabled: boolean) => {
					record.disabled = disabled;
					return btn;
				},
				onClick: (fn: () => void) => {
					record.click = fn;
					return btn;
				},
			};
			cb(btn);
			const activeModal = openedModals.at(-1)?.instance;
			if (activeModal && this.containerEl === activeModal.contentEl) {
				activeModal.buttons.push(record);
			}
			return this;
		}
	}

	class PluginSettingTabMock {
		app: unknown;
		plugin: unknown;
		containerEl = makeMockNode("div");
		constructor(app: unknown, plugin: unknown) {
			this.app = app;
			this.plugin = plugin;
		}
		update() {}
	}

	class PluginMock {
		app: unknown;
		manifest: unknown;
		private cleanups: Array<() => void> = [];
		constructor(app: unknown, manifest: unknown) {
			this.app = app;
			this.manifest = manifest;
		}
		async onload() {}
		onunload() {
			for (const cleanup of this.cleanups) cleanup();
			this.cleanups = [];
		}
		register(cb: () => void) {
			this.cleanups.push(cb);
		}
		registerEvent() {}
		registerView() {}
		registerEditorSuggest() {}
		registerMarkdownPostProcessor() {}
		registerMarkdownCodeBlockProcessor() {}
		registerEditorExtension() {}
		addSettingTab() {}
		addCommand() {}
		addRibbonIcon() {
			return makeMockNode();
		}
		async loadData() {
			return null;
		}
		async saveData() {}
	}

	return {
		...actual,
		Modal: ModalMock,
		Setting: SettingMock,
		Plugin: PluginMock,
		PluginSettingTab: PluginSettingTabMock,
	};
});

function createMockTFile(path: string, basename?: string): TFile {
	const resolvedBasename =
		basename ??
		path
			.split("/")
			.pop()
			?.replace(/\.[^/.]+$/, "") ??
		"";
	return Object.assign(new TFile(), { path, basename: resolvedBasename });
}

function createVaultHarness(initialFiles: Record<string, string>) {
	const files = new Map<string, string>(Object.entries(initialFiles));
	const tFiles = new Map<string, TFile>();

	for (const path of files.keys()) {
		tFiles.set(path, createMockTFile(path));
	}

	const cachedReadSpy = vi.fn(async (file: TFile) => {
		const content = files.get(file.path);
		if (content === undefined) {
			throw new Error(`File not found: ${file.path}`);
		}
		return content;
	});

	const processSpy = vi.fn(async (file: TFile, fn: (data: string) => string) => {
		const current = files.get(file.path);
		if (current === undefined) {
			throw new Error(`Missing file during process: ${file.path}`);
		}
		const next = fn(current);
		if (next !== current) {
			files.set(file.path, next);
		}
		return next;
	});

	const modifySpy = vi.fn(async (file: TFile, content: string) => {
		files.set(file.path, content);
	});

	const mockApp = {
		vault: {
			getMarkdownFiles: () => Array.from(tFiles.values()),
			cachedRead: cachedReadSpy,
			process: processSpy,
			read: cachedReadSpy,
			modify: modifySpy,
			getAbstractFileByPath: (path: string) => tFiles.get(path) ?? null,
		},
		workspace: {
			getActiveFile: () => null,
		},
	} as unknown as App;

	return { mockApp, files, tFiles, cachedReadSpy, processSpy, modifySpy };
}

function createLifecycleHarness(
	storedData: Record<string, unknown> | null,
	vaultFiles: Record<string, string>,
) {
	let persistedData: Record<string, unknown> | null = storedData ? { ...storedData } : null;
	const layoutReadyCallbacks: (() => void)[] = [];
	const registeredCommands: Array<{ id: string; name: string; callback?: () => void }> = [];
	const { mockApp, files, cachedReadSpy, processSpy, modifySpy } = createVaultHarness(vaultFiles);

	const fullApp = {
		...mockApp,
		vault: {
			...mockApp.vault,
			on: () => ({}),
		},
		workspace: {
			...mockApp.workspace,
			iterateAllLeaves: () => {},
			on: () => ({}),
			offref: () => {},
			onLayoutReady: (cb: () => void) => {
				layoutReadyCallbacks.push(cb);
			},
			getLeavesOfType: () => [{ view: {}, detach: () => {} }],
		},
		metadataCache: {
			on: () => ({}),
		},
	} as unknown as App;

	vi.stubGlobal("window", {
		document: {
			body: { querySelectorAll: () => [] },
			visibilityState: "visible",
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
		},
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
		setTimeout: globalThis.setTimeout.bind(globalThis),
		clearTimeout: globalThis.clearTimeout.bind(globalThis),
		setInterval: globalThis.setInterval.bind(globalThis),
		clearInterval: globalThis.clearInterval.bind(globalThis),
	});
	vi.stubGlobal("activeDocument", {
		body: makeMockNode("body"),
	});
	vi.stubGlobal(
		"MutationObserver",
		class {
			observe() {}
			disconnect() {}
		},
	);

	const manifest = { id: "persian-calendar", version: "5.2.0" } as PluginManifest;
	const plugin = new PersianCalendarPlugin(fullApp, manifest);

	const saveDataSpy = vi.fn(async (next: TSetting) => {
		persistedData = { ...(next as unknown as Record<string, unknown>) };
	});
	plugin.loadData = vi.fn(async () => persistedData);
	plugin.saveData = saveDataSpy;
	plugin.addCommand = vi.fn((cmd: Obsidian.Command) => {
		registeredCommands.push(cmd);
		return cmd;
	});

	return {
		plugin,
		files,
		cachedReadSpy,
		processSpy,
		modifySpy,
		saveDataSpy,
		registeredCommands,
		getPersistedData: () => persistedData,
		triggerLayoutReady: () => layoutReadyCallbacks.forEach((cb) => cb()),
		cleanup: () => {
			plugin.onunload();
		},
	};
}

const activeCleanups: Array<() => void> = [];

beforeAll(() => {
	setAdapter(setDefaultEventAdapter());
});

beforeEach(() => {
	openedModals.length = 0;
	setLocal("en");
});

afterEach(() => {
	while (activeCleanups.length > 0) {
		activeCleanups.pop()?.();
	}
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("Placeholder deprecation lifecycle & user control", () => {
	it("re-shows deprecation modal on every startup until user explicitly checks 'Don't show this again'", async () => {
		const initialVault = {
			"Journal/1403/1403-01-01.md": "Date: {{تاریخ شمسی یادداشت}}",
			"Templates/Daily.md": "Week: {{اول هفته}}",
		};
		const baseStored = {
			language: "en",
			dateFormat: "jalali",
			legacyPathPatternsMigrated: true,
			bracketedPathPatternsMigrated: true,
			lastSeenVersion: "5.2.0",
			placeholderDeprecationNoticeSeen: true,
		};

		// Startup 1: even if legacy placeholderDeprecationNoticeSeen was true, modal MUST still appear
		const first = createLifecycleHarness(baseStored, initialVault);
		activeCleanups.push(first.cleanup);

		await first.plugin.onload();
		expect(openedModals).toHaveLength(0);

		first.triggerLayoutReady();
		// Second layout-ready or show call in the same session must NOT open a duplicate modal
		first.triggerLayoutReady();
		first.plugin.showPlaceholderDeprecationModal();

		expect(openedModals).toHaveLength(1);
		const firstModal = openedModals[0].instance;
		expect(firstModal.title).toContain("Legacy Placeholders");
		expect(firstModal.buttons.map((b) => b.text)).toEqual(["Later", "Migrate All Placeholders"]);
		expect(
			findNode(firstModal.contentEl, (n) => n.text === "Don't show this again"),
		).not.toBeNull();

		// Clicking "Later" without checking the checkbox must NOT persist dismissal or touch vault files
		firstModal.buttons[0].click();
		expect(first.processSpy).not.toHaveBeenCalled();
		expect(first.modifySpy).not.toHaveBeenCalled();
		expect(first.saveDataSpy).not.toHaveBeenCalled();
		expect(first.plugin.setting.dismissPlaceholderDeprecationNotice).toBe(false);

		// Startup 2: modal appears again; closing via Escape / close() without checkbox must NOT dismiss
		openedModals.length = 0;
		const second = createLifecycleHarness(first.getPersistedData(), initialVault);
		activeCleanups.push(second.cleanup);
		await second.plugin.onload();
		second.triggerLayoutReady();

		expect(openedModals).toHaveLength(1);
		openedModals[0].instance.close();
		expect(second.saveDataSpy).not.toHaveBeenCalled();
		expect(second.plugin.setting.dismissPlaceholderDeprecationNotice).toBe(false);

		// Startup 3: user explicitly selects "Don't show this again" and clicks Later -> persisted!
		openedModals.length = 0;
		const third = createLifecycleHarness(second.getPersistedData(), initialVault);
		activeCleanups.push(third.cleanup);
		await third.plugin.onload();
		third.triggerLayoutReady();

		expect(openedModals).toHaveLength(1);
		setModalDismissCheckbox(openedModals[0].instance.contentEl, true);
		openedModals[0].instance.buttons[0].click();

		expect(third.processSpy).not.toHaveBeenCalled();
		expect(third.saveDataSpy).toHaveBeenCalledTimes(1);
		expect(third.getPersistedData()?.dismissPlaceholderDeprecationNotice).toBe(true);
		expect(third.getPersistedData()?.dateFormat).toBe("jalali");
		expect("placeholderDeprecationNoticeSeen" in (third.getPersistedData() ?? {})).toBe(false);

		// Startup 4: dismissal was persisted -> modal no longer appears
		openedModals.length = 0;
		const fourth = createLifecycleHarness(third.getPersistedData(), initialVault);
		activeCleanups.push(fourth.cleanup);
		await fourth.plugin.onload();
		fourth.triggerLayoutReady();

		expect(openedModals).toHaveLength(0);
	});

	it("persists dismissal when checkbox is checked and modal is closed via Escape/close button", async () => {
		const harness = createLifecycleHarness(
			{
				language: "fa",
				legacyPathPatternsMigrated: true,
				bracketedPathPatternsMigrated: true,
				lastSeenVersion: "5.2.0",
			},
			{ "Notes/Note.md": "{{تاریخ شمسی یادداشت}}" },
		);
		activeCleanups.push(harness.cleanup);

		await harness.plugin.onload();
		harness.triggerLayoutReady();

		expect(openedModals).toHaveLength(1);
		const modal = openedModals[0].instance;
		expect(findNode(modal.contentEl, (n) => n.text === "دیگر نمایش داده نشود")).not.toBeNull();

		setModalDismissCheckbox(modal.contentEl, true);
		modal.close();

		expect(harness.saveDataSpy).toHaveBeenCalledTimes(1);
		expect(harness.getPersistedData()?.dismissPlaceholderDeprecationNotice).toBe(true);
	});

	it("does not suppress reminder after completing migration unless checkbox was checked, and prevents duplicate migration modals", async () => {
		const initialVault = {
			"Templates/Daily.md": "# {{تاریخ شمسی یادداشت}}\nWeek: {{اول هفته}}",
		};
		const harness = createLifecycleHarness(
			{
				language: "en",
				dateFormat: "jalali",
				legacyPathPatternsMigrated: true,
				bracketedPathPatternsMigrated: true,
				lastSeenVersion: "5.2.0",
			},
			initialVault,
		);
		activeCleanups.push(harness.cleanup);

		await harness.plugin.onload();
		harness.triggerLayoutReady();

		expect(openedModals).toHaveLength(1);
		const deprecationModal = openedModals[0].instance;
		// Click primary "Migrate All Placeholders" WITHOUT checking "Don't show this again"
		deprecationModal.buttons[1].click();

		// Duplicate open calls while migration modal is open must not create a second modal instance
		harness.plugin.openPlaceholderMigrationModal();
		expect(openedModals).toHaveLength(2);
		await new Promise((resolve) => setTimeout(resolve, 10));

		const migrationModal = openedModals[1].instance;
		expect(migrationModal.buttons.map((b) => b.text)).toEqual(["Cancel", "Confirm & Migrate"]);
		expect(harness.processSpy).not.toHaveBeenCalled();

		// Cancelling leaves vault completely untouched
		migrationModal.buttons[0].click();
		migrationModal.close();
		expect(harness.processSpy).not.toHaveBeenCalled();
		expect(harness.files.get("Templates/Daily.md")).toBe(
			"# {{تاریخ شمسی یادداشت}}\nWeek: {{اول هفته}}",
		);

		// Re-open migration modal directly and confirm
		harness.plugin.openPlaceholderMigrationModal();
		expect(openedModals).toHaveLength(3);
		await new Promise((resolve) => setTimeout(resolve, 10));

		const secondMigrationModal = openedModals[2].instance;
		secondMigrationModal.buttons[1].click();
		await new Promise((resolve) => setTimeout(resolve, 10));

		expect(harness.processSpy).toHaveBeenCalledTimes(1);
		expect(harness.files.get("Templates/Daily.md")).toBe(
			"# {{note:jYYYY-jMM-jDD}}\nWeek: {{note:week.start:jYYYY-jMM-jDD}}",
		);
		expect(secondMigrationModal.buttons.map((b) => b.text)).toEqual(["Close"]);
		secondMigrationModal.close();

		// Completing migration alone must NOT set dismissPlaceholderDeprecationNotice to true
		expect(harness.saveDataSpy).not.toHaveBeenCalled();
		expect(harness.plugin.setting.dismissPlaceholderDeprecationNotice).toBe(false);
		expect(harness.getPersistedData()?.dismissPlaceholderDeprecationNotice).not.toBe(true);
	});

	it("persists dismissal when user checks the checkbox and clicks Migrate All Placeholders", async () => {
		const harness = createLifecycleHarness(
			{
				language: "en",
				dateFormat: "gregorian",
				legacyPathPatternsMigrated: true,
				bracketedPathPatternsMigrated: true,
				lastSeenVersion: "5.2.0",
			},
			{ "Notes/Daily.md": "{{تاریخ شمسی یادداشت}}" },
		);
		activeCleanups.push(harness.cleanup);

		await harness.plugin.onload();
		harness.triggerLayoutReady();

		expect(openedModals).toHaveLength(1);
		setModalDismissCheckbox(openedModals[0].instance.contentEl, true);
		openedModals[0].instance.buttons[1].click();

		expect(openedModals).toHaveLength(2);
		expect(harness.saveDataSpy).toHaveBeenCalledTimes(1);
		expect(harness.getPersistedData()?.dismissPlaceholderDeprecationNotice).toBe(true);
	});

	it("shows deprecation modal on fresh install since dismissPlaceholderDeprecationNotice defaults to false", async () => {
		const fresh = createLifecycleHarness(null, {
			"Notes/Note.md": "{{تاریخ شمسی یادداشت}}",
		});
		activeCleanups.push(fresh.cleanup);

		await fresh.plugin.onload();
		fresh.triggerLayoutReady();

		const deprecationModals = openedModals.filter(
			(m) => m.instance.constructor.name === "PlaceholderDeprecationModal",
		);
		expect(deprecationModals).toHaveLength(1);
		expect(fresh.processSpy).not.toHaveBeenCalled();
		expect(fresh.getPersistedData()?.dismissPlaceholderDeprecationNotice).toBe(false);
	});

	it("opens the vault migration modal directly via plugin.openPlaceholderMigrationModal and keeps CommandRegistry free of it", async () => {
		const harness = createLifecycleHarness(
			{
				language: "en",
				dateFormat: "jalali",
				legacyPathPatternsMigrated: true,
				bracketedPathPatternsMigrated: true,
				lastSeenVersion: "5.2.0",
			},
			{ "Notes/Sample.md": "{{تاریخ شمسی یادداشت}}" },
		);
		activeCleanups.push(harness.cleanup);

		await harness.plugin.onload();
		expect(harness.registeredCommands.some((c) => c.id === "migrate-legacy-placeholders")).toBe(
			false,
		);

		harness.plugin.openPlaceholderMigrationModal();
		expect(openedModals).toHaveLength(1);
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(openedModals[0].instance.buttons.map((b) => b.text)).toEqual([
			"Cancel",
			"Confirm & Migrate",
		]);
		openedModals[0].instance.close();
	});

	it("never scans vault notes during startup and only scans after clicking Migrate All Placeholders", async () => {
		const harness = createLifecycleHarness(
			{
				language: "en",
				dateFormat: "jalali",
				legacyPathPatternsMigrated: true,
				bracketedPathPatternsMigrated: true,
				lastSeenVersion: "5.2.0",
			},
			{
				"Notes/One.md": "{{تاریخ شمسی یادداشت}}",
				"Notes/Two.md": "Plain content",
			},
		);
		activeCleanups.push(harness.cleanup);

		await harness.plugin.onload();
		harness.triggerLayoutReady();
		await new Promise((resolve) => setTimeout(resolve, 10));

		expect(openedModals).toHaveLength(1);
		expect(harness.cachedReadSpy).not.toHaveBeenCalled();
		expect(harness.processSpy).not.toHaveBeenCalled();

		// Clicking "Migrate All Placeholders" starts the scan
		openedModals[0].instance.buttons[1].click();
		await new Promise((resolve) => setTimeout(resolve, 10));

		expect(harness.cachedReadSpy).toHaveBeenCalledTimes(2);
		expect(harness.processSpy).not.toHaveBeenCalled();
		expect(openedModals).toHaveLength(2);
		expect(openedModals[1].instance.buttons.map((b) => b.text)).toEqual([
			"Cancel",
			"Confirm & Migrate",
		]);
	});

	it("displays scan progress modal and cancels scanning gracefully when Cancel is clicked", async () => {
		let releaseFirstRead!: () => void;
		const firstReadGate = new Promise<void>((resolve) => {
			releaseFirstRead = resolve;
		});

		const harness = createLifecycleHarness(
			{
				language: "en",
				dateFormat: "jalali",
				legacyPathPatternsMigrated: true,
				bracketedPathPatternsMigrated: true,
				lastSeenVersion: "5.2.0",
			},
			{
				"Notes/First.md": "{{تاریخ شمسی یادداشت}}",
				"Notes/Second.md": "{{سال جاری}}",
			},
		);
		activeCleanups.push(harness.cleanup);

		harness.cachedReadSpy.mockImplementationOnce(async () => {
			await firstReadGate;
			return "{{تاریخ شمسی یادداشت}}";
		});

		await harness.plugin.onload();
		harness.plugin.openPlaceholderMigrationModal();

		expect(openedModals).toHaveLength(1);
		const modal = openedModals[0].instance;
		expect(findNode(modal.contentEl, (n) => n.tag === "progress")).not.toBeNull();
		expect(modal.buttons.map((b) => b.text)).toEqual(["Cancel"]);

		// User cancels while the first file read is still pending
		modal.buttons[0].click();
		releaseFirstRead();
		await new Promise((resolve) => setTimeout(resolve, 10));

		// Second file must never be read and no files modified
		expect(harness.cachedReadSpy).toHaveBeenCalledTimes(1);
		expect(harness.processSpy).not.toHaveBeenCalled();
	});

	it("handles empty scan results and scan errors with retry gracefully", async () => {
		const emptyHarness = createLifecycleHarness(
			{
				language: "en",
				dateFormat: "gregorian",
				legacyPathPatternsMigrated: true,
				bracketedPathPatternsMigrated: true,
				lastSeenVersion: "5.2.0",
			},
			{ "Notes/Clean.md": "{{note:jYYYY-jMM-jDD}}" },
		);
		activeCleanups.push(emptyHarness.cleanup);

		await emptyHarness.plugin.onload();
		emptyHarness.plugin.openPlaceholderMigrationModal();
		await new Promise((resolve) => setTimeout(resolve, 10));

		expect(openedModals).toHaveLength(1);
		expect(openedModals[0].instance.buttons.map((b) => b.text)).toEqual(["Close"]);
		expect(
			findNode(openedModals[0].instance.contentEl, (n) =>
				n.text.includes("All your notes and templates are up to date"),
			),
		).not.toBeNull();
		openedModals[0].instance.close();

		// Now test fatal scan error followed by successful retry
		openedModals.length = 0;
		const errorHarness = createLifecycleHarness(
			{
				language: "en",
				dateFormat: "gregorian",
				legacyPathPatternsMigrated: true,
				bracketedPathPatternsMigrated: true,
				lastSeenVersion: "5.2.0",
			},
			{ "Notes/Legacy.md": "{{تاریخ شمسی یادداشت}}" },
		);
		activeCleanups.push(errorHarness.cleanup);

		const originalGetMarkdownFiles = errorHarness.plugin.app.vault.getMarkdownFiles.bind(
			errorHarness.plugin.app.vault,
		);
		errorHarness.plugin.app.vault.getMarkdownFiles = vi
			.fn()
			.mockImplementationOnce(() => {
				throw new Error("Vault index unavailable");
			})
			.mockImplementation(() => originalGetMarkdownFiles());

		await errorHarness.plugin.onload();
		errorHarness.plugin.openPlaceholderMigrationModal();
		await new Promise((resolve) => setTimeout(resolve, 10));

		const errorModal = openedModals[0].instance;
		expect(errorModal.buttons.map((b) => b.text)).toEqual(["Close", "Retry"]);
		expect(findNode(errorModal.contentEl, (n) => n.text === "Scanning failed")).not.toBeNull();
		expect(
			findNode(errorModal.contentEl, (n) => n.text === "Vault index unavailable"),
		).not.toBeNull();

		// Retry succeeds and shows confirmation modal
		errorModal.buttons[1].click();
		await new Promise((resolve) => setTimeout(resolve, 10));

		expect(errorModal.buttons.map((b) => b.text)).toEqual(["Cancel", "Confirm & Migrate"]);
		expect(errorHarness.processSpy).not.toHaveBeenCalled();
	});
});

describe("Backward compatibility & authoritative legacy-to-new mappings", () => {
	it("continues evaluating both legacy and token-based placeholders accurately in the same note", () => {
		const { mockApp } = createVaultHarness({});
		const plugin = {
			app: mockApp,
			setting: {
				...DEFAULT_SETTING,
				language: "en",
				dateFormat: "jalali",
				dailyNoteFormat: "jYYYY-jMM-jDD",
			},
		} as unknown as PersianCalendarPlugin;

		const placeholder = new Placeholder(plugin);
		plugin.placeholder = placeholder;
		plugin.noteService = new NoteService(mockApp, plugin);

		// 1403-08-12 is Saturday 2024-11-02
		const file = createMockTFile("Journal/1403-08-12.md", "1403-08-12");
		const mixed = [
			"Legacy: {{تاریخ شمسی یادداشت}} | {{اول هفته}}",
			"Token: {{note:jYYYY-jMM-jDD}} | {{note:week.start:jYYYY-jMM-jDD}} | {{note:DDDD}}",
		].join("\n");

		const output = placeholder.processPlaceholders(file, mixed);
		expect(output).toBe(
			["Legacy: 1403-08-12 | 1403-08-12", "Token: 1403-08-12 | 1403-08-12 | Saturday"].join("\n"),
		);
	});

	it("maps all legacy keys accurately and ignores unknown, malformed, or already migrated placeholders", () => {
		const gregorianMap = getLegacyPlaceholderMigrationMap("gregorian");
		const jalaliMap = getLegacyPlaceholderMigrationMap("jalali");

		expect(Object.keys(gregorianMap)).toHaveLength(40);
		expect(Object.keys(jalaliMap)).toHaveLength(40);
		expect(gregorianMap["{{اول هفته}}"]).toBe("{{note:week.start:YYYY-MM-DD}}");
		expect(jalaliMap["{{اول هفته}}"]).toBe("{{note:week.start:jYYYY-jMM-jDD}}");

		expect(getRepresentativeMigrationExamples("jalali")).toEqual([
			{ legacy: "{{تاریخ شمسی یادداشت}}", modern: "{{note:jYYYY-jMM-jDD}}" },
			{ legacy: "{{روز هفته یادداشت}}", modern: "{{note:DDDD}}" },
			{ legacy: "{{مناسبت یادداشت}}", modern: "{{note:events}}" },
			{ legacy: "{{اول هفته}}", modern: "{{note:week.start:jYYYY-jMM-jDD}}" },
			{ legacy: "{{تاریخ شمسی جاری}}", modern: "{{now:jYYYY-jMM-jDD}}" },
		]);

		const input = [
			"Valid: {{تاریخ شمسی یادداشت}}",
			"Already migrated: {{note:jYYYY-jMM-jDD}} {{now:DDDD}}",
			"Malformed spacing: {{ تاریخ شمسی یادداشت }}",
			"Unknown: {{unknown}} {{date}}",
		].join("\n");

		const { count, migratedContent } = analyzeLegacyPlaceholdersInContent(input, "gregorian");
		expect(count).toBe(1);
		expect(migratedContent).toBe(
			[
				"Valid: {{note:jYYYY-jMM-jDD}}",
				"Already migrated: {{note:jYYYY-jMM-jDD}} {{now:DDDD}}",
				"Malformed spacing: {{ تاریخ شمسی یادداشت }}",
				"Unknown: {{unknown}} {{date}}",
			].join("\n"),
		);
	});
});

describe("User-initiated vault-wide migration execution", () => {
	it("scans nested folders and templates, preserves unrelated content/frontmatter/CRLF, and is idempotent", async () => {
		const crlfTemplate =
			"---\r\ntitle: Daily\r\ntags: [journal]\r\n---\r\n# {{تاریخ شمسی یادداشت}}\r\nWeek: {{اول هفته}} - {{آخر هفته}}\r\nBody stays intact.\r\n";
		const nestedNote =
			"Already modern: {{note:jYYYY-jMM-jDD}}\nLegacy: {{روز هفته جاری}}\nUnknown: {{custom}}";
		const untouchedNote = "# Regular Note\nNothing to migrate here.";

		const { mockApp, files, processSpy } = createVaultHarness({
			"Templates/Daily/Default.md": crlfTemplate,
			"Journal/1403/08/1403-08-15.md": nestedNote,
			"Archive/Plain.md": untouchedNote,
		});

		const preview = await scanVaultLegacyPlaceholders(mockApp);
		expect(preview.scannedFiles).toBe(3);
		expect(preview.totalPlaceholders).toBe(4);
		expect(preview.affectedFiles).toEqual([
			{ path: "Templates/Daily/Default.md", count: 3 },
			{ path: "Journal/1403/08/1403-08-15.md", count: 1 },
		]);
		expect(preview.failedFiles).toEqual([]);

		const progressEvents: number[] = [];
		const summary = await executeVaultLegacyPlaceholderMigration(mockApp, {
			dateFormat: "jalali",
			onProgress: (p) => progressEvents.push(p.processedFiles),
		});

		expect(summary).toEqual({
			status: "completed",
			scannedFiles: 3,
			modifiedFiles: 2,
			replacedPlaceholders: 4,
			failedFiles: [],
		});
		expect(progressEvents).toEqual([1, 2, 3]);
		// Untouched files never trigger vault.process
		expect(processSpy).toHaveBeenCalledTimes(2);

		// Frontmatter and CRLF line endings are preserved verbatim
		expect(files.get("Templates/Daily/Default.md")).toBe(
			"---\r\ntitle: Daily\r\ntags: [journal]\r\n---\r\n# {{note:jYYYY-jMM-jDD}}\r\nWeek: {{note:week.start:jYYYY-jMM-jDD}} - {{note:week.end:jYYYY-jMM-jDD}}\r\nBody stays intact.\r\n",
		);
		expect(files.get("Journal/1403/08/1403-08-15.md")).toBe(
			"Already modern: {{note:jYYYY-jMM-jDD}}\nLegacy: {{now:DDDD}}\nUnknown: {{custom}}",
		);
		expect(files.get("Archive/Plain.md")).toBe(untouchedNote);

		// Re-running migration is idempotent
		processSpy.mockClear();
		const repeatSummary = await executeVaultLegacyPlaceholderMigration(mockApp, {
			dateFormat: "jalali",
		});
		expect(repeatSummary).toEqual({
			status: "completed",
			scannedFiles: 3,
			modifiedFiles: 0,
			replacedPlaceholders: 0,
			failedFiles: [],
		});
		expect(processSpy).not.toHaveBeenCalled();
	});

	it("handles concurrent edits inside vault.process and reports partial failures accurately", async () => {
		const { mockApp, files, tFiles } = createVaultHarness({
			"Notes/Concurrent.md": "Header\n{{تاریخ شمسی یادداشت}}",
			"Notes/Disappears.md": "Temp\n{{مناسبت یادداشت}}",
			"Notes/Other.md": "Footer\n{{سال جاری}}",
		});

		// Simulate:
		// 1) A concurrent edit appending text right before vault.process runs on Concurrent.md
		// 2) Disappears.md being deleted right after cachedRead before vault.process runs
		const originalProcess = mockApp.vault.process.bind(mockApp.vault);
		mockApp.vault.process = vi.fn(async (file: TFile, fn: (data: string) => string) => {
			if (file.path === "Notes/Concurrent.md") {
				const liveEdit = "Header\nUser added line concurrently\n{{تاریخ شمسی یادداشت}}";
				files.set(file.path, liveEdit);
				// Also verify retry safety: invoking fn twice must not double-count replacements
				fn(liveEdit);
			}
			if (file.path === "Notes/Disappears.md") {
				files.delete(file.path);
				tFiles.delete(file.path);
			}
			return originalProcess(file, fn);
		});

		const summary = await executeVaultLegacyPlaceholderMigration(mockApp, {
			dateFormat: "gregorian",
		});

		expect(summary.status).toBe("partial-failure");
		expect(summary.scannedFiles).toBe(3);
		expect(summary.modifiedFiles).toBe(2);
		expect(summary.replacedPlaceholders).toBe(2);
		expect(summary.failedFiles).toEqual([
			{
				path: "Notes/Disappears.md",
				reason: "Missing file during process: Notes/Disappears.md",
			},
		]);

		// Concurrent user edit was preserved alongside migrated placeholder
		expect(files.get("Notes/Concurrent.md")).toBe(
			"Header\nUser added line concurrently\n{{note:jYYYY-jMM-jDD}}",
		);
		expect(files.get("Notes/Other.md")).toBe("Footer\n{{now:jYYYY}}");
	});

	it("prevents concurrent migration executions simultaneously", async () => {
		const { mockApp } = createVaultHarness({
			"Notes/Slow.md": "{{تاریخ شمسی یادداشت}}",
		});

		let releaseProcess!: () => void;
		const waitForProcess = new Promise<void>((resolve) => {
			releaseProcess = resolve;
		});

		mockApp.vault.process = vi.fn(async (_file: TFile, fn: (data: string) => string) => {
			await waitForProcess;
			return fn("{{تاریخ شمسی یادداشت}}");
		});

		const firstRun = executeVaultLegacyPlaceholderMigration(mockApp);
		// Allow firstRun to advance past cachedRead into vault.process
		await new Promise((resolve) => setTimeout(resolve, 10));

		const concurrentRun = await executeVaultLegacyPlaceholderMigration(mockApp);
		expect(concurrentRun).toEqual({
			status: "already-running",
			scannedFiles: 0,
			modifiedFiles: 0,
			replacedPlaceholders: 0,
			failedFiles: [],
		});

		releaseProcess();
		const firstResult = await firstRun;
		expect(firstResult.status).toBe("completed");
		expect(firstResult.modifiedFiles).toBe(1);
	});

	it("preserves exact migrated string via migrateLegacyPlaceholdersInContent", () => {
		expect(migrateLegacyPlaceholdersInContent("{{اول ماه}}..{{آخر ماه}}", "gregorian")).toBe(
			"{{note:month.start:YYYY-MM-DD}}..{{note:month.end:YYYY-MM-DD}}",
		);
	});
});

it("ignores all late layout callbacks after disable", async () => {
	const h = createLifecycleHarness(null, {});
	await h.plugin.onload();
	const refresh = vi.spyOn(h.plugin.vaultEventService, "refresh");
	const modal = vi.spyOn(h.plugin, "showPlaceholderDeprecationModal");
	h.cleanup();
	h.triggerLayoutReady();
	expect(refresh).not.toHaveBeenCalled();
	expect(modal).not.toHaveBeenCalled();
});
it("finishes the current file on disable and resumes idempotently", async () => {
	const token = "{{تاریخ شمسی یادداشت}}";
	const h = createLifecycleHarness(null, { "a.md": token, "b.md": token });
	await h.plugin.onload();
	const run = executeVaultLegacyPlaceholderMigration(h.plugin.app, {
		signal: h.plugin.unloadSignal,
	});
	h.cleanup();
	expect(await run).toMatchObject({ status: "interrupted", scannedFiles: 1, modifiedFiles: 1 });
	expect(h.files.get("b.md")).toBe(token);
	expect(await executeVaultLegacyPlaceholderMigration(h.plugin.app)).toMatchObject({
		status: "completed",
		modifiedFiles: 1,
	});
	expect(h.files.get("a.md")).toBe(h.files.get("b.md"));
});
