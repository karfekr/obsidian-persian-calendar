import type { App, TFile } from "obsidian";
import type NoteService from "src/services/NoteService";
import type { TJalali } from "src/types";
import type { OpenTask } from "./model";
import { parseTaskLine } from "./model";

export type IndexedTask = OpenTask & { file: TFile; path: string; noteDate: TJalali };
export type TaskIndexResult = { tasks: IndexedTask[]; unreadable: number };

const BATCH_SIZE = 16;

/** Read-only snapshot of unchecked tasks in the active profile's daily notes. */
export default class TaskIndex {
	constructor(
		private readonly app: App,
		private readonly root: NoteService,
	) {}

	async load(isCurrent: () => boolean): Promise<TaskIndexResult> {
		const service = this.root.current;
		const notes = this.root.plugin.periodicLinks.dailyNotes();
		const result: TaskIndexResult = { tasks: [], unreadable: 0 };
		const current = () => isCurrent() && service.valid && this.root.current === service;

		for (let index = 0; index < notes.length && current(); index += BATCH_SIZE) {
			const batch = await Promise.all(
				notes.slice(index, index + BATCH_SIZE).map(async ({ file, date }) => {
					const path = file.path;
					const items = this.app.metadataCache.getFileCache(file)?.listItems ?? [];
					// Custom statuses belong to the user's Tasks configuration, not ours.
					const lines = [
						...new Set(
							items.filter((item) => item.task === " ").map((item) => item.position.start.line),
						),
					];
					if (!lines.length) return [];
					try {
						const source = (await this.app.vault.cachedRead(file)).split(/\r?\n/);
						if (
							!current() ||
							file.path !== path ||
							service.getDailyNoteFile(date.jy, date.jm, date.jd) !== file
						)
							return [];
						return lines.flatMap((line) => {
							const task = parseTaskLine(source[line] ?? "", line);
							return task ? [{ ...task, file, path, noteDate: date }] : [];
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
