import type { App, ListItemCache, WorkspaceLeaf } from "obsidian";
import { TFile } from "obsidian";
import { setLocal } from "src/languages";
import TasksDashboard from "src/templates/TasksDashboard";
import type NoteService from "src/services/NoteService";
import TaskIndex from "src/services/TaskIndex";
import {
	compareTasks,
	formatTaskDate,
	parseTaskLine,
	taskStatus,
} from "src/services/TaskIndex/model";
import { gregorianToCalendarDate } from "src/utils/dateUtils";

function date(day: number) {
	return gregorianToCalendarDate(2027, 3, day);
}

describe("task model", () => {
	it("reads open checkbox lines, including nested lists, and displays Gregorian Tasks dates in Jalali", () => {
		const task = parseTaskLine("  > 1. [ ] Call customer ⏳ 2027-03-20 📅 2027-03-21", 7)!;
		expect(task.text).toBe("Call customer");
		expect(task.line).toBe(7);
		expect(formatTaskDate(task.due!, "en")).toBe("1406-01-01");
		expect(formatTaskDate(task.due!, "fa")).toBe("۱۴۰۶-۰۱-۰۱");
		expect(task.scheduled!.compare(date(20))).toBe(0);
	});

	it.each([
		"- [x] finished",
		"- [X] finished",
		"- [/] custom",
		"- normal bullet",
		"- [ ] ",
		"some [ ] text",
	])("ignores %s", (line) => {
		expect(parseTaskLine(line, 0)).toBeUndefined();
	});

	it("leaves ambiguous and invalid dates visible, including non-leap day", () => {
		const task = parseTaskLine("- [ ] Task 📅 2027-02-29 ⏳ 2027-03-20 ⏳ 2027-03-21", 0)!;
		expect(task.due).toBeUndefined();
		expect(task.scheduled).toBeUndefined();
		expect(task.text).toContain("2027-02-29");
		expect(parseTaskLine("- [ ] valid 📅 2028-02-29", 0)?.due?.day).toBe(29);
		expect(parseTaskLine("- [ ] invalid 📅 2027-13-01", 0)?.due).toBeUndefined();
		expect(parseTaskLine("- [ ] invalid 📅 2027-01-00", 0)?.due).toBeUndefined();
		expect(parseTaskLine("- [ ] ambiguous 📅 2027-03-21 📅", 0)?.due).toBeUndefined();
	});

	it("does not interpret field-looking text in inline code and links", () => {
		const task = parseTaskLine(
			"- [ ] Fix `📅 2027-03-20` [[Log 📅 2027-03-22]] [anchor 📅 2027-03-23 more](url) 📅 2027-03-21",
			0,
		)!;
		expect(task.due?.compare(date(21))).toBe(0);
		expect(task.text).toContain("`📅 2027-03-20`");
		expect(task.text).toContain("[[Log 📅 2027-03-22]]");
	});

	it("groups overdue deadlines, ready work, future dates and undated tasks without overlaps", () => {
		const today = date(21);
		const overdue = { scheduled: date(22), due: date(20) };
		const dueToday = { due: today };
		const ready = { scheduled: date(20), due: date(22) };
		const upcoming = { scheduled: date(22) };
		expect(taskStatus(overdue, today)).toBe("overdue");
		expect(taskStatus(dueToday, today)).toBe("today");
		expect(taskStatus(ready, today)).toBe("today");
		expect(taskStatus(upcoming, today)).toBe("upcoming");
		expect(taskStatus({}, today)).toBe("undated");
		expect([{}, upcoming, dueToday, overdue].sort((a, b) => compareTasks(a, b, today))).toEqual([
			overdue,
			dueToday,
			upcoming,
			{},
		]);
	});
});

function harness() {
	const makeFile = (path: string) => Object.assign(new TFile(), { path });
	const personal = makeFile("Personal/Daily/1406-01-01.md");
	const work = makeFile("Work/Daily/1406-01-01.md");
	const empty = makeFile("Personal/Daily/1406-01-02.md");
	const noteDate = { jy: 1406, jm: 1, jd: 1 };
	const noteMap = new Map([
		[personal, "- [ ] Home\r\n- [x] finished\r\n    - [ ] Nested\r\n- [/] custom"],
		[work, "- [ ] Work"],
		[empty, "- normal"],
	]);
	const meta = (line: number, task?: string) =>
		({ task, position: { start: { line } } }) as ListItemCache;
	const cachedRead = vi.fn(async (file: TFile) => noteMap.get(file) ?? "");
	const app = {
		metadataCache: {
			getFileCache: (file: TFile) => ({
				listItems:
					file === personal
						? [meta(0, " "), meta(1, " "), meta(2, " "), meta(2, " "), meta(3, "/")]
						: file === work
							? [meta(0, " ")]
							: [meta(0)],
			}),
		},
		vault: { cachedRead },
	} as unknown as App;
	const personalService = { valid: true, getDailyNoteFile: vi.fn(() => personal) };
	const workService = { valid: true, getDailyNoteFile: vi.fn(() => work) };
	const root = {
		current: personalService,
		plugin: {
			periodicLinks: {
				dailyNotes: () =>
					root.current === personalService
						? [
								{ file: personal, date: noteDate },
								{ file: empty, date: { ...noteDate, jd: 2 } },
							]
						: [{ file: work, date: noteDate }],
			},
		},
	};
	const taskIndex = new TaskIndex(app, root as unknown as NoteService);
	return {
		personal,
		work,
		empty,
		root,
		personalService,
		workService,
		app,
		taskIndex,
		cachedRead,
		noteMap,
	};
}

describe("read-only active-profile index", () => {
	it("reads only active-profile notes with open tasks, deduplicates metadata, and checks the actual checkbox", async () => {
		const h = harness();
		const personalTasks = await h.taskIndex.load(() => true);
		expect(personalTasks.tasks.map(({ text }) => text)).toEqual(["Home", "Nested"]);
		expect(
			personalTasks.tasks.every(({ file, path }) => file === h.personal && path === file.path),
		).toBe(true);
		expect(h.cachedRead).toHaveBeenCalledExactlyOnceWith(h.personal);
		h.root.current = h.workService;
		expect((await h.taskIndex.load(() => true)).tasks.map(({ text }) => text)).toEqual(["Work"]);
	});

	it("discards in-flight results when profile changes", async () => {
		const h = harness();
		let release!: (value: string) => void;
		h.cachedRead.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					release = resolve;
				}),
		);
		const loading = h.taskIndex.load(() => true);
		h.root.current = h.workService;
		release("- [ ] Home");
		expect((await loading).tasks).toEqual([]);
	});

	it("does not display a renamed or replaced source, and reports read failures", async () => {
		const h = harness();
		h.cachedRead.mockImplementationOnce(async () => {
			h.personal.path = "Other.md";
			return "- [ ] Home";
		});
		expect((await h.taskIndex.load(() => true)).tasks).toEqual([]);
		h.cachedRead.mockRejectedValueOnce(Error("read"));
		expect(await h.taskIndex.load(() => true)).toEqual({ tasks: [], unreadable: 1 });
	});

	it("discards results after dashboard closes", async () => {
		const h = harness();
		let current = true;
		h.cachedRead.mockImplementationOnce(async () => {
			current = false;
			return "- [ ] Home";
		});
		expect((await h.taskIndex.load(() => current)).tasks).toEqual([]);
	});
});

type NodeOptions = { cls?: string; text?: string; attr?: Record<string, string> };
class MockNode {
	children: MockNode[] = [];
	text = "";
	classes = new Set<string>();
	attrs: Record<string, string> = {};
	dir = "";
	private clickHandler?: () => void;

	createEl(_tag: string, options?: NodeOptions) {
		const child = new MockNode();
		if (options?.cls) child.classes.add(options.cls);
		child.text = options?.text ?? "";
		child.attrs = options?.attr ?? {};
		this.children.push(child);
		return child;
	}
	createDiv(options?: NodeOptions) {
		return this.createEl("div", options);
	}
	createSpan(options?: NodeOptions) {
		return this.createEl("span", options);
	}
	addClass(...classes: string[]) {
		for (const cls of classes) this.classes.add(cls);
	}
	empty() {
		this.children = [];
		this.text = "";
	}
	setText(text: string) {
		this.text = text;
	}
	setAttribute(name: string, value: string) {
		this.attrs[name] = value;
	}
	addEventListener(event: string, callback: () => void) {
		if (event === "click") this.clickHandler = callback;
	}
	click() {
		this.clickHandler?.();
	}
	find(predicate: (node: MockNode) => boolean): MockNode | undefined {
		if (predicate(this)) return this;
		for (const child of this.children) {
			const found = child.find(predicate);
			if (found) return found;
		}
	}
}

it("opens dashboard, filters task rows, guards source links on profile changes, and releases subscriptions", async () => {
	const h = harness();
	h.noteMap.set(h.personal, "- [ ] Home 📅 2020-03-21\n- [x] finished\n- [ ] Nested\n- [/] custom");
	const openFile = vi.fn(async () => {});
	const release = vi.fn();
	Object.assign(h.root.plugin, { liveExpression: { subscribe: vi.fn(() => release) } });
	Object.assign(h.app, { workspace: { getLeaf: () => ({ openFile }) } });
	const contentEl = new MockNode();
	const view = new TasksDashboard({} as WorkspaceLeaf, h.root as unknown as NoteService);
	Object.assign(view, { app: h.app, contentEl });
	const descriptions = (text: string) =>
		contentEl.find(
			(node) => node.classes.has("persian-calendar-tasks__description") && node.text === text,
		);
	const overdueButton = () => contentEl.find((node) => node.text.startsWith("Overdue"))!;
	vi.useFakeTimers();
	vi.stubGlobal("window", { setTimeout, clearTimeout });
	try {
		setLocal("en");
		await view.onOpen();
		expect(descriptions("Home")).toBeDefined();
		expect(descriptions("Nested")).toBeDefined();
		expect(contentEl.find((node) => node.text === "1399-01-02")).toBeDefined();
		h.cachedRead.mockClear();
		view.requestRefresh();
		view.requestRefresh();
		view.requestRefresh();
		expect(h.cachedRead).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(150);
		expect(h.cachedRead).toHaveBeenCalledTimes(1);
		overdueButton().click();
		expect(descriptions("Home")).toBeDefined();
		expect(descriptions("Nested")).toBeUndefined();
		const source = contentEl.find((node) => node.classes.has("persian-calendar-tasks__source"))!;
		source.click();
		expect(openFile).toHaveBeenCalledTimes(1);
		h.root.current = h.workService;
		view.requestRefresh();
		expect(descriptions("Home")).toBeUndefined();
		source.click();
		expect(openFile).toHaveBeenCalledTimes(1);
		setLocal("fa");
		await view.refresh();
		expect(contentEl.dir).toBe("rtl");
		expect(descriptions("Home")).toBeUndefined();
		contentEl.find((node) => node.text.startsWith("همهٔ بازها"))!.click();
		expect(descriptions("Work")).toBeDefined();
	} finally {
		await view.onClose();
		vi.unstubAllGlobals();
		vi.useRealTimers();
		setLocal("en");
	}
	expect(release).toHaveBeenCalledTimes(1);
	expect(contentEl.children).toHaveLength(0);
});
