import { Notice } from "obsidian";
import type { App } from "obsidian";
import { getDirection, getLocal, t } from "src/languages";
import type NoteService from "src/services/NoteService";
import TaskIndex from "src/services/TaskIndex";
import type { TaskIndexResult } from "src/services/TaskIndex";
import { addTaskForDate } from "src/services/TaskIndex/actions";
import { formatTaskDate, tasksForDay } from "src/services/TaskIndex/model";
import type { TJalali } from "src/types";
import { dateToJalali, jalaliToCalendarDate, todayTehran } from "src/utils/dateUtils";
import { toFaNumber } from "src/utils/formatters";
import { renderTaskRow } from "./taskRow";

export default class DayTasksPanel {
	private date?: TJalali;
	private profile?: NoteService;
	private result?: TaskIndexResult;
	private revision = 0;
	private timer?: number;
	private active = true;
	private readonly title: HTMLElement;
	private readonly count: HTMLElement;
	private readonly list: HTMLElement;
	private readonly status: HTMLElement;
	private readonly progress: HTMLProgressElement;
	private readonly entry: HTMLInputElement;
	private readonly add: HTMLButtonElement;
	private readonly today: HTMLButtonElement;
	private readonly dashboard: HTMLButtonElement;

	constructor(
		private readonly host: HTMLElement,
		private readonly app: App,
		private readonly root: NoteService,
		private readonly resetSelection?: () => void,
	) {
		const details = host.createEl("details", { cls: "persian-calendar-tasks__day-panel" });
		details.open = true;
		const summary = details.createEl("summary");
		this.title = summary.createSpan({ cls: "persian-calendar-tasks__day-title" });
		this.count = summary.createSpan({ cls: "persian-calendar-tasks__day-count" });
		this.progress = details.createEl("progress", { attr: { max: "1", value: "0" } });
		this.status = details.createEl("p", { attr: { role: "status" } });
		this.list = details.createEl("ul", { cls: "persian-calendar-tasks__list" });
		const controls = details.createDiv({ cls: "persian-calendar-tasks__entry" });
		this.entry = controls.createEl("input", {
			type: "text",
			attr: { "aria-label": t("tasks.addPlaceholder") },
		});
		this.add = controls.createEl("button", {
			type: "button",
			cls: "mod-cta",
			text: t("tasks.add"),
		});
		this.add.addEventListener("click", () => {
			void this.addTask();
		});
		this.entry.addEventListener("keydown", (event) => {
			if (event.key === "Enter" && !event.isComposing) {
				event.preventDefault();
				void this.addTask();
			}
		});
		const links = details.createDiv({ cls: "persian-calendar-tasks__panel-links" });
		this.today = links.createEl("button", { type: "button", text: t("tasks.today") });
		this.today.addEventListener("click", () => {
			if (this.resetSelection) this.resetSelection();
			else this.selectDay(undefined);
		});
		this.dashboard = links.createEl("button", {
			type: "button",
			text: t("command.openTasksDashboard"),
		});
		this.dashboard.addEventListener("click", () => {
			void this.root.plugin.openTasksDashboard();
		});
		this.requestRefresh();
	}
	private selectedDate() {
		return this.date
			? jalaliToCalendarDate(this.date.jy, this.date.jm, this.date.jd)
			: todayTehran();
	}
	selectDay(date?: TJalali) {
		this.date = date;
		this.entry.value = "";
		this.render();
	}
	private valid(profile: NoteService) {
		return (
			this.active &&
			this.root.plugin.setting.enableTasks &&
			this.root.current === profile &&
			profile.valid
		);
	}
	private clearTimer() {
		if (this.timer !== undefined) window.clearTimeout(this.timer);
		this.timer = undefined;
	}
	requestRefresh() {
		if (!this.active || !this.root.plugin.setting.enableTasks) return;
		const profile = this.root.current;
		const changed = this.profile !== profile;
		if (changed) {
			this.profile = profile;
			this.entry.value = "";
		}
		this.revision++;
		this.clearTimer();
		this.result = undefined;
		this.render();
		if (changed) void this.refresh();
		else
			this.timer = window.setTimeout(() => {
				this.timer = undefined;
				void this.refresh();
			}, 150);
	}
	private async refresh() {
		const profile = this.root.current;
		const revision = ++this.revision;
		const current = () => this.valid(profile) && revision === this.revision;
		try {
			const result = await new TaskIndex(this.app, this.root).load(current, true);
			if (current()) {
				this.result = result;
				this.render();
			}
		} catch {
			if (current()) this.status.setText(t("tasks.readError"));
		}
	}
	private async addTask() {
		const profile = this.profile;
		const value = this.entry.value;
		const date = this.selectedDate();
		if (!profile || !this.valid(profile) || !value.trim() || this.add.disabled) return;
		this.add.disabled = true;
		const current = () => this.valid(profile) && this.selectedDate().compare(date) === 0;
		try {
			if (await addTaskForDate(this.app, this.root, profile, dateToJalali(date), value, current)) {
				if (current() && this.entry.value === value) this.entry.value = "";
				this.root.plugin.refreshTasksDashboard();
			} else if (current()) new Notice(t("tasks.stale"));
		} catch {
			if (current()) new Notice(t("tasks.writeError"));
		} finally {
			this.add.disabled = false;
		}
	}
	render() {
		if (!this.active || !this.root.plugin.setting.enableTasks) return;
		if (this.profile && this.profile !== this.root.current) {
			this.requestRefresh();
			return;
		}
		const date = this.selectedDate();
		const isToday = date.compare(todayTehran()) === 0;
		const locale = getLocal();
		const n = (value: number) => (locale === "fa" ? toFaNumber(String(value)) : String(value));
		this.host.dir = getDirection();
		this.title.setText(
			t(isToday ? "tasks.todayPanel" : "tasks.dayPanel") + " · " + formatTaskDate(date, locale),
		);
		this.entry.setAttribute("placeholder", t("tasks.addPlaceholder"));
		this.entry.setAttribute("aria-label", t("tasks.addPlaceholder"));
		this.today.setText(t("tasks.today"));
		this.dashboard.setText(t("command.openTasksDashboard"));
		this.add.setText(t("tasks.add"));
		this.today.hidden = isToday;
		const tasks = tasksForDay(this.result?.tasks ?? [], date);
		const done = tasks.filter((task) => task.completed).length;
		this.count.setText(this.result ? n(done) + "/" + n(tasks.length) : "");
		this.progress.max = Math.max(1, tasks.length);
		this.progress.value = done;
		this.progress.setAttribute(
			"aria-label",
			t("tasks.progress").replace("{done}", n(done)).replace("{total}", n(tasks.length)),
		);
		this.status.setText(
			!this.result
				? t("tasks.loading")
				: !tasks.length
					? t("tasks.emptyDay")
					: this.result.unreadable
						? t("tasks.readError")
						: "",
		);
		this.list.empty();
		const profile = this.profile;
		if (!profile) return;
		for (const task of tasks.slice(0, 20)) {
			renderTaskRow(
				this.list,
				this.app,
				this.root,
				profile,
				task,
				() => this.valid(profile) && this.selectedDate().compare(date) === 0,
				() => this.root.plugin.refreshTasksDashboard(),
				true,
			);
		}
		if (tasks.length > 20) this.list.createEl("li", { text: t("tasks.moreInDashboard") });
	}
	destroy() {
		this.active = false;
		this.revision++;
		this.clearTimer();
		this.host.empty();
	}
}
