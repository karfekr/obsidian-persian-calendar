import type { App, TFile } from "obsidian";
import type NoteService from "src/services/NoteService";
import type { TJalali } from "src/types";
import type { CheckboxTask } from "./model";
import { parseCheckboxLine } from "./model";

export type IndexedTask = CheckboxTask & {
	file: TFile;
	path: string;
	noteDate: TJalali;
	snapshot: string;
};
export type TaskIndexResult = { tasks: IndexedTask[]; unreadable: number };

const BATCH_SIZE = 16;

/** Read-only snapshot of tasks in the active profile's daily notes. */
export default class TaskIndex {
	constructor(
		private readonly app: App,
		private readonly root: NoteService,
	) {}

	async load(isCurrent: () => boolean, includeCompleted = false): Promise<TaskIndexResult> {
		const result: TaskIndexResult = { tasks: [], unreadable: 0 };
		if (!isCurrent() || !this.root.plugin.setting.enableTasks) return result;
		const service = this.root.current;
		const notes = this.root.plugin.periodicLinks.dailyNotes();
		const current = () =>
			isCurrent() &&
			this.root.plugin.setting.enableTasks &&
			service.valid &&
			this.root.current === service;

		for (let index = 0; index < notes.length && current(); index += BATCH_SIZE) {
			const batch = await Promise.all(
				notes.slice(index, index + BATCH_SIZE).map(async ({ file, date }) => {
					const path = file.path;
					const items = this.app.metadataCache.getFileCache(file)?.listItems ?? [];
					// Custom statuses belong to the user's Tasks configuration, not ours.
					const lines = [
						...new Set(
							items
								.filter(
									(item) =>
										item.task === " " ||
										(includeCompleted && (item.task === "x" || item.task === "X")),
								)
								.map((item) => item.position.start.line),
						),
					];
					if (!lines.length) return [];
					try {
						const snapshot = await this.app.vault.cachedRead(file);
						const source = snapshot.split(/\r?\n/);
						if (
							!current() ||
							file.path !== path ||
							service.getDailyNoteFile(date.jy, date.jm, date.jd) !== file
						)
							return [];
						return lines.flatMap((line) => {
							const task = parseCheckboxLine(source[line] ?? "", line);
							return task && (includeCompleted || !task.completed)
								? [{ ...task, file, path, noteDate: date, snapshot }]
								: [];
						});
					} catch {
						result.unreadable++;
						return [];
					}
				}),
			);
			result.tasks.push(...batch.flat());
		}
		return current() ? result : { tasks: [], unreadable: 0 };
	}
}
