import type { App, TFile } from "obsidian";
import type NoteService from "src/services/NoteService";
import { dateToJalali, todayTehran } from "src/utils/dateUtils";
import type { TJalali } from "src/types";
import type { IndexedTask } from "./index";

/** Atomic edits only; any changed snapshot or owner invalidates the action. */
export async function toggleTask(
	app: App,
	root: NoteService,
	service: NoteService,
	task: IndexedTask,
	isCurrent: () => boolean,
): Promise<boolean> {
	const current = () =>
		isCurrent() &&
		root.plugin.setting.enableTasks &&
		service.valid &&
		root.current === service &&
		task.file.path === task.path &&
		service.getDailyNoteFile(task.noteDate.jy, task.noteDate.jm, task.noteDate.jd) === task.file;
	if (!task.editable || !current()) return false;
	let changed = false;
	await app.vault.process(task.file, (content) => {
		if (!current() || content !== task.snapshot) return content;
		const lines = content.split(/(\r?\n)/);
		const index = task.line * 2;
		if (lines[index] !== task.source) return content;
		const next = task.source.replace(
			/^([\t >]*(?:[-+*]|\d+[.)])[\t ]+\[)[ xX](\])/,
			(_, before: string, after: string) => before + (task.completed ? " " : "x") + after,
		);
		if (next === task.source) return content;
		lines[index] = next;
		changed = true;
		return lines.join("");
	});
	return changed;
}

function appendLine(content: string, task: string) {
	const eol = content.includes("\r\n") ? "\r\n" : "\n";
	return content + (content && !content.endsWith("\n") ? eol : "") + "- [ ] " + task + eol;
}

/** Reuse note creation (including templates and user confirmation), never bypass ownership. */
export async function addTaskForDate(
	app: App,
	root: NoteService,
	service: NoteService,
	date: TJalali,
	rawText: string,
	isCurrent: () => boolean,
): Promise<boolean> {
	const text = rawText.trim();
	if (!text || /[\r\n]/.test(text)) return false;
	const { jy, jm, jd } = date;
	const current = () =>
		isCurrent() && root.plugin.setting.enableTasks && service.valid && root.current === service;

	if (!current()) return false;
	let file: TFile | null = service.getDailyNoteFile(jy, jm, jd);
	if (!file) {
		await service.openOrCreateDailyNote(jy, jm, jd, "tab");
		if (!current()) return false;
		file = service.getDailyNoteFile(jy, jm, jd);
	}
	if (!file || !current()) return false;
	const target = file;
	const path = target.path;
	let changed = false;
	await app.vault.process(target, (content) => {
		if (!current() || target.path !== path || service.getDailyNoteFile(jy, jm, jd) !== target)
			return content;
		// Append only as a new Markdown list item, not inside malformed frontmatter or a code fence.
		if (/^---\r?\n/.test(content) && !/^---\r?$/m.test(content.slice(content.indexOf("\n") + 1)))
			return content;
		let fence: { marker: string; length: number } | undefined;
		for (const line of content.split(/\r?\n/)) {
			const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
			if (!match) continue;
			if (!fence) fence = { marker: match[1][0], length: match[1].length };
			else if (match[1][0] === fence.marker && match[1].length >= fence.length && !match[2].trim())
				fence = undefined;
		}
		if (fence) return content;
		changed = true;
		return appendLine(content, text);
	});
	return changed;
}

export function addTodayTask(
	app: App,
	root: NoteService,
	service: NoteService,
	rawText: string,
	isCurrent: () => boolean,
) {
	const today = todayTehran();
	return addTaskForDate(
		app,
		root,
		service,
		dateToJalali(today),
		rawText,
		() => isCurrent() && todayTehran().compare(today) === 0,
	);
}
