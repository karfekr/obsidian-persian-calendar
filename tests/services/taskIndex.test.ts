import type { App, ListItemCache, WorkspaceLeaf } from "obsidian";
import { TFile } from "obsidian";
import { DEFAULT_SETTING } from "src/constants";
import DayTasksPanel from "src/templates/TasksDashboard/dayPanel";
import { addTaskForDate, toggleTask } from "src/services/TaskIndex/actions";
import { setLocal } from "src/languages";
import TasksDashboard from "src/templates/TasksDashboard";
import type NoteService from "src/services/NoteService";
import TaskIndex from "src/services/TaskIndex";
import { applySettingsMigrations } from "src/services/SettingsMigration";
import {
	agendaGroup,
	compareTasks,
	formatTaskDate,
	parseCheckboxLine,
	tasksForDay,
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
		vault: {
			cachedRead,
			process: vi.fn(async (file: TFile, updater: (text: string) => string) => {
				const next = updater(noteMap.get(file) ?? "");
				noteMap.set(file, next);
				return next;
			}),
		},
	} as unknown as App;
	const personalService = {
		valid: true,
		getDailyNoteFile: vi.fn((_jy: number, _jm: number, jd: number) =>
			jd === 2 ? empty : personal,
		),
		pathFor: vi.fn(() => personal.path),
	};
	const workService = {
		valid: true,
		getDailyNoteFile: vi.fn(() => work),
		pathFor: vi.fn(() => work.path),
	};
	const root = {
		current: personalService,
		plugin: {
			setting: { ...DEFAULT_SETTING, enableTasks: true },
			refreshTasksDashboard: vi.fn(),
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
	value = "";
	checked = false;
	disabled = false;
	hidden = false;
	private handlers = new Map<string, () => void>();

	createEl(_tag: string, options?: NodeOptions) {
		const child = new MockNode();
		if (options?.cls) for (const cls of options.cls.split(" ")) child.classes.add(cls);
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
		this.handlers.set(event, callback);
	}
	click() {
		this.handlers.get("click")?.();
	}
	change() {
		this.handlers.get("change")?.();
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

describe("interactive task agenda", () => {
	it("groups named dates and includes undated tasks only for their selected daily note", () => {
		const noteDate = { jy: 1406, jm: 1, jd: 1 };
		const personal = { completed: true, noteDate };
		const scheduled = { completed: false, noteDate, scheduled: date(22) };
		const due = { completed: false, noteDate, due: date(20) };
		expect(agendaGroup(personal, date(21), date(27))).toBe("today");
		expect(agendaGroup(scheduled, date(21), date(27))).toBe("thisWeek");
		expect(agendaGroup(due, date(21), date(27))).toBe("overdue");
		expect(tasksForDay([personal, scheduled, due], date(21))).toEqual([personal]);
		expect(tasksForDay([personal, scheduled, due], date(22))).toEqual([scheduled]);
		expect(tasksForDay([personal, scheduled, due], date(20))).toEqual([due]);
		const task = parseCheckboxLine("- [x] Review #work #پروژه `#excluded`", 0)!;
		expect(task.completed).toBe(true);
		expect(task.tags).toEqual(["#work", "#پروژه"]);
		expect(task.editable).toBe(true);
		expect(parseCheckboxLine("- [ ] Repeat 🔁 every week", 0)?.editable).toBe(false);
	});
	it("atomically edits only the exact indexed checkbox and preserves line endings", async () => {
		const h = harness();
		const root = h.root as unknown as NoteService;
		const profile = h.personalService as unknown as NoteService;
		const task = (await h.taskIndex.load(() => true, true)).tasks[0];
		expect(await toggleTask(h.app, root, profile, task, () => true)).toBe(true);
		expect(h.noteMap.get(h.personal)).toBe(
			"- [x] Home\r\n- [x] finished\r\n    - [ ] Nested\r\n- [/] custom",
		);
		expect(await toggleTask(h.app, root, profile, task, () => true)).toBe(false);
		const completed = (await h.taskIndex.load(() => true, true)).tasks[0];
		expect(completed.completed).toBe(true);
		expect(await toggleTask(h.app, root, profile, completed, () => true)).toBe(true);
		expect(h.noteMap.get(h.personal)).toContain("- [ ] Home\r\n");
	});
	it("never edits after a profile switch, feature opt-out or intervening note edit", async () => {
		const h = harness();
		const root = h.root as unknown as NoteService;
		const profile = h.personalService as unknown as NoteService;
		const task = (await h.taskIndex.load(() => true, true)).tasks[0];
		h.root.current = h.workService;
		expect(await toggleTask(h.app, root, profile, task, () => true)).toBe(false);
		h.root.current = h.personalService;
		h.root.plugin.setting.enableTasks = false;
		expect(await toggleTask(h.app, root, profile, task, () => true)).toBe(false);
		h.root.plugin.setting.enableTasks = true;
		h.noteMap.set(h.personal, "- [ ] Unrelated edit\n" + task.snapshot);
		expect(await toggleTask(h.app, root, profile, task, () => true)).toBe(false);
		expect(h.noteMap.get(h.personal)).toContain("- [ ] Home");
	});
	it("adds to the selected day, preserves content, and rejects opt-out, multiline and fenced targets", async () => {
		const h = harness();
		const root = h.root as unknown as NoteService;
		const profile = h.personalService as unknown as NoteService;
		const selection = { jy: 1406, jm: 1, jd: 2 };
		expect(
			await addTaskForDate(h.app, root, profile, selection, "Review #project", () => true),
		).toBe(true);
		expect(h.noteMap.get(h.empty)).toBe("- normal\n- [ ] Review #project\n");
		expect(h.noteMap.get(h.personal)).not.toContain("Review");
		expect(
			await addTaskForDate(h.app, root, profile, selection, "Oops\n- [ ] extra", () => true),
		).toBe(false);
		h.root.plugin.setting.enableTasks = false;
		expect(await addTaskForDate(h.app, root, profile, selection, "No", () => true)).toBe(false);
		h.root.plugin.setting.enableTasks = true;
		h.noteMap.set(h.empty, "```\nexample");
		expect(await addTaskForDate(h.app, root, profile, selection, "No", () => true)).toBe(false);
		expect(h.noteMap.get(h.empty)).toBe("```\nexample");
	});
	it("renders selected-day tasks and progress, clears another day's results and disables the index when off", async () => {
		const h = harness();
		const host = new MockNode();
		const panel = new DayTasksPanel(
			host as unknown as HTMLElement,
			h.app,
			h.root as unknown as NoteService,
		);
		try {
			await vi.waitFor(() =>
				expect(host.find((node) => node.text === "No tasks for this day.")).toBeDefined(),
			);
			panel.selectDay({ jy: 1406, jm: 1, jd: 1 });
			expect(host.find((node) => node.text === "Home")).toBeDefined();
			expect(host.find((node) => node.text === "finished")).toBeDefined();
			expect(host.find((node) => node.text === "1/3")).toBeDefined();
			panel.selectDay({ jy: 1406, jm: 1, jd: 2 });
			expect(host.find((node) => node.text === "Home")).toBeUndefined();
			expect(host.find((node) => node.text === "0/0")).toBeDefined();
			h.cachedRead.mockClear();
			h.root.plugin.setting.enableTasks = false;
			panel.requestRefresh();
			expect(h.cachedRead).not.toHaveBeenCalled();
		} finally {
			panel.destroy();
		}
		expect(host.children).toHaveLength(0);
	});
	it("does not open a disabled tasks dashboard", async () => {
		const h = harness();
		h.root.plugin.setting.enableTasks = false;
		const view = new TasksDashboard({} as WorkspaceLeaf, h.root as unknown as NoteService);
		const detach = vi.fn();
		Object.assign(view, { leaf: { detach } });
		await view.onOpen();
		expect(detach).toHaveBeenCalledOnce();
		expect(h.cachedRead).not.toHaveBeenCalled();
	});
});

it("is opt-in for existing vault settings and persists an explicit opt-in", () => {
	expect(DEFAULT_SETTING.enableTasks).toBe(false);
	expect(applySettingsMigrations(null).enableTasks).toBe(false);
	expect(
		applySettingsMigrations({
			legacyPathPatternsMigrated: true,
			bracketedPathPatternsMigrated: true,
		}).enableTasks,
	).toBe(false);
	expect(
		applySettingsMigrations({
			legacyPathPatternsMigrated: true,
			bracketedPathPatternsMigrated: true,
			enableTasks: true,
		}).enableTasks,
	).toBe(true);
});

it("supports agenda tags, by-note grouping and actual checkbox controls", async () => {
	const h = harness();
	setLocal("en");
	vi.useFakeTimers();
	vi.setSystemTime(new Date("2027-03-21T12:00:00Z"));
	vi.stubGlobal("window", { setTimeout, clearTimeout });
	h.noteMap.set(h.personal, "- [ ] Home #work\n- [x] finished\n- [ ] Nested #home\n- [/] custom");
	Object.assign(h.root.plugin, { liveExpression: { subscribe: () => () => {} } });
	const contentEl = new MockNode();
	const view = new TasksDashboard({} as WorkspaceLeaf, h.root as unknown as NoteService);
	Object.assign(view, { app: h.app, contentEl });
	const row = (text: string) =>
		contentEl.find(
			(node) =>
				node.classes.has("persian-calendar-tasks__item") &&
				!!node.find(
					(item) => item.classes.has("persian-calendar-tasks__description") && item.text === text,
				),
		);
	try {
		await view.onOpen();
		expect(row("finished")).toBeDefined();
		contentEl.find((node) => node.text === "#work")!.click();
		expect(row("Home")).toBeDefined();
		expect(row("Nested")).toBeUndefined();
		contentEl.find((node) => node.text === "By note")!.click();
		expect(
			contentEl.find((node) => node.text.includes(h.personal.path) && node.text.endsWith("· 1")),
		).toBeDefined();
		row("Home")!
			.find((node) => node.classes.has("persian-calendar-tasks__checkbox"))!
			.change();
		await vi.runAllTimersAsync();
		expect(h.noteMap.get(h.personal)).toContain("- [x] Home #work");
	} finally {
		await view.onClose();
		vi.unstubAllGlobals();
		vi.useRealTimers();
		setLocal("en");
	}
});
