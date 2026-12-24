import { ProfileNotePicker } from "src/components/Profiles";
import type NoteService from "src/services/NoteService";
import type { TNoteNavTarget } from "src/types";
import type { TFile } from "obsidian";
import { Menu, Platform } from "obsidian";
import { getDirection, t } from "src/languages";
import type { TOpenNoteMode } from "src/types";

export function openNoteContextMenu(
	event: MouseEvent,
	onOpen: (openMode: TOpenNoteMode) => void,
	onDelete?: () => void,
	service?: NoteService,
	target?: TNoteNavTarget,
	file?: TFile | null,
): void {
	event.preventDefault();
	event.stopPropagation();

	const path = file?.path;
	const menu = new Menu();
	if (service?.profile && target && service.all.length > 1)
		menu.addItem((item) =>
			item
				.setTitle(t("profiles.open"))
				.setIcon("folders")
				.onClick(() => new ProfileNotePicker(service.plugin, target).open()),
		);
	menu.setUseNativeMenu(false);
	const menuEl = (menu as Menu & { dom?: HTMLElement }).dom;
	menuEl?.setAttribute("dir", getDirection());
	menuEl?.addClass("persian-calendar-note-context-menu");

	menu.addItem((item) => {
		item
			.setTitle(t("calendarView.contextMenu.openInNewTab"))
			.setIcon("file-plus")
			.onClick(() => {
				onOpen("tab");
			});
	});

	if (!Platform.isMobile && !Platform.isMobileApp) {
		menu.addItem((item) => {
			item
				.setTitle(t("calendarView.contextMenu.openInHorizontalSplit"))
				.setIcon("separator-horizontal")
				.onClick(() => {
					onOpen("split-horizontal");
				});
		});

		menu.addItem((item) => {
			item
				.setTitle(t("calendarView.contextMenu.openInVerticalSplit"))
				.setIcon("separator-vertical")
				.onClick(() => {
					onOpen("split-vertical");
				});
		});
	}

	if (onDelete) {
		menu.addSeparator();
		menu.addItem((item) => {
			item
				.setTitle(t("calendarView.contextMenu.deleteNote"))
				.setIcon("trash")
				.setWarning(true)
				.onClick(() => {
					if (
						!service ||
						(target &&
							file &&
							service.valid &&
							file.path === path &&
							service.getPeriodicNoteFile(target) === file)
					)
						onDelete();
				});
		});
	}

	menu.showAtMouseEvent(event);
}
