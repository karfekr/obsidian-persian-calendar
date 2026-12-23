import type { CalendarDate } from "@internationalized/date";
import { dateToJalali, gregorianToCalendarDate } from "src/utils/dateUtils";
import type { TLocale, TJalali } from "src/types";
import { toFaNumber } from "src/utils/formatters";

export type TaskDates = { scheduled?: CalendarDate; due?: CalendarDate };
export type OpenTask = TaskDates & { text: string; line: number };
export type CheckboxTask = OpenTask & {
	completed: boolean;
	source: string;
	tags: string[];
	editable: boolean;
};
export type TaskStatus = "overdue" | "today" | "upcoming" | "undated";
export const TASK_FILTERS = ["all", "overdue", "today", "upcoming", "undated"] as const;
export type TaskFilter = (typeof TASK_FILTERS)[number];

/** The Tasks plugin's emoji dates are Gregorian ISO dates. Reject dates that clamp. */
function parseIsoDate(value: string): CalendarDate | undefined {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
	const [year, month, day] = value.split("-").map(Number);
	if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return;
	const date = gregorianToCalendarDate(year, month, day);
	if (date.year === year && date.month === month && date.day === day) return date;
}

export function parseCheckboxLine(source: string, line: number): CheckboxTask | undefined {
	// Require a literal unchecked list item even when the metadata cache is stale.
	const match = /^[\t >]*(?:[-+*]|\d+[.)])[\t ]+\[([ xX])\](?:[\t ]+|$)(.*)$/.exec(source);
	if (!match?.[2].trim()) return;
	const body = match[2].trim();
	const dates: TaskDates = {};
	// Preserve offsets while masking simple inline code, wiki links and Markdown links.
	const scan = body.replace(/(`+).*?\1|\[\[[^\]]*\]\]|\[[^\]]*\]\([^)]*\)/g, (value) =>
		" ".repeat(value.length),
	);
	const ranges: { start: number; end: number }[] = [];
	for (const [key, marker] of [
		["scheduled", "⏳"],
		["due", "📅"],
	] as const) {
		const fields = [...scan.matchAll(new RegExp("(?:^|\\s)(" + marker + ")(?=\\s|$)", "gu"))];
		// Duplicate or malformed fields remain visible rather than choosing a date.
		if (fields.length !== 1) continue;
		const start = fields[0].index + fields[0][0].length - marker.length;
		const field = new RegExp("^" + marker + "[\\t ]+(\\S+)").exec(body.slice(start));
		const date = field && parseIsoDate(field[1]);
		if (!date) continue;
		dates[key] = date;
		ranges.push({ start, end: start + field[0].length });
	}
	const tagMatches = [...scan.matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]+)/gu)];
	const tags = [...new Set(tagMatches.map((tag) => "#" + tag[1]))];
	for (const tag of tagMatches) {
		const start = tag.index + tag[0].length - tag[1].length - 1;
		ranges.push({ start, end: start + tag[1].length + 1 });
	}
	let text = body;
	for (const { start, end } of ranges.sort((a, b) => b.start - a.start)) {
		text = text.slice(0, start) + text.slice(end);
	}
	text = text.trim();
	// Recurrence, completion metadata and custom statuses are owned by Tasks/other plugins.
	const editable = !/(?:🔁|✅|❌|\brecurrence::|\bdone::|\bcancelled::)/iu.test(body);
	return {
		...dates,
		text: text || body,
		line,
		completed: match[1] !== " ",
		source,
		tags,
		editable,
	};
}

export function parseTaskLine(source: string, line: number): OpenTask | undefined {
	const task = parseCheckboxLine(source, line);
	if (!task || task.completed) return;
	const { text, scheduled, due } = task;
	return { text, line, ...(scheduled ? { scheduled } : {}), ...(due ? { due } : {}) };
}

export type AgendaTask = TaskDates & {
	completed: boolean;
	noteDate: { jy: number; jm: number; jd: number };
};
export type AgendaGroup = "overdue" | "today" | "thisWeek" | "later" | "undated";
export const AGENDA_GROUPS: AgendaGroup[] = ["overdue", "today", "thisWeek", "later", "undated"];

export function agendaGroup(
	task: AgendaTask,
	today: CalendarDate,
	weekEnd: CalendarDate,
): AgendaGroup {
	const status = taskStatus(task, today);
	const date = dateToJalali(today);
	const isTodayNote =
		task.noteDate.jy === date.jy && task.noteDate.jm === date.jm && task.noteDate.jd === date.jd;
	if (status === "overdue") return "overdue";
	if (status === "today" || (status === "undated" && isTodayNote)) return "today";
	if (status === "undated") return "undated";
	const next =
		!task.scheduled || (task.due && task.due.compare(task.scheduled) < 0)
			? task.due
			: task.scheduled;
	return next && next.compare(weekEnd) <= 0 ? "thisWeek" : "later";
}

export function taskStatus(task: TaskDates, today: CalendarDate): TaskStatus {
	if (task.due && task.due.compare(today) < 0) return "overdue";
	if (task.due?.compare(today) === 0 || (task.scheduled && task.scheduled.compare(today) <= 0))
		return "today";
	return task.scheduled || task.due ? "upcoming" : "undated";
}

export function compareTasks(a: TaskDates, b: TaskDates, today: CalendarDate): number {
	const order: TaskStatus[] = ["overdue", "today", "upcoming", "undated"];
	const orderDiff = order.indexOf(taskStatus(a, today)) - order.indexOf(taskStatus(b, today));
	if (orderDiff) return orderDiff;
	const first = (task: TaskDates) => {
		if (!task.scheduled) return task.due;
		if (!task.due || task.scheduled.compare(task.due) <= 0) return task.scheduled;
		return task.due;
	};
	const aDate = first(a);
	const bDate = first(b);
	return aDate && bDate ? aDate.compare(bDate) : 0;
}

export function formatTaskDate(date: CalendarDate, locale: TLocale): string {
	const { jy, jm, jd } = dateToJalali(date);
	const formatted = [jy, String(jm).padStart(2, "0"), String(jd).padStart(2, "0")].join("-");
	return locale === "fa" ? toFaNumber(formatted) : formatted;
}

/** Date metadata takes precedence; undated tasks belong to their daily note. */
export function tasksForDay<T extends AgendaTask>(tasks: T[], date: CalendarDate): T[] {
	const noteDate: TJalali = dateToJalali(date);
	return tasks.filter(
		(task) =>
			task.due?.compare(date) === 0 ||
			task.scheduled?.compare(date) === 0 ||
			(!task.due &&
				!task.scheduled &&
				task.noteDate.jy === noteDate.jy &&
				task.noteDate.jm === noteDate.jm &&
				task.noteDate.jd === noteDate.jd),
	);
}
