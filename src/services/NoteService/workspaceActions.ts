import type { App } from "obsidian";
import { MarkdownView, TFile, TFolder } from "obsidian";
import { t } from "src/languages";
import { Notice } from "src/components";
import type { TOpenNoteMode } from "src/types";

function getTargetLeafForOpenMode(app: App, openMode: Exclude<TOpenNoteMode, "current">) {
	if (openMode === "tab") {
		return app.workspace.getLeaf("tab");
	}

	const direction = openMode === "split-horizontal" ? "horizontal" : "vertical";
	const baseLeaf =
		app.workspace.getActiveViewOfType(MarkdownView)?.leaf ??
		app.workspace.getMostRecentLeaf(app.workspace.rootSplit);

	if (baseLeaf) {
		return app.workspace.createLeafBySplit(baseLeaf, direction);
	}

	return app.workspace.getLeaf("split", direction);
}

/**
 * Opens an existing file in the requested Obsidian leaf mode (current, tab, or split).
 */
export async function openNoteInWorkspace(
	app: App,
	noteFile: TFile,
	openMode: TOpenNoteMode = "current",
): Promise<void> {
	if (openMode === "current") {
		const markdownLeaves = app.workspace.getLeavesOfType("markdown");
		const existingLeaf = markdownLeaves.find(
			(leaf) => leaf.view instanceof MarkdownView && leaf.view.file === noteFile,
		);

		if (existingLeaf) {
			app.workspace.setActiveLeaf(existingLeaf, { focus: true });
			return;
		}

		const leaf =
			app.workspace.getActiveViewOfType(MarkdownView)?.leaf ?? app.workspace.getMostRecentLeaf();

		if (leaf) {
			await leaf.openFile(noteFile, { active: true });
		}
		return;
	}

	const targetLeaf = getTargetLeafForOpenMode(app, openMode);
	if (targetLeaf) {
		await targetLeaf.openFile(noteFile, { active: true });
		app.workspace.setActiveLeaf(targetLeaf, { focus: true });
	}
}

/**
 * Ensures every ancestor folder along `filePath` exists, notifying if a file blocks creation.
 */
export async function ensureFolderExistsForPath(app: App, filePath: string): Promise<boolean> {
	const folderPath = filePath.substring(0, filePath.lastIndexOf("/"));
	if (!folderPath) return true;

	let currentPath = "";
	for (const segment of folderPath.split("/")) {
		currentPath = currentPath ? `${currentPath}/${segment}` : segment;

		const existing = app.vault.getAbstractFileByPath(currentPath);
		if (existing instanceof TFolder) {
			continue;
		}

		if (existing instanceof TFile) {
			Notice(`${t("notice.error.folderFile")}\n${currentPath}`);
			return false;
		}

		try {
			await app.vault.createFolder(currentPath);
		} catch (error) {
			if (!(app.vault.getAbstractFileByPath(currentPath) instanceof TFolder)) throw error;
		}
	}

	return true;
}
