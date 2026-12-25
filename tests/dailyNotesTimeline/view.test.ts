import type { App, CachedMetadata, ViewStateResult, WorkspaceLeaf } from "obsidian";
import type * as Obsidian from "obsidian";
import { TFile } from "obsidian";
import { DEFAULT_SETTING } from "src/constants";
import NoteService from "src/services/NoteService";
import PeriodicNoteLinker from "src/services/PeriodicNoteLinker";
import { kinds, profilePatch, profiles } from "src/services/profiles";
import type PersianCalendarPlugin from "src/main";
import FilterModal from "src/templates/DailyNotesTimeline/FilterModal";
import { setLocal } from "src/languages";
import DailyNotesTimeline from "src/templates/DailyNotesTimeline";
import type { TPeriodicNoteInfo } from "src/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { render } = vi.hoisted(() => ({
	render: vi.fn(async (_app: unknown, _markdown: string, _body: unknown) => {}),
}));

vi.mock("obsidian", async (importOriginal) => {
	const original = await importOriginal<typeof Obsidian>();
	class Element {
		children: Element[] = [];
		attributes: Record<string, string> = {};
		listeners: Record<string, Array<(event?: unknown) => void>> = {};
		classes = new Set<string>();
		ownerDocument: { activeElement: null; documentElement: Element; defaultView?: unknown };
		value = "";
		hidden = false;
		disabled = false;
		checked = false;
		dir = "";
		textContent = "";
		scrollTop = 0;
		scrollHeight = 0;
		clientHeight = 0;
		cssProps: Record<string, string> = {};
		getBoundingClientRect?: () => {
			top: number;
			bottom: number;
			height: number;
			left: number;
			right: number;
			width: number;
		};
		getClientRects?: () => Array<{ top: number; height: number }>;
		constructor(readonly tag = "div") {
			this.ownerDocument = { activeElement: null, documentElement: this };
		}
		get childElementCount() {
			return this.children.length;
		}
		addClass(...classes: string[]) {
			for (const cls of classes) this.classes.add(cls);
		}
		removeClass(...classes: string[]) {
			for (const cls of classes) this.classes.delete(cls);
		}
		toggleClass(cls: string, force?: boolean) {
			const next = force ?? !this.classes.has(cls);
			if (next) this.classes.add(cls);
			else this.classes.delete(cls);
		}
		setCssProps(props: Record<string, string>) {
			Object.assign(this.cssProps, props);
		}
		setAttribute(key: string, value: string) {
			this.attributes[key] = value;
		}
		setText(text: string) {
			this.textContent = text;
		}
		empty() {
			this.children = [];
			this.textContent = "";
		}
		contains() {
			return false;
		}
		focus() {}
		createEl(
			tag: string,
			opts?: {
				cls?: string | string[];
				text?: string;
				value?: string;
				attr?: Record<string, string>;
			},
		) {
			const el = new Element(tag);
			el.addClass(...(Array.isArray(opts?.cls) ? opts.cls : [opts?.cls ?? ""]));
			el.textContent = opts?.text ?? "";
			el.value = opts?.value ?? "";
			el.attributes = opts?.attr ?? {};
			this.children.push(el);
			return el;
		}
		createDiv(opts?: Parameters<Element["createEl"]>[1]) {
			return this.createEl("div", opts);
		}
		createSpan(opts?: Parameters<Element["createEl"]>[1]) {
			return this.createEl("span", opts);
		}
		addEventListener(name: string, fn: (event?: unknown) => void) {
			(this.listeners[name] ??= []).push(fn);
		}
		removeEventListener(name: string, fn: (event?: unknown) => void) {
			const list = this.listeners[name];
			if (!list) return;
			this.listeners[name] = list.filter((item) => item !== fn);
		}
		dispatchEvent(event: { type: string; target?: unknown; propertyName?: string }) {
			for (const fn of [...(this.listeners[event.type] ?? [])]) {
				fn({ target: this, ...event });
			}
		}
		click() {
			if (this.disabled) return;
			for (const fn of this.listeners.click ?? []) fn();
		}
		change(checked: boolean) {
			if (this.disabled) return;
			this.checked = checked;
			for (const fn of this.listeners.change ?? []) fn();
		}
		enter(value: string, event = "input") {
			this.value = value;
			for (const fn of this.listeners[event] ?? []) fn();
		}
		querySelectorAll(selector: string): Element[] {
			return this.children.flatMap((child) => [
				...((
					selector.startsWith(".")
						? child.classes.has(selector.slice(1))
						: child.tag === selector
							? true
							: false
				)
					? [child]
					: []),
				...child.querySelectorAll(selector),
			]);
		}
		querySelector(selector: string) {
			return this.querySelectorAll(selector)[0] ?? null;
		}
	}
	class ModalMock {
		contentEl = new Element();
		modalEl = new Element();
		setTitle() {}
		close() {}
	}
	class ItemViewMock {
		contentEl = new Element();
		app?: App;
		constructor(_leaf: WorkspaceLeaf) {}
		addChild<T>(child: T) {
			return child;
		}
		removeChild() {}
		registerEvent() {}
		registerDomEvent() {}
		async setState() {}
	}
	return {
		...original,
		getAllTags: (cache: CachedMetadata) => {
			const tags = cache.frontmatter?.tags as string[] | undefined;
			return [
				...(cache.tags?.map(({ tag }) => tag) ?? []),
				...(tags?.map((tag) => `#${tag}`) ?? []),
			];
		},
		normalizePath: (path: string) => original.normalizePath(path) || "/",
		ItemView: ItemViewMock,
		Modal: ModalMock,
		setIcon: (element: Element, icon: string) => element.setAttribute("data-icon", icon),
		Component: class {},
		MarkdownRenderer: { render },
	};
});

type TestNode = {
	textContent: string;
	value: string;
	hidden: boolean;
	classes: Set<string>;
	attributes: Record<string, string>;
	children: TestNode[];
	querySelectorAll: (selector: string) => TestNode[];
	querySelector: (selector: string) => TestNode | null;
	click: () => void;
	change: (checked: boolean) => void;
	enter: (value: string, event?: string) => void;
	dir: string;
	disabled: boolean;
	checked: boolean;
	scrollTop: number;
	scrollHeight: number;
	clientHeight: number;
	cssProps: Record<string, string>;
	getBoundingClientRect?: () => {
		top: number;
		bottom: number;
		height: number;
		left: number;
		right: number;
		width: number;
	};
	getClientRects?: () => Array<{ top: number; height: number }>;
	dispatchEvent: (event: { type: string; target?: unknown; propertyName?: string }) => void;
};

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

type Note = { file: TFile; info: TPeriodicNoteInfo; source: string; cache: CachedMetadata | null };
function makeNote(day: number, source: string, cache: CachedMetadata | null = {}): Note {
	const file = new TFile();
	file.path = "Journal/" + day + ".md";
	file.basename = String(day);
	const info: TPeriodicNoteInfo = { type: "daily", jy: 1405, jm: 1, jd: day };
	return { file, info, source, cache };
}

const instances: DailyNotesTimeline[] = [];
function harness(notes: Note[], discover = false, options?: { previewMaxHeight?: number }) {
	const setting = structuredClone(DEFAULT_SETTING);
	if (discover) {
		Object.assign(setting, {
			dailyNoteFormat: "jYYYY-jMM-jDD",
			dailyNotesPath: "D",
			weeklyNotesPath: "W",
			monthlyNotesPath: "M",
			seasonalNotesPath: "S",
			yearlyNotesPath: "Y",
		});
		const personal = profiles(setting)[0];
		const work = { id: "work", name: "Work", notes: { ...personal.notes } };
		for (const kind of kinds)
			work.notes[`${kind}NotesPath`] = "Work/" + personal.notes[`${kind}NotesPath`];
		Object.assign(setting, profilePatch([personal, work]));
	}
	const cachedRead = vi.fn(
		async (file: TFile) => notes.find((note) => note.file === file)?.source ?? "",
	);
	const app = {
		vault: {
			cachedRead,
			getMarkdownFiles: () => notes.map(({ file }) => file),
			getFileByPath: (path: string) => notes.find(({ file }) => file.path === path)?.file ?? null,
			getAbstractFileByPath: (path: string) =>
				notes.find(({ file }) => file.path === path)?.file ?? null,
		},
		metadataCache: {
			getFileCache: (file: TFile) => notes.find((note) => note.file === file)?.cache ?? null,
			getFirstLinkpathDest: () => null,
		},
		workspace: { on: vi.fn(), requestSaveLayout: vi.fn() },
	};
	const toggleTimelineSortOrder = vi.fn(async () => {
		setting.timeline = {
			...setting.timeline,
			oldestFirst: !setting.timeline.oldestFirst,
		};
		view.refreshPreferences();
	});
	const service = {
		plugin: {
			periodicLinks: { periodicNotes: () => notes },
			refreshTimeline: vi.fn(),
			toggleTimelineSortOrder,
		},
		get current() {
			return service;
		},
		get all() {
			return [service];
		},
	};
	const plugin = {
		app,
		setting,
		activeProfileId: "default",
		toggleTimelineSortOrder,
	} as unknown as PersianCalendarPlugin;
	if (discover) {
		plugin.noteService = new NoteService(plugin.app, plugin);
		plugin.periodicLinks = new PeriodicNoteLinker(plugin);
	}
	const view = new DailyNotesTimeline(
		{} as WorkspaceLeaf,
		discover ? plugin.noteService : (service as unknown as NoteService),
		setting,
		options,
	);
	view.app = app as unknown as App;
	instances.push(view);
	const root = view.contentEl as unknown as TestNode;
	const cards = () => root.querySelectorAll("article");
	const status = () => root.querySelector(".persian-calendar-timeline__announcement")?.textContent;
	const empty = () => root.querySelector(".persian-calendar-timeline__empty");
	const more = () =>
		root.querySelectorAll("button").find((button) => button.textContent === "Load more notes");
	return {
		view,
		root,
		cards,
		status,
		empty,
		more,
		cachedRead,
		setting,
		plugin,
		app,
		service,
		toggleTimelineSortOrder,
	};
}

beforeEach(() => {
	vi.stubGlobal("window", globalThis);
	render.mockClear();
});

afterEach(async () => {
	for (const view of instances.splice(0)) await view.onClose();
	vi.unstubAllGlobals();
	vi.useRealTimers();
	setLocal("en");
});

describe("Timeline view result lifecycle", () => {
	it("displays every periodic note type with Obsidian's root path normalization", async () => {
		const infos: TPeriodicNoteInfo[] = [
			{ type: "daily", jy: 1405, jm: 1, jd: 1 },
			{ type: "weekly", weekYear: 1405, weekNumber: 1, anchor: { jy: 1405, jm: 1, jd: 1 } },
			{ type: "monthly", jy: 1405, jm: 1 },
			{ type: "seasonal", jy: 1405, seasonNumber: 1 },
			{ type: "yearly", jy: 1405 },
		];
		const notes = infos.map((info, index) => ({ ...makeNote(index + 1, info.type), info }));
		const { view, cards, status } = harness(notes);
		await view.setState(
			{ date: { kind: "preset", value: "today" }, folder: "Missing", query: "irrelevant" },
			{} as ViewStateResult,
		);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("5 notes shown"));
		expect(cards()).toHaveLength(5);
	});
	it("uses the actual periodic-note index, respects note types and follows the active profile", async () => {
		const paths = [
			"D/1405-01-01.md",
			"W/1405-W01.md",
			"M/1405-01.md",
			"S/1405-S1.md",
			"Y/1405.md",
			"W/1405-W1.md",
			"Work/D/1405-01-02.md",
			"Other/random.md",
		];
		const notes = paths.map((path, index) => {
			const note = makeNote(index + 1, path, null);
			note.file.path = path;
			note.file.basename = path.split("/").at(-1)?.replace(/\.md$/, "") ?? "";
			return note;
		});
		const { view, cards, status, cachedRead, plugin, root } = harness(notes, true);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("5 notes shown"));
		expect(cards()).toHaveLength(5);
		expect(cachedRead.mock.calls.map(([file]) => file.path)).toEqual(paths.slice(0, 5));
		expect(root.querySelector("select")).toBeNull();
		await view.setState({ noteKinds: ["daily", "yearly"] }, {} as ViewStateResult);
		await vi.waitFor(() => expect(status()).toBe("2 notes shown"));
		const filterButton = root.querySelector(".persian-calendar-timeline__filter-button");
		expect(filterButton?.textContent).toBe("");
		expect(filterButton?.children).toHaveLength(0);
		expect(filterButton?.attributes).toMatchObject({
			"data-icon": "sliders-horizontal",
			"aria-label": "Filters",
		});
		expect(cards()).toHaveLength(2);
		expect(cards()[0].querySelector(".persian-calendar-timeline__note-filename")?.textContent).toBe(
			"1405-01-01",
		);
		plugin.activeProfileId = "work";
		view.refresh();
		await vi.waitFor(() => expect(status()).toBe("1 note shown"));
		expect(cards()[0].querySelector(".persian-calendar-timeline__note-filename")?.textContent).toBe(
			"1405-01-02",
		);
		expect(view.getState().noteKinds).toEqual(["daily", "yearly"]);
	});

	it("restores the original sorting arrows, reverses the rendered note order, and restores saved sort order on reopen", async () => {
		const { view, root, status, cards, setting, app, service, toggleTimelineSortOrder } = harness([
			makeNote(1, "one"),
			makeNote(2, "two"),
		]);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("2 notes shown"));
		const sort = root.querySelector(".persian-calendar-timeline__sort");
		expect(sort?.attributes).toMatchObject({
			"data-icon": "arrow-up",
			"aria-label": "Sort by date",
			"aria-description": "Newest first",
			"aria-pressed": "false",
		});
		expect(cards()[0].querySelector(".persian-calendar-timeline__note-filename")?.textContent).toBe(
			"2",
		);
		sort?.click();
		await vi.waitFor(() => expect(toggleTimelineSortOrder).toHaveBeenCalledOnce());
		await vi.waitFor(() => expect(sort?.attributes["data-icon"]).toBe("arrow-down"));
		await vi.waitFor(() => expect(status()).toBe("2 notes shown"));
		expect(setting.timeline.oldestFirst).toBe(true);
		expect(sort?.attributes).toMatchObject({
			"aria-description": "Oldest first",
			"aria-pressed": "true",
		});
		expect(cards()[0].querySelector(".persian-calendar-timeline__note-filename")?.textContent).toBe(
			"1",
		);

		const reopened = new DailyNotesTimeline(
			{} as WorkspaceLeaf,
			service as unknown as NoteService,
			setting,
		);
		reopened.app = app as unknown as App;
		instances.push(reopened);
		await reopened.setState(
			{ category: "all", oldestFirst: false, noteKinds: [...kinds] },
			{} as ViewStateResult,
		);
		await reopened.onOpen();
		const reopenedRoot = reopened.contentEl as unknown as TestNode;
		await vi.waitFor(() =>
			expect(
				reopenedRoot.querySelector(".persian-calendar-timeline__announcement")?.textContent,
			).toBe("2 notes shown"),
		);
		expect(
			reopenedRoot.querySelector(".persian-calendar-timeline__sort")?.attributes,
		).toMatchObject({
			"data-icon": "arrow-down",
			"aria-description": "Oldest first",
			"aria-pressed": "true",
		});
		expect(
			reopenedRoot
				.querySelectorAll("article")[0]
				.querySelector(".persian-calendar-timeline__note-filename")?.textContent,
		).toBe("1");
	});

	it("preserves the Persian centered empty-state structure and icon for an unmatched note type", async () => {
		setLocal("fa");
		const { view, root, empty, status } = harness([makeNote(1, "daily")]);
		await view.setState({ noteKinds: ["weekly"] }, {} as ViewStateResult);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("هیچ موردی پیدا نشد"));
		expect(root.dir).toBe("rtl");
		expect(empty()?.hidden).toBe(false);
		expect(
			empty()?.querySelector(".persian-calendar-timeline__empty-icon")?.attributes,
		).toMatchObject({
			"data-icon": "search-x",
			"aria-hidden": "true",
		});
	});

	it("keeps list-only filtering pending when metadata is absent and recovers when it arrives", async () => {
		const note = makeNote(1, "- [ ] Task", null);
		const { view, status, cards } = harness([note]);
		await view.setState({ category: "tasks" }, {} as ViewStateResult);
		await view.onOpen();
		await vi.waitFor(() => expect(view.hasPendingResults()).toBe(true));
		expect(cards()).toHaveLength(0);
		note.cache = {
			listItems: [
				{
					task: " ",
					parent: 0,
					position: {
						start: { line: 0, col: 0, offset: 0 },
						end: { line: 0, col: 10, offset: 10 },
					},
				},
			],
		};
		view.refresh();
		await vi.waitFor(() => expect(status()).toBe("1 note shown"));
		expect(cards()).toHaveLength(1);
	});

	it("discards a stale read after the category changes and retains the selected category", async () => {
		const note = makeNote(1, "old preview");
		const { view, cards, status, cachedRead } = harness([note]);
		const oldRead = deferred<string>();
		cachedRead.mockReturnValueOnce(oldRead.promise);
		await view.onOpen();
		expect(cachedRead).toHaveBeenCalledOnce();
		await view.setState({ category: "tasks" }, {} as ViewStateResult);
		await vi.waitFor(() => expect(status()).toBe("No items found"));
		oldRead.resolve("old preview");
		await oldRead.promise;
		expect(cards()).toHaveLength(0);
		expect(render).not.toHaveBeenCalled();
		expect(view.getState().category).toBe("tasks");
	});

	it("renders callouts without metadata and reports failed reads independently of empty results", async () => {
		const { view, cards, status, cachedRead } = harness([
			makeNote(1, "> [!note] First"),
			makeNote(2, "", null),
			makeNote(3, ""),
		]);
		cachedRead.mockImplementation(async (file) => {
			if (file.basename === "3") throw Error("failed");
			return "> [!note] First";
		});
		await view.setState({ category: "callouts" }, {} as ViewStateResult);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toContain("Some notes couldn't be loaded."));
		expect(cards()).toHaveLength(2);
		expect(view.hasPendingResults()).toBe(false);
	});

	it("renders only embedded media in the Media category using wiki and Markdown embeds", async () => {
		const { view, cards, status } = harness([
			makeNote(1, "Intro\n![[photo.png]]\n![[Other Note]]\n![clip](clip.mp4)", null),
			makeNote(2, "Plain text and [[link.png]] and ![[doc.pdf]]", null),
		]);
		await view.setState({ category: "media" }, {} as ViewStateResult);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("1 note shown"));
		expect(cards()).toHaveLength(1);
		expect(render).toHaveBeenCalledWith(
			expect.anything(),
			"![[photo.png]]\n\n![clip](clip.mp4)",
			expect.anything(),
			"Journal/1.md",
			expect.anything(),
		);
	});

	it("fills pages in date order without duplicate cards or reads on repeated Load more clicks", async () => {
		const notes = Array.from({ length: 25 }, (_, index) =>
			makeNote(index + 1, "Note " + (index + 1)),
		);
		const { view, root, cards, more, status, cachedRead } = harness(notes);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("20 notes shown"));
		expect(root.querySelector(".persian-calendar-timeline__status")).toBeNull();
		const visibleResultText = root
			.querySelector(".persian-calendar-timeline__results")
			?.children.filter((child) => !child.classes.has("persian-calendar-timeline__announcement"))
			.map((child) => child.textContent)
			.join(" ");
		expect(visibleResultText).not.toMatch(/notes shown|More to check/);
		expect(cards()).toHaveLength(20);
		expect(cachedRead).toHaveBeenCalledTimes(20);
		more()?.click();
		more()?.click();
		await vi.waitFor(() => expect(status()).toBe("25 notes shown"));
		expect(cards()).toHaveLength(25);
		expect(cachedRead.mock.calls.map(([file]) => file.basename)).toEqual(
			Array.from({ length: 25 }, (_, index) => String(25 - index)),
		);
		expect(more()?.hidden).toBe(true);
	});

	it("reuses bounded previews for warm state changes and invalidates them on source refresh", async () => {
		const { view, root, status, cachedRead } = harness([makeNote(1, "full note")]);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("1 note shown"));
		root.querySelector(".persian-calendar-timeline__sort")?.click();
		await vi.waitFor(() =>
			expect(root.querySelector(".persian-calendar-timeline__sort")?.attributes["data-icon"]).toBe(
				"arrow-down",
			),
		);
		await vi.waitFor(() => expect(status()).toBe("1 note shown"));
		expect(cachedRead).toHaveBeenCalledOnce();
		view.refresh();
		await vi.waitFor(() => expect(status()).toBe("1 note shown"));
		expect(cachedRead).toHaveBeenCalledTimes(2);
	});

	it("updates global visibility without changing the selected category's content when it remains visible", async () => {
		const { view, cachedRead, root, setting, status } = harness([makeNote(1, "full note")]);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("1 note shown"));
		setting.timeline.visibleCategories = ["all"];
		view.refreshPreferences();
		expect(root.querySelector(".persian-calendar-timeline__filters")?.children).toHaveLength(1);
		expect(view.getState().category).toBe("all");
		expect(cachedRead).toHaveBeenCalledOnce();
		setting.timeline.visibleCategories = ["lists"];
		view.refreshPreferences();
		await vi.waitFor(() => expect(status()).toBe("No items found"));
		expect(view.getState().category).toBe("lists");
	});
});

describe("Timeline search", () => {
	it("reads each small match once on a cold 200-note search refresh", async () => {
		const notes = Array.from({ length: 200 }, (_, i) => makeNote(i + 1, "match " + i));
		const { view, root, status, cards, cachedRead } = harness(notes);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("20 notes shown"));
		root.querySelector(".persian-calendar-timeline__search-button")?.click();
		root.querySelector("input")?.enter("match");
		await vi.waitFor(() => expect(status()).toBe("200 matching notes"));
		cachedRead.mockClear();
		view.refresh();
		await vi.waitFor(() => expect(status()).toBe("200 matching notes"));
		expect(
			new Set(
				cards().map(
					(card) => card.querySelector(".persian-calendar-timeline__note-filename")?.textContent,
				),
			).size,
		).toBe(20);
		expect(cachedRead).toHaveBeenCalledTimes(200);
		expect(view["previewCache"].size).toBeLessThanOrEqual(128);
	});
	it("toggles localized search fields and clears queries while retaining other filters", async () => {
		const { view, root, status, cards, setting } = harness([
			makeNote(1, "> [!note] One"),
			makeNote(2, "> [!note] Two"),
			makeNote(3, "Plain text"),
			{
				...makeNote(4, "> [!note] Weekly"),
				info: { type: "weekly", weekYear: 1405, weekNumber: 1, anchor: { jy: 1405, jm: 1, jd: 1 } },
			},
		]);
		setting.timeline.oldestFirst = true;
		const state = { category: "callouts", noteKinds: ["daily"] };
		await view.setState(state, {} as ViewStateResult);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("2 notes shown"));
		const button = root.querySelector(".persian-calendar-timeline__search-button");
		const panel = root.querySelector(".persian-calendar-timeline__search-controls");
		const fields = panel?.querySelectorAll("input") ?? [];
		const labels = () => panel?.querySelectorAll("span").map((label) => label.textContent);
		expect(panel?.hidden).toBe(true);
		expect(button?.attributes).toMatchObject({
			"data-icon": "search",
			"aria-expanded": "false",
			"aria-label": "Search",
		});
		expect(labels()).toEqual(["Include", "Exclude"]);
		expect(fields.map((field) => field.dir)).toEqual(["ltr", "ltr"]);
		button?.click();
		expect(panel?.hidden).toBe(false);
		expect(button?.attributes["aria-expanded"]).toBe("true");
		fields[0].enter("note");
		fields[1].enter("One");
		await vi.waitFor(() => expect(status()).toBe("1 matching note"));
		button?.click();
		expect(panel?.hidden).toBe(true);
		expect(button?.attributes["aria-expanded"]).toBe("false");
		expect(fields.map((field) => field.value)).toEqual(["", ""]);
		expect(status()).toBe("Loading…");
		await vi.waitFor(() => expect(status()).toBe("2 notes shown"));
		expect(view.getState()).toEqual(state);
		expect(
			cards().map(
				(card) => card.querySelector(".persian-calendar-timeline__note-filename")?.textContent,
			),
		).toEqual(["1", "2"]);
		expect(root.querySelector(".persian-calendar-timeline__match-count")?.textContent).toBe("");
		setLocal("fa");
		view.refresh();
		await vi.waitFor(() => expect(status()).toBe("۲ یادداشت نمایش داده شده"));
		expect(root.dir).toBe("rtl");
		expect(fields.map((field) => field.dir)).toEqual(["rtl", "rtl"]);
		expect(labels()).toEqual(["شامل", "به‌جز"]);
		expect(button?.attributes["aria-label"]).toBe("جست‌وجو");
		button?.click();
		expect(fields.map((field) => field.value)).toEqual(["", ""]);
		fields[0].enter("missing");
		fields[1].enter("Two");
		button?.click();
		expect(status()).toBe("در حال بارگیری…");
		await vi.waitFor(() => expect(status()).toBe("۲ یادداشت نمایش داده شده"));
		expect(fields.map((field) => field.value)).toEqual(["", ""]);
	});

	it("combines included and excluded text and tags, with a total across pages", async () => {
		const work = {
			frontmatter: {
				tags: ["work/meeting"],
				position: { start: { line: 0, col: 0, offset: 0 }, end: { line: 0, col: 0, offset: 0 } },
			},
		};
		const notes = Array.from({ length: 20 }, (_, index) =>
			makeNote(index + 1, "کتاب خواندم", work),
		);
		notes[0].source += "\n\n> [!note] Unrelated callout";
		const outside = makeNote(21, "کتاب خواندم", work);
		outside.info = { type: "daily", jy: 1405, jm: 2, jd: 1 };
		const { view, root, cards, status, more } = harness([
			...notes,
			outside,
			makeNote(22, "کتاب خواندم Draft", work),
			makeNote(23, "کتاب خواندم", { frontmatter: { ...work.frontmatter, tags: ["workshop"] } }),
			makeNote(24, "Unrelated text", work),
			makeNote(25, "کتاب خواندم", {
				frontmatter: { ...work.frontmatter, tags: ["work", "private/personal"] },
			}),
		]);
		await view.onOpen();
		root.querySelector(".persian-calendar-timeline__search-button")?.click();
		const [include, exclude] = root.querySelectorAll("input");
		include.enter("كتاب #WORK");
		exclude.enter("draft #private");
		await vi.waitFor(() => expect(status()).toBe("21 matching notes"));
		expect(root.querySelector(".persian-calendar-timeline__match-count")?.textContent).toBe(
			"21 matching notes",
		);
		expect(cards()).toHaveLength(20);
		more()?.click();
		await vi.waitFor(() => expect(cards()).toHaveLength(21));
		await vi.waitFor(() => expect(more()?.hidden).toBe(true));
		expect(status()).toBe("21 matching notes");
		root
			.querySelectorAll("button")
			.find((button) => button.textContent === "Callouts")
			?.click();
		await vi.waitFor(() => expect(status()).toBe("No items found"));
	});

	it("discards a pending search when the active journal changes", async () => {
		const personal = makeNote(1, "shared"),
			work = makeNote(2, "shared");
		personal.file.path = "D/1405-01-01.md";
		work.file.path = "Work/D/1405-01-02.md";
		personal.file.basename = "1405-01-01";
		work.file.basename = "1405-01-02";
		const { view, root, cards, status, cachedRead, plugin } = harness([personal, work], true);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("1 note shown"));
		root.querySelector(".persian-calendar-timeline__search-button")?.click();
		root.querySelector("input")?.enter("shared");
		const held = deferred<string>();
		cachedRead.mockImplementationOnce(() => held.promise);
		view.refresh();
		await vi.waitFor(() => expect(cachedRead).toHaveBeenCalledTimes(2));
		plugin.activeProfileId = "work";
		view.refresh();
		await vi.waitFor(() => expect(status()).toBe("1 matching note"));
		held.resolve("shared");
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(
			cards().map(
				(card) => card.querySelector(".persian-calendar-timeline__note-filename")?.textContent,
			),
		).toEqual(["1405-01-02"]);
	});
	it("discards in-flight search results when the query changes", async () => {
		const { view, root, cards, status, cachedRead } = harness([
			makeNote(1, "One"),
			makeNote(2, "Two"),
		]);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("2 notes shown"));
		root.querySelector(".persian-calendar-timeline__search-button")?.click();
		const oldRead = deferred<string>();
		cachedRead.mockImplementationOnce(() => oldRead.promise);
		root.querySelector("input")?.enter("One");
		view.refresh();
		root.querySelector("input")?.enter("Two");
		await vi.waitFor(() => expect(status()).toBe("1 matching note"));
		oldRead.resolve("One");
		await oldRead.promise;
		expect(
			cards().map(
				(card) => card.querySelector(".persian-calendar-timeline__note-filename")?.textContent,
			),
		).toEqual(["2"]);
	});
});

describe("Timeline filter modal", () => {
	it("contains only note-type toggle chips and category customization and applies changes", async () => {
		const preferences = structuredClone(DEFAULT_SETTING.timeline);
		const commit = vi.fn(async () => {});
		const modal = new FilterModal({} as App, { noteKinds: [...kinds], preferences }, commit);
		modal.onOpen();
		const root = modal.contentEl as unknown as TestNode;
		const sections = root.querySelectorAll("fieldset");
		expect(sections.map((section) => section.querySelector("legend")?.textContent)).toEqual([
			"Periodic note types",
			"Category customization",
		]);
		expect(root.querySelectorAll("input")).toHaveLength(5);
		expect(root.querySelectorAll("select")).toHaveLength(0);
		const noteTypes = sections[0].querySelectorAll(".persian-calendar-timeline-modal__kind");
		expect(noteTypes).toHaveLength(kinds.length);
		expect(noteTypes.every((button) => button.attributes["aria-pressed"] === "true")).toBe(true);
		for (const button of noteTypes.slice(1)) button.click();
		expect(noteTypes[0].attributes["aria-pressed"]).toBe("true");
		expect(noteTypes[0].disabled).toBe(true);
		expect(
			noteTypes.slice(1).every((button) => button.attributes["aria-pressed"] === "false"),
		).toBe(true);
		noteTypes[1].click();
		expect(noteTypes[0].disabled).toBe(false);
		expect(noteTypes[1].attributes["aria-pressed"]).toBe("true");
		noteTypes[1].click();
		expect(noteTypes[0].disabled).toBe(true);
		const categories = sections[1].querySelectorAll("input");
		categories[0].change(false);
		const move = sections[1]
			.querySelectorAll("button")
			.find((button) => button.attributes["aria-label"] === "Move earlier Tasks");
		expect(move).toBeDefined();
		move?.click();
		root
			.querySelectorAll("button")
			.find((button) => button.textContent === "Apply")
			?.click();
		await vi.waitFor(() => expect(commit).toHaveBeenCalledOnce());
		expect(commit).toHaveBeenCalledWith({
			noteKinds: ["daily"],
			preferences: {
				visibleCategories: ["tasks", "lists", "callouts", "media"],
				categoryOrder: ["tasks", "all", "lists", "callouts", "media"],
				oldestFirst: false,
			},
		});
		expect(preferences).toEqual(DEFAULT_SETTING.timeline);
	});
});

describe("Timeline collapsible note previews", () => {
	function mockRenderHeights(heights: Record<string, number>) {
		render.mockImplementation(async (_app: unknown, markdown: string, body: unknown) => {
			const el = body as TestNode;
			const height =
				Object.entries(heights).find(([needle]) => markdown.includes(needle))?.[1] ?? 100;
			el.scrollHeight = height;
		});
	}

	function cardToggle(card: TestNode) {
		return card.querySelector(".persian-calendar-timeline__preview-toggle");
	}

	function toggleLabel(card: TestNode) {
		return cardToggle(card)?.querySelector(".persian-calendar-timeline__preview-toggle-label")
			?.textContent;
	}

	it("truncates overflowing previews across all periodic note types while leaving short notes unclipped", async () => {
		const infos: TPeriodicNoteInfo[] = [
			{ type: "daily", jy: 1405, jm: 1, jd: 5 },
			{ type: "weekly", weekYear: 1405, weekNumber: 1, anchor: { jy: 1405, jm: 1, jd: 4 } },
			{ type: "monthly", jy: 1405, jm: 1 },
			{ type: "seasonal", jy: 1405, seasonNumber: 1 },
			{ type: "yearly", jy: 1405 },
		];
		const notes = infos.map((info, index) => ({
			...makeNote(index + 1, info.type === "weekly" ? "short-weekly" : `long-${info.type}`),
			info,
		}));
		mockRenderHeights({
			"long-daily": 420,
			"short-weekly": 120,
			"long-monthly": 360,
			"long-seasonal": 500,
			"long-yearly": 310,
		});
		const { view, cards, status } = harness(notes);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("5 notes shown"));

		expect(cards()).toHaveLength(5);
		// Notes are sorted newest-first: daily (5) -> weekly (4) -> monthly (3) -> seasonal (2) -> yearly (1)
		const [dailyCard, weeklyCard, monthlyCard, seasonalCard, yearlyCard] = cards();
		for (const overflowingCard of [dailyCard, monthlyCard, seasonalCard, yearlyCard]) {
			const toggle = cardToggle(overflowingCard);
			const wrap = overflowingCard.querySelector(".persian-calendar-timeline__preview-wrap");
			expect(overflowingCard.classes.has("persian-calendar-timeline__note--truncated")).toBe(true);
			expect(overflowingCard.classes.has("persian-calendar-timeline__note--expanded")).toBe(false);
			expect(toggle?.hidden).toBe(false);
			expect(toggle?.attributes["aria-expanded"]).toBe("false");
			expect(toggle?.attributes["aria-controls"]).toBe(wrap?.attributes.id);
			expect(toggleLabel(overflowingCard)).toBe("Show more");
		}
		expect(weeklyCard.classes.has("persian-calendar-timeline__note--truncated")).toBe(false);
		expect(weeklyCard.classes.has("persian-calendar-timeline__note--expanded")).toBe(false);
		expect(cardToggle(weeklyCard)?.hidden).toBe(true);
	});

	it("expands and collapses notes independently without re-rendering and supports localized labels", async () => {
		const notes = [makeNote(1, "long-one"), makeNote(2, "long-two"), makeNote(3, "short-three")];
		mockRenderHeights({ "long-one": 400, "long-two": 350, "short-three": 140 });
		const { view, cards, status, cachedRead } = harness(notes);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("3 notes shown"));

		render.mockClear();
		cachedRead.mockClear();

		const [card3, card2, card1] = cards();
		expect(cardToggle(card3)?.hidden).toBe(true);

		cardToggle(card2)?.click();
		expect(card2.classes.has("persian-calendar-timeline__note--expanded")).toBe(true);
		expect(card2.classes.has("persian-calendar-timeline__note--truncated")).toBe(true);
		expect(cardToggle(card2)?.attributes["aria-expanded"]).toBe("true");
		expect(toggleLabel(card2)).toBe("Show less");
		expect(card1.classes.has("persian-calendar-timeline__note--expanded")).toBe(false);

		cardToggle(card1)?.click();
		expect(card1.classes.has("persian-calendar-timeline__note--expanded")).toBe(true);
		expect(card2.classes.has("persian-calendar-timeline__note--expanded")).toBe(true);
		expect(render).not.toHaveBeenCalled();
		expect(cachedRead).not.toHaveBeenCalled();

		setLocal("fa");
		view.refreshPreferences();
		expect(toggleLabel(card1)).toBe("نمایش کمتر");
		expect(toggleLabel(card2)).toBe("نمایش کمتر");

		cardToggle(card2)?.click();
		expect(card2.classes.has("persian-calendar-timeline__note--expanded")).toBe(false);
		expect(cardToggle(card2)?.attributes["aria-expanded"]).toBe("false");
		expect(toggleLabel(card2)).toBe("نمایش کامل");
		expect(card1.classes.has("persian-calendar-timeline__note--expanded")).toBe(true);
	});

	it("respects a configurable internal maximum height and isolates expansion state per timeline host", async () => {
		const notes = [makeNote(1, "medium-note")];
		mockRenderHeights({ "medium-note": 180 });
		const hostDefault = harness(notes);
		const hostCompact = harness(notes, false, { previewMaxHeight: 120 });

		await hostDefault.view.onOpen();
		await hostCompact.view.onOpen();
		await vi.waitFor(() => expect(hostDefault.status()).toBe("1 note shown"));
		await vi.waitFor(() => expect(hostCompact.status()).toBe("1 note shown"));

		expect(hostCompact.root.cssProps["--persian-calendar-timeline-preview-max-height"]).toBe(
			"120px",
		);
		expect(cardToggle(hostDefault.cards()[0])?.hidden).toBe(true);
		expect(cardToggle(hostCompact.cards()[0])?.hidden).toBe(false);

		// Two hosts with the same compact max height keep independent expansion state.
		const hostCompactTwo = harness(notes, false, { previewMaxHeight: 120 });
		await hostCompactTwo.view.onOpen();
		await vi.waitFor(() => expect(hostCompactTwo.status()).toBe("1 note shown"));

		cardToggle(hostCompact.cards()[0])?.click();
		expect(hostCompact.cards()[0].classes.has("persian-calendar-timeline__note--expanded")).toBe(
			true,
		);
		expect(hostCompactTwo.cards()[0].classes.has("persian-calendar-timeline__note--expanded")).toBe(
			false,
		);
	});

	it("preserves expansion across sort and search while clearing on profile switch", async () => {
		const personal = makeNote(1, "shared long-one");
		const personalTwo = makeNote(2, "shared long-two");
		const work = makeNote(3, "shared long-work");
		personal.file.path = "D/1405-01-01.md";
		personal.file.basename = "1405-01-01";
		personalTwo.file.path = "D/1405-01-02.md";
		personalTwo.file.basename = "1405-01-02";
		work.file.path = "Work/D/1405-01-03.md";
		work.file.basename = "1405-01-03";
		mockRenderHeights({ "long-one": 420, "long-two": 420, "long-work": 420 });

		const { view, root, cards, status, plugin } = harness([personal, personalTwo, work], true);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("2 notes shown"));

		cardToggle(cards()[0])?.click();
		expect(cards()[0].querySelector(".persian-calendar-timeline__note-filename")?.textContent).toBe(
			"1405-01-02",
		);
		expect(cards()[0].classes.has("persian-calendar-timeline__note--expanded")).toBe(true);

		// Toggling sort preserves the expanded note in its new position.
		root.querySelector(".persian-calendar-timeline__sort")?.click();
		await vi.waitFor(() =>
			expect(
				cards()[0].querySelector(".persian-calendar-timeline__note-filename")?.textContent,
			).toBe("1405-01-01"),
		);
		expect(cards()[0].classes.has("persian-calendar-timeline__note--expanded")).toBe(false);
		expect(cards()[1].classes.has("persian-calendar-timeline__note--expanded")).toBe(true);

		// Search matches content inside truncated notes and keeps expansion working.
		root.querySelector(".persian-calendar-timeline__search-button")?.click();
		root.querySelector("input")?.enter("long-one");
		await vi.waitFor(() => expect(status()).toBe("1 matching note"));
		expect(cardToggle(cards()[0])?.hidden).toBe(false);
		cardToggle(cards()[0])?.click();
		expect(cards()[0].classes.has("persian-calendar-timeline__note--expanded")).toBe(true);

		// Switching profiles resets expanded state.
		root.querySelector(".persian-calendar-timeline__search-button")?.click();
		await vi.waitFor(() => expect(status()).toBe("2 notes shown"));
		plugin.activeProfileId = "work";
		view.refresh();
		await vi.waitFor(() => expect(status()).toBe("1 note shown"));
		expect(cards()[0].classes.has("persian-calendar-timeline__note--expanded")).toBe(false);
		plugin.activeProfileId = "default";
		view.refresh();
		await vi.waitFor(() => expect(status()).toBe("2 notes shown"));
		expect(cards()[0].classes.has("persian-calendar-timeline__note--expanded")).toBe(false);
		expect(cards()[1].classes.has("persian-calendar-timeline__note--expanded")).toBe(false);
	});

	it("preserves scroll position naturally when expanding and collapsing long notes", async () => {
		const notes = [makeNote(1, "long-one")];
		mockRenderHeights({ "long-one": 900 });
		const { view, root, cards, status } = harness(notes);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("1 note shown"));

		const card = cards()[0];
		const toggle = cardToggle(card)!;
		const docTop = { entry: 150, expandedHeight: 900, collapsedHeight: 280 };
		const rectFor = (top: number, height: number) => ({
			top,
			bottom: top + height,
			height,
			left: 0,
			right: 300,
			width: 300,
		});
		root.getBoundingClientRect = () => rectFor(100, 600);
		card.getBoundingClientRect = () => {
			const expanded = card.classes.has("persian-calendar-timeline__note--expanded");
			return rectFor(
				100 + docTop.entry - root.scrollTop,
				expanded ? docTop.expandedHeight : docTop.collapsedHeight,
			);
		};
		toggle.getBoundingClientRect = () => {
			const expanded = card.classes.has("persian-calendar-timeline__note--expanded");
			const cardHeight = expanded ? docTop.expandedHeight : docTop.collapsedHeight;
			return rectFor(100 + docTop.entry + cardHeight - 32 - root.scrollTop, 32);
		};

		// Expanding keeps scrollTop anchored at the note top.
		root.scrollTop = 100;
		toggle.click();
		expect(root.scrollTop).toBe(100);

		// User scrolls deep inside the expanded note so the note top is above the viewport.
		// Collapsing keeps the toggle button anchored near the viewport position instead of jumping past the note.
		root.scrollTop = 650;
		toggle.click();
		// Button doc Y moved from (150 + 900 - 32 = 1018) to (150 + 280 - 32 = 398), delta = -620 -> scrollTop = 30
		expect(root.scrollTop).toBe(30);
	});

	it("updates overflow state via ResizeObserver when layout size changes and disconnects on close", async () => {
		const observed = new Map<unknown, ResizeObserverCallback>();
		const disconnect = vi.fn();
		class MockResizeObserver {
			constructor(readonly cb: ResizeObserverCallback) {}
			observe(target: Element) {
				observed.set(target, this.cb);
			}
			unobserve() {}
			disconnect() {
				disconnect();
			}
		}
		vi.stubGlobal("ResizeObserver", MockResizeObserver);

		const notes = [makeNote(1, "dynamic-note")];
		mockRenderHeights({ "dynamic-note": 120 });
		const { view, cards, status } = harness(notes);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("1 note shown"));

		const card = cards()[0];
		const body = card.querySelector(".persian-calendar-timeline__preview")!;
		expect(cardToggle(card)?.hidden).toBe(true);

		// Simulate an async image load / sidebar narrowing increasing content height past max height.
		body.scrollHeight = 420;
		const cb = observed.get(body);
		expect(cb).toBeDefined();
		cb?.(
			[{ target: body as unknown as globalThis.Element } as ResizeObserverEntry],
			{} as ResizeObserver,
		);
		expect(card.classes.has("persian-calendar-timeline__note--truncated")).toBe(true);
		expect(cardToggle(card)?.hidden).toBe(false);

		// Expanding and then widening the sidebar so the note fits hides the toggle again.
		cardToggle(card)?.click();
		expect(card.classes.has("persian-calendar-timeline__note--expanded")).toBe(true);
		body.scrollHeight = 160;
		cb?.(
			[{ target: body as unknown as globalThis.Element } as ResizeObserverEntry],
			{} as ResizeObserver,
		);
		expect(card.classes.has("persian-calendar-timeline__note--truncated")).toBe(false);
		expect(card.classes.has("persian-calendar-timeline__note--expanded")).toBe(false);
		expect(cardToggle(card)?.hidden).toBe(true);

		await view.onClose();
		expect(disconnect).toHaveBeenCalled();
	});

	it("animates dynamic heights independently on expand/collapse and cleans up on transitionend or fallback timeout", async () => {
		vi.useFakeTimers();
		vi.stubGlobal("getComputedStyle", (el: TestNode) => ({
			maxBlockSize: el.cssProps["--persian-calendar-timeline-preview-animate-height"] || "240px",
			fontSize: "16px",
			getPropertyValue: (prop: string) =>
				prop === "--persian-calendar-timeline-preview-max-height" ? "240px" : "",
		}));

		const notes = [makeNote(1, "tall-one"), makeNote(2, "medium-two")];
		mockRenderHeights({ "tall-one": 1120, "medium-two": 460 });
		const { view, cards, status } = harness(notes);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("2 notes shown"));

		const [cardTwo, cardOne] = cards();
		const rectFor = (height: number) => ({
			top: 0,
			bottom: height,
			height,
			left: 0,
			right: 300,
			width: 300,
		});
		const wrapTwo = cardTwo.querySelector(".persian-calendar-timeline__preview-wrap")!;
		const bodyTwo = cardTwo.querySelector(".persian-calendar-timeline__preview")!;
		const wrapOne = cardOne.querySelector(".persian-calendar-timeline__preview-wrap")!;
		const bodyOne = cardOne.querySelector(".persian-calendar-timeline__preview")!;

		let currentHeightTwo = 240;
		let currentHeightOne = 240;
		wrapTwo.getBoundingClientRect = () => rectFor(currentHeightTwo);
		bodyTwo.getBoundingClientRect = () => rectFor(460);
		wrapOne.getBoundingClientRect = () => rectFor(currentHeightOne);
		bodyOne.getBoundingClientRect = () => rectFor(1120);

		// Expand first note -> animates from 240px to its dynamic height 460px.
		cardToggle(cardTwo)?.click();
		expect(cardTwo.classes.has("persian-calendar-timeline__note--expanded")).toBe(true);
		expect(cardTwo.classes.has("persian-calendar-timeline__note--animating")).toBe(true);
		expect(wrapTwo.cssProps["--persian-calendar-timeline-preview-animate-height"]).toBe("460px");

		// Expand second note independently while first is still animating.
		cardToggle(cardOne)?.click();
		expect(cardOne.classes.has("persian-calendar-timeline__note--expanded")).toBe(true);
		expect(cardOne.classes.has("persian-calendar-timeline__note--animating")).toBe(true);
		expect(wrapOne.cssProps["--persian-calendar-timeline-preview-animate-height"]).toBe("1120px");

		// Unrelated child transitionend does not prematurely finish animation.
		bodyTwo.dispatchEvent({
			type: "transitionend",
			target: bodyTwo,
			propertyName: "max-block-size",
		});
		expect(cardTwo.classes.has("persian-calendar-timeline__note--animating")).toBe(true);

		// Mask alpha transitionend does not prematurely finish height animation.
		wrapTwo.dispatchEvent({
			type: "transitionend",
			target: wrapTwo,
			propertyName: "--persian-calendar-timeline-preview-mask-alpha",
		});
		expect(cardTwo.classes.has("persian-calendar-timeline__note--animating")).toBe(true);

		// Completing max-block-size transition cleans up animating state on note 2 only.
		currentHeightTwo = 460;
		wrapTwo.dispatchEvent({
			type: "transitionend",
			target: wrapTwo,
			propertyName: "max-block-size",
		});
		expect(cardTwo.classes.has("persian-calendar-timeline__note--animating")).toBe(false);
		expect(wrapTwo.cssProps["--persian-calendar-timeline-preview-animate-height"]).toBe("");
		expect(cardOne.classes.has("persian-calendar-timeline__note--animating")).toBe(true);

		// Interrupting note 1 mid-expand reverses smoothly from its current rendered height (780px -> 240px).
		currentHeightOne = 780;
		cardToggle(cardOne)?.click();
		expect(cardOne.classes.has("persian-calendar-timeline__note--expanded")).toBe(false);
		expect(cardOne.classes.has("persian-calendar-timeline__note--animating")).toBe(true);
		expect(wrapOne.cssProps["--persian-calendar-timeline-preview-animate-height"]).toBe("240px");

		// Fallback timer cleans up if transitionend never fires.
		currentHeightOne = 240;
		vi.advanceTimersByTime(400);
		expect(cardOne.classes.has("persian-calendar-timeline__note--animating")).toBe(false);
		expect(wrapOne.cssProps["--persian-calendar-timeline-preview-animate-height"]).toBe("");
	});

	it("tracks scroll anchor smoothly across collapse animation frames and stops if user scrolls", async () => {
		vi.stubGlobal("getComputedStyle", () => ({
			maxBlockSize: "240px",
			fontSize: "16px",
			getPropertyValue: () => "240px",
		}));
		const rafQueue = new Map<number, FrameRequestCallback>();
		let rafId = 0;
		vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
			const id = ++rafId;
			rafQueue.set(id, cb);
			return id;
		});
		vi.stubGlobal("cancelAnimationFrame", (id: number) => {
			rafQueue.delete(id);
		});

		const notes = [makeNote(1, "long-scroll")];
		mockRenderHeights({ "long-scroll": 900 });
		const { view, root, cards, status } = harness(notes);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("1 note shown"));

		const card = cards()[0];
		const wrap = card.querySelector(".persian-calendar-timeline__preview-wrap")!;
		const body = card.querySelector(".persian-calendar-timeline__preview")!;
		const toggle = cardToggle(card)!;

		let wrapHeight = 240;
		const rectFor = (top: number, height: number) => ({
			top,
			bottom: top + height,
			height,
			left: 0,
			right: 300,
			width: 300,
		});
		root.clientHeight = 600;
		root.scrollHeight = 1400;
		root.getBoundingClientRect = () => rectFor(100, 600);
		card.getBoundingClientRect = () => rectFor(100 + 150 - root.scrollTop, wrapHeight + 40);
		wrap.getBoundingClientRect = () => rectFor(100 + 150 + 24 - root.scrollTop, wrapHeight);
		body.getBoundingClientRect = () => rectFor(0, 900);
		toggle.getBoundingClientRect = () => rectFor(100 + 150 + wrapHeight + 8 - root.scrollTop, 32);

		// Expand immediately finishes via transitionend.
		cardToggle(card)?.click();
		wrapHeight = 900;
		wrap.dispatchEvent({ type: "transitionend", target: wrap, propertyName: "max-block-size" });
		expect(rafQueue.size).toBe(0);

		// User scrolls deep inside expanded note so header is above viewport.
		root.scrollTop = 650;
		cardToggle(card)?.click();
		expect(rafQueue.size).toBe(1);

		// Frame 1: wrap shrinks from 900 -> 570 (-330px); scrollTop follows smoothly without jump.
		wrapHeight = 570;
		const frame1 = [...rafQueue.values()][0];
		rafQueue.clear();
		frame1(16);
		expect(root.scrollTop).toBe(320);
		expect(rafQueue.size).toBe(1);

		// Frame 2: wrap shrinks from 570 -> 240 (-330px); scrollTop follows to 0 (clamped at 0).
		wrapHeight = 240;
		const frame2 = [...rafQueue.values()][0];
		rafQueue.clear();
		frame2(32);
		expect(root.scrollTop).toBe(0);

		wrap.dispatchEvent({ type: "transitionend", target: wrap, propertyName: "max-block-size" });
		expect(rafQueue.size).toBe(0);

		// If the user manually scrolls mid-animation, rAF anchor tracking stops immediately.
		wrapHeight = 240;
		cardToggle(card)?.click();
		expect(rafQueue.size).toBe(1);
		root.scrollTop = 120;
		const userScrollFrame = [...rafQueue.values()][0];
		rafQueue.clear();
		userScrollFrame(16);
		expect(root.scrollTop).toBe(120);
		expect(rafQueue.size).toBe(0);
	});

	it("respects prefers-reduced-motion by skipping height transitions", async () => {
		vi.stubGlobal("getComputedStyle", () => ({
			maxBlockSize: "240px",
			fontSize: "16px",
			getPropertyValue: () => "240px",
		}));
		vi.stubGlobal("matchMedia", (query: string) => ({
			matches: query === "(prefers-reduced-motion: reduce)",
		}));

		const notes = [makeNote(1, "reduced-motion-note")];
		mockRenderHeights({ "reduced-motion-note": 600 });
		const { view, cards, status } = harness(notes);
		await view.onOpen();
		await vi.waitFor(() => expect(status()).toBe("1 note shown"));

		const card = cards()[0];
		const wrap = card.querySelector(".persian-calendar-timeline__preview-wrap")!;
		wrap.getBoundingClientRect = () => ({
			top: 0,
			bottom: 240,
			height: 240,
			left: 0,
			right: 300,
			width: 300,
		});

		cardToggle(card)?.click();
		expect(card.classes.has("persian-calendar-timeline__note--expanded")).toBe(true);
		expect(card.classes.has("persian-calendar-timeline__note--animating")).toBe(false);
		expect(wrap.cssProps["--persian-calendar-timeline-preview-animate-height"]).toBeUndefined();
	});
});
