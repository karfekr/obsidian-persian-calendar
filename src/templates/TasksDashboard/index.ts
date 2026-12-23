import type { WorkspaceLeaf } from "obsidian";
import { ItemView } from "obsidian";
import { getDirection, getLocal, t } from "src/languages";
import type NoteService from "src/services/NoteService";
import TaskIndex from "src/services/TaskIndex";
import type { IndexedTask, TaskIndexResult } from "src/services/TaskIndex";
import {
	compareTasks,
	formatTaskDate,
	TASK_FILTERS,
	taskStatus,
} from "src/services/TaskIndex/model";
import type { TaskFilter } from "src/services/TaskIndex/model";
import { todayTehran } from "src/utils/dateUtils";
import { toFaNumber } from "src/utils/formatters";

export const TASKS_DASHBOARD_VIEW = "persian-calendar-tasks";
const PAGE_SIZE = 50;
const REFRESH_DELAY = 150;

export default class TasksDashboard extends ItemView {
	private filter: TaskFilter = "all";
	private profile?: NoteService;
	private revision = 0;
	private refreshTimer?: number;
	private active = false;
	private limit = PAGE_SIZE;
	private result?: TaskIndexResult;
	private releaseDayListener?: () => void;
	private heading!: HTMLElement;
	private filters!: HTMLElement;
	private filterButtons = new Map<TaskFilter, HTMLButtonElement>();
	private status!: HTMLElement;
	private list!: HTMLElement;
	private more!: HTMLButtonElement;

	constructor(
		leaf: WorkspaceLeaf,
		private readonly root: NoteService,
	) {
		super(leaf);
	}

	getViewType() {
		return TASKS_DASHBOARD_VIEW;
	}
	getDisplayText() {
		return t("tasks.title");
	}
	getIcon() {
		return "list-checks";
	}

	async onOpen() {
		this.active = true;
		this.contentEl.addClass("persian-calendar", "persian-calendar-tasks");
		const content = this.contentEl.createDiv({ cls: "persian-calendar-tasks__content" });
		this.heading = content.createEl("h2");
		this.filters = content.createDiv({
			cls: "persian-calendar-tasks__filters",
			attr: { role: "group" },
		});
		for (const filter of TASK_FILTERS) {
			const button = this.filters.createEl("button", { type: "button" });
			button.addEventListener("click", () => {
				this.filter = filter;
				this.limit = PAGE_SIZE;
				this.renderResults();
			});
			this.filterButtons.set(filter, button);
		}
		this.status = content.createEl("p", { attr: { role: "status" } });
		this.list = content.createEl("ul", { cls: "persian-calendar-tasks__list" });
		this.more = content.createEl("button", { type: "button" });
		this.more.addEventListener("click", () => {
			this.limit += PAGE_SIZE;
			this.renderResults();
		});
		this.releaseDayListener = this.root.plugin.liveExpression.subscribe("day", () =>
			this.renderResults(),
		);
		await this.refresh();
	}

	async onClose() {
		this.active = false;
		this.cancelRefresh();
		this.revision++;
		this.releaseDayListener?.();
		this.releaseDayListener = undefined;
		this.profile = undefined;
		this.result = undefined;
		this.filterButtons.clear();
		this.contentEl.empty();
	}

	private cancelRefresh() {
		if (this.refreshTimer !== undefined) window.clearTimeout(this.refreshTimer);
		this.refreshTimer = undefined;
	}

	requestRefresh() {
		if (!this.active) return;
		if (this.profile !== this.root.current) {
			// Never leave the old profile's tasks visible after a switch.
			void this.refresh();
			return;
		}
		// Discard an in-flight result and coalesce successive metadata events.
		this.revision++;
		this.cancelRefresh();
		if (this.result) {
			this.result = undefined;
			this.renderResults();
		}
		this.refreshTimer = window.setTimeout(() => {
			this.refreshTimer = undefined;
			void this.refresh();
		}, REFRESH_DELAY);
	}

	async refresh() {
		if (!this.active) return;
		this.cancelRefresh();
		const service = this.root.current;
		if (this.profile !== service) {
			this.profile = service;
			this.limit = PAGE_SIZE;
			this.contentEl.scrollTop = 0;
		}
		const revision = ++this.revision;
		const current = () =>
			this.active && revision === this.revision && service.valid && this.root.current === service;
		this.contentEl.dir = getDirection();
		this.heading.setText(
			service.profile?.name ? t("tasks.title") + " · " + service.profile.name : t("tasks.title"),
		);
		this.result = undefined;
		this.renderResults();
		try {
			const result = await new TaskIndex(this.app, this.root).load(current);
			if (!current()) return;
			this.result = result;
			this.renderResults();
		} catch {
			if (current()) this.status.setText(t("tasks.readError"));
		}
	}

	private renderResults() {
		if (!this.active) return;
		const today = todayTehran();
		const tasks = this.result?.tasks ?? [];
		const locale = getLocal();
		const formatCount = (count: number) =>
			locale === "fa" ? toFaNumber(String(count)) : String(count);
		this.filters.setAttribute("aria-label", t("tasks.filtersLabel"));
		for (const [filter, button] of this.filterButtons) {
			const count =
				filter === "all"
					? tasks.length
					: tasks.filter((task) => taskStatus(task, today) === filter).length;
			const label = t("tasks.filters." + filter);
			button.setText(this.result ? label + " (" + formatCount(count) + ")" : label);
			button.setAttribute("aria-pressed", String(filter === this.filter));
		}
		this.list.empty();
		this.more.hidden = true;
		this.more.setText(t("tasks.loadMore"));
		if (!this.result) {
			this.status.setText(t("tasks.loading"));
			return;
		}

		const filtered = tasks.filter(
			(task) => this.filter === "all" || taskStatus(task, today) === this.filter,
		);
		filtered.sort(
			(a, b) => compareTasks(a, b, today) || a.path.localeCompare(b.path) || a.line - b.line,
		);
		for (const task of filtered.slice(0, this.limit)) this.renderTask(task);
		this.more.hidden = filtered.length <= this.limit;
		const status = filtered.length ? "" : t("tasks.empty");
		this.status.setText(
			this.result.unreadable ? [status, t("tasks.readError")].filter(Boolean).join(" ") : status,
		);
	}

	private renderTask(task: IndexedTask) {
		const row = this.list.createEl("li", { cls: "persian-calendar-tasks__item" });
		row.createDiv({
			cls: "persian-calendar-tasks__description",
			text: task.text,
			attr: { dir: "auto" },
		});
		for (const key of ["scheduled", "due"] as const) {
			const date = task[key];
			if (!date) continue;
			const chip = row.createSpan({
				cls: "persian-calendar-tasks__date",
				text: t("tasks." + key) + " ",
			});
			chip.createEl("bdi", { text: formatTaskDate(date, getLocal()), attr: { dir: "ltr" } });
			if (key === "due" && date.compare(todayTehran()) < 0) chip.addClass("is-overdue");
		}
		const line = String(task.line + 1);
		const lineNumber = getLocal() === "fa" ? toFaNumber(line) : line;
		const source = row.createEl("button", {
			type: "button",
			cls: "persian-calendar-tasks__source",
			text: task.path + ":" + lineNumber,
			attr: { dir: "auto", "aria-label": t("tasks.openSource") + " " + task.path },
		});
		const profile = this.profile;
		source.addEventListener("click", () => {
			if (
				!profile ||
				!profile.valid ||
				profile !== this.root.current ||
				task.file.path !== task.path ||
				profile.getDailyNoteFile(task.noteDate.jy, task.noteDate.jm, task.noteDate.jd) !== task.file
			)
				return;
			void this.app.workspace.getLeaf("tab").openFile(task.file, { active: true });
		});
	}
}
