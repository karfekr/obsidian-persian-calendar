import type { WorkspaceLeaf } from "obsidian";
import { ItemView, Notice } from "obsidian";
import { getDirection, getLocal, t } from "src/languages";
import type NoteService from "src/services/NoteService";
import TaskIndex from "src/services/TaskIndex";
import type { IndexedTask, TaskIndexResult } from "src/services/TaskIndex";
import { addTodayTask } from "src/services/TaskIndex/actions";
import {
	AGENDA_GROUPS,
	agendaGroup,
	compareTasks,
	formatTaskDate,
	tasksForDay,
	TASK_FILTERS,
} from "src/services/TaskIndex/model";
import type { TaskFilter } from "src/services/TaskIndex/model";
import {
	dateToJalali,
	gregorianToCalendarDate,
	getWeekStartCalculator,
	todayTehran,
} from "src/utils/dateUtils";
import { toFaNumber } from "src/utils/formatters";
import { renderTaskRow } from "./taskRow";

export const TASKS_DASHBOARD_VIEW = "persian-calendar-tasks";
const PAGE_SIZE = 50;
const REFRESH_DELAY = 150;

export default class TasksDashboard extends ItemView {
	private filter: TaskFilter = "all";
	private tag?: string;
	private grouping: "agenda" | "note" = "agenda";
	private profile?: NoteService;
	private revision = 0;
	private refreshTimer?: number;
	private active = false;
	private limit = PAGE_SIZE;
	private result?: TaskIndexResult;
	private releaseDayListener?: () => void;
	private heading!: HTMLElement;
	private subtitle!: HTMLElement;
	private filters!: HTMLElement;
	private tagFilters!: HTMLElement;
	private agendaButton!: HTMLButtonElement;
	private noteButton!: HTMLButtonElement;
	private entry!: HTMLInputElement;
	private addButton!: HTMLButtonElement;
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
		if (!this.root.plugin.setting.enableTasks) {
			this.leaf.detach();
			return;
		}
		this.active = true;
		this.contentEl.addClass("persian-calendar", "persian-calendar-tasks");
		const content = this.contentEl.createDiv({ cls: "persian-calendar-tasks__content" });
		const header = content.createDiv({ cls: "persian-calendar-tasks__header" });
		const title = header.createDiv();
		this.heading = title.createEl("h2");
		this.subtitle = title.createEl("p");
		const grouping = header.createDiv({
			cls: "persian-calendar-tasks__grouping",
			attr: { role: "group", "aria-label": t("tasks.grouping") },
		});
		this.agendaButton = grouping.createEl("button", { type: "button", text: t("tasks.agenda") });
		this.noteButton = grouping.createEl("button", { type: "button", text: t("tasks.byNote") });
		this.agendaButton.addEventListener("click", () => {
			this.grouping = "agenda";
			this.limit = PAGE_SIZE;
			this.renderResults();
		});
		this.noteButton.addEventListener("click", () => {
			this.grouping = "note";
			this.limit = PAGE_SIZE;
			this.renderResults();
		});
		const entry = content.createDiv({ cls: "persian-calendar-tasks__entry" });
		this.entry = entry.createEl("input", {
			type: "text",
			attr: { "aria-label": t("tasks.addPlaceholder"), placeholder: t("tasks.addPlaceholder") },
		});
		this.addButton = entry.createEl("button", {
			type: "button",
			text: t("tasks.add"),
			cls: "mod-cta",
		});
		this.addButton.addEventListener("click", () => {
			void this.addTask();
		});
		this.entry.addEventListener("keydown", (event) => {
			if (event.key === "Enter" && !event.isComposing) {
				event.preventDefault();
				void this.addTask();
			}
		});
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
		this.tagFilters = content.createDiv({
			cls: "persian-calendar-tasks__tags",
			attr: { role: "group", "aria-label": t("tasks.tags") },
		});
		this.status = content.createEl("p", { attr: { role: "status" } });
		this.list = content.createDiv({ cls: "persian-calendar-tasks__agenda" });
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
	private isCurrent(service: NoteService) {
		return (
			this.active &&
			this.root.plugin.setting.enableTasks &&
			service.valid &&
			this.root.current === service
		);
	}
	requestRefresh() {
		if (!this.active || !this.root.plugin.setting.enableTasks) return;
		if (this.profile !== this.root.current) {
			void this.refresh();
			return;
		}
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
		if (!this.active || !this.root.plugin.setting.enableTasks) return;
		this.cancelRefresh();
		const service = this.root.current;
		if (this.profile !== service) {
			this.profile = service;
			this.limit = PAGE_SIZE;
			this.tag = undefined;
			this.entry.value = "";
			this.contentEl.scrollTop = 0;
		}
		const revision = ++this.revision;
		const current = () => this.isCurrent(service) && revision === this.revision;
		this.contentEl.dir = getDirection();
		this.heading.setText(
			service.profile?.name ? t("tasks.title") + " · " + service.profile.name : t("tasks.title"),
		);
		this.result = undefined;
		this.renderResults();
		try {
			const result = await new TaskIndex(this.app, this.root).load(current, true);
			if (!current()) return;
			this.result = result;
			this.renderResults();
		} catch {
			if (current()) this.status.setText(t("tasks.readError"));
		}
	}
	private async addTask() {
		const service = this.profile;
		if (!service || !this.isCurrent(service) || !this.entry.value.trim() || this.addButton.disabled)
			return;
		const value = this.entry.value;
		this.addButton.disabled = true;
		try {
			if (await addTodayTask(this.app, this.root, service, value, () => this.isCurrent(service))) {
				if (this.isCurrent(service) && this.entry.value === value) this.entry.value = "";
				this.root.plugin.refreshTasksDashboard();
			} else if (this.isCurrent(service)) new Notice(t("tasks.stale"));
		} catch {
			if (this.isCurrent(service)) new Notice(t("tasks.writeError"));
		} finally {
			this.addButton.disabled = false;
		}
	}

	private renderResults() {
		if (!this.active || !this.root.plugin.setting.enableTasks) return;
		const today = todayTehran();
		const calculator = getWeekStartCalculator(this.root.plugin.setting.weekCalculation);
		const { jy, weekNumber } = calculator.getWeekNumber(today);
		const end = calculator.getEndOfWeek(jy, weekNumber);
		const weekEnd = gregorianToCalendarDate(end.gy, end.gm, end.gd);
		const isTodaysCompleted = (task: IndexedTask) =>
			task.completed && tasksForDay([task], today).length > 0;
		const group = (task: IndexedTask) =>
			isTodaysCompleted(task) ? "today" : agendaGroup(task, today, weekEnd);
		const tasks = (this.result?.tasks ?? []).filter(
			(task) => !task.completed || isTodaysCompleted(task),
		);
		const locale = getLocal();
		const count = (n: number) => (locale === "fa" ? toFaNumber(String(n)) : String(n));
		const open = tasks.filter((task) => !task.completed).length;
		const todayDate = dateToJalali(today);
		this.subtitle.setText(
			t("tasks.summary")
				.replace("{open}", count(open))
				.replace("{notes}", count(new Set(tasks.map((task) => task.path)).size)),
		);
		const todayPath = this.profile?.pathFor({ mode: "daily", ...todayDate });
		this.entry.setAttribute(
			"placeholder",
			t("tasks.addPlaceholder") + (todayPath ? " · " + todayPath : ""),
		);
		this.agendaButton.setText(t("tasks.agenda"));
		this.noteButton.setText(t("tasks.byNote"));
		this.addButton.setText(t("tasks.add"));
		this.agendaButton.setAttribute("aria-pressed", String(this.grouping === "agenda"));
		this.noteButton.setAttribute("aria-pressed", String(this.grouping === "note"));
		this.filters.setAttribute("aria-label", t("tasks.filtersLabel"));
		const matchesFilter = (task: IndexedTask, filter: TaskFilter) =>
			filter === "all" ||
			(filter === "upcoming"
				? ["thisWeek", "later"].includes(group(task))
				: group(task) === filter);
		for (const [filter, button] of this.filterButtons) {
			const label = t("tasks.filters." + filter);
			button.setText(
				this.result
					? label +
							" (" +
							count(tasks.filter((task) => !task.completed && matchesFilter(task, filter)).length) +
							")"
					: label,
			);
			button.setAttribute("aria-pressed", String(filter === this.filter));
		}
		this.tagFilters.empty();
		const tags = [...new Set(tasks.flatMap((task) => task.tags))].sort();
		if (this.result && this.tag && !tags.includes(this.tag)) this.tag = undefined;
		for (const tag of tags) {
			const button = this.tagFilters.createEl("button", { type: "button", text: tag });
			button.setAttribute("aria-pressed", String(this.tag === tag));
			button.addEventListener("click", () => {
				this.tag = this.tag === tag ? undefined : tag;
				this.limit = PAGE_SIZE;
				this.renderResults();
			});
		}
		this.list.empty();
		this.more.hidden = true;
		this.more.setText(t("tasks.loadMore"));
		if (!this.result) {
			this.status.setText(t("tasks.loading"));
			return;
		}
		const filtered = tasks.filter(
			(task) => matchesFilter(task, this.filter) && (!this.tag || task.tags.includes(this.tag)),
		);
		filtered.sort(
			(a, b) =>
				AGENDA_GROUPS.indexOf(group(a)) - AGENDA_GROUPS.indexOf(group(b)) ||
				Number(a.completed) - Number(b.completed) ||
				compareTasks(a, b, today) ||
				a.path.localeCompare(b.path) ||
				a.line - b.line,
		);
		const groups = new Map<string, IndexedTask[]>();
		for (const task of filtered.slice(0, this.limit)) {
			const key = this.grouping === "agenda" ? group(task) : task.path;
			const bucket = groups.get(key) ?? [];
			bucket.push(task);
			groups.set(key, bucket);
		}
		const profile = this.profile;
		for (const [key, groupTasks] of groups) {
			const section = this.list.createDiv({
				cls: "persian-calendar-tasks__section" + (key === "overdue" ? " is-overdue" : ""),
			});
			section.createEl("h3", {
				text:
					(this.grouping === "agenda"
						? t("tasks.groups." + key) +
							(key === "today"
								? " · " + formatTaskDate(today, locale)
								: key === "thisWeek"
									? " · " +
										formatTaskDate(today.add({ days: 1 }), locale) +
										" – " +
										formatTaskDate(weekEnd, locale)
									: "")
						: key) +
					" · " +
					count(groupTasks.length),
				attr: { dir: "auto" },
			});
			const list = section.createEl("ul", { cls: "persian-calendar-tasks__list" });
			if (!profile) continue;
			for (const task of groupTasks)
				renderTaskRow(
					list,
					this.app,
					this.root,
					profile,
					task,
					() => this.isCurrent(profile),
					() => this.root.plugin.refreshTasksDashboard(),
				);
		}
		this.more.hidden = filtered.length <= this.limit;
		const status = filtered.length ? "" : t("tasks.empty");
		this.status.setText(
			this.result.unreadable ? [status, t("tasks.readError")].filter(Boolean).join(" ") : status,
		);
	}
}
