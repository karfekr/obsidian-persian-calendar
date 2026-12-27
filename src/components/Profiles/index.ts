import { Modal, Setting, Notice } from "obsidian";
import { getDirection, t } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import type { TNoteNavTarget } from "src/types";

export class ProfileNotePicker extends Modal {
	constructor(
		private plugin: PersianCalendarPlugin,
		private target: TNoteNavTarget,
	) {
		super(plugin.app);
	}
	onOpen() {
		const { plugin, target, contentEl } = this;
		this.modalEl.dir = getDirection();
		this.setTitle(t("profiles.open"));
		const input = contentEl.createEl("input", {
			type: "search",
			placeholder: t("profiles.search"),
		});
		input.setAttribute("aria-label", t("profiles.search"));
		const selected = plugin.noteService.current;
		for (const service of plugin.noteService.all) {
			const profile = service.profile;
			if (!profile || !service.isKindEnabled(target.mode)) continue;
			const available = service.available(target);
			const status = available
				? service.getPeriodicNoteFile(target)
					? "openNote"
					: "create"
				: "blocked";
			const row = new Setting(contentEl).setName(profile.name);
			const detail = [
				selected === service ? t("profiles.active") : "",
				service.pathFor(target),
				service.hasWeeklyAlias(target) ? t("profiles.alias") : "",
			].filter(Boolean);
			if (detail.length) row.setDesc(detail.join(" · "));
			row.addButton((b) =>
				b
					.setButtonText(t("profiles." + status))
					.setDisabled(!available)
					.onClick(() => {
						this.close();
						if (!service.valid) {
							new Notice(t("profiles.stale"));
							return;
						}
						void service.open(target);
					}),
			);
			input.addEventListener("input", () =>
				row.settingEl.toggle(
					!input.value || profile.name.toLowerCase().includes(input.value.toLowerCase()),
				),
			);
		}
		input.focus();
	}
}
