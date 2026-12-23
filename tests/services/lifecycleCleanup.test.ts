import type { App } from "obsidian";
import type * as Obsidian from "obsidian";
import { TFile } from "obsidian";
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
