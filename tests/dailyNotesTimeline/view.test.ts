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
		listeners: Record<string, Array<() => void>> = {};
		classes = new Set<string>();
		ownerDocument = { activeElement: null };
		value = "";
		hidden = false;
		disabled = false;
		checked = false;
		dir = "";
		textContent = "";
		constructor(readonly tag = "div") {}
		get childElementCount() {
			return this.children.length;
		}
		addClass(...classes: string[]) {
			for (const cls of classes) this.classes.add(cls);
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
		addEventListener(name: string, fn: () => void) {
			(this.listeners[name] ??= []).push(fn);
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
function harness(notes: Note[], discover = false) {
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
	const plugin = { app, setting, activeProfileId: "default" } as unknown as PersianCalendarPlugin;
	if (discover) {
		plugin.noteService = new NoteService(plugin.app, plugin);
		plugin.periodicLinks = new PeriodicNoteLinker(plugin);
	}
	const view = new DailyNotesTimeline(
		{} as WorkspaceLeaf,
		discover ? plugin.noteService : (service as unknown as NoteService),
		setting,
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
