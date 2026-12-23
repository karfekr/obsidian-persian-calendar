import type { App } from "obsidian";
import { Notice } from "obsidian";
import { getLocal, t } from "src/languages";
import type NoteService from "src/services/NoteService";
import type { IndexedTask } from "src/services/TaskIndex";
import { toggleTask } from "src/services/TaskIndex/actions";
import { formatTaskDate } from "src/services/TaskIndex/model";
import { todayTehran } from "src/utils/dateUtils";
import { toFaNumber } from "src/utils/formatters";

export function renderTaskRow(
	list: HTMLElement,
	app: App,
	root: NoteService,
	profile: NoteService,
	task: IndexedTask,
	current: () => boolean,
	refresh: () => void,
	compact = false,
) {
	const row = list.createEl("li", {
		cls: "persian-calendar-tasks__item" + (task.completed ? " is-completed" : ""),
	});
	const checkbox = row.createEl("input", {
		type: "checkbox",
		cls: "persian-calendar-tasks__checkbox",
	});
	checkbox.checked = task.completed;
	checkbox.disabled = !task.editable;
	checkbox.setAttribute(
		"aria-label",
		t(task.completed ? "tasks.reopen" : "tasks.complete") + " " + task.text,
	);
	if (!task.editable) checkbox.setAttribute("title", t("tasks.editInSource"));
	checkbox.addEventListener("change", () => {
		checkbox.disabled = true;
		void toggleTask(app, root, profile, task, current).then(
			(changed) => {
				if (!changed && current()) new Notice(t("tasks.stale"));
				refresh();
			},
			() => {
				if (current()) new Notice(t("tasks.writeError"));
				refresh();
			},
		);
	});
	const detail = row.createDiv({ cls: "persian-calendar-tasks__detail" });
	detail.createDiv({
		cls: "persian-calendar-tasks__description",
		text: task.text,
		attr: { dir: "auto" },
	});
	const metadata = detail.createDiv({ cls: "persian-calendar-tasks__metadata" });
	for (const tag of task.tags)
		metadata.createSpan({ cls: "persian-calendar-tasks__tag", text: tag });
	for (const key of ["scheduled", "due"] as const) {
		const date = task[key];
		if (!date) continue;
		const chip = metadata.createSpan({
			cls: "persian-calendar-tasks__date",
			text: t("tasks." + key) + " ",
		});
		chip.createEl("bdi", { text: formatTaskDate(date, getLocal()), attr: { dir: "ltr" } });
		if (!task.completed && key === "due" && date.compare(todayTehran()) < 0)
			chip.addClass("is-overdue");
	}
	const line = String(task.line + 1);
	const lineNumber = getLocal() === "fa" ? toFaNumber(line) : line;
	const source = metadata.createEl("button", {
		type: "button",
		cls: "persian-calendar-tasks__source",
		text: (compact ? task.path.split("/").pop() : task.path) + ":" + lineNumber,
		attr: { dir: "auto", "aria-label": t("tasks.openSource") + " " + task.path },
	});
	source.addEventListener("click", () => {
		if (
			!current() ||
			!profile.valid ||
			profile !== root.current ||
			task.file.path !== task.path ||
			profile.getDailyNoteFile(task.noteDate.jy, task.noteDate.jm, task.noteDate.jd) !== task.file
		)
			return;
		void app.workspace.getLeaf("tab").openFile(task.file, { active: true });
	});
}
