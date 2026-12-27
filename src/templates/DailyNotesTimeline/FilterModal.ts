import type { App } from "obsidian";
import { Modal, setIcon, setTooltip } from "obsidian";
import { getDirection, t } from "src/languages";
import { kinds } from "src/services/profiles";
import type { NoteKind } from "src/types";
import type { TimelinePreferences } from "./state";
import { normalizeTimelinePreferences } from "./state";

function button(parent: HTMLElement, label: string, action: () => void) {
	const el = parent.createEl("button", { text: label, type: "button" });
	el.addEventListener("click", action);
	return el;
}

function checkbox(
	parent: HTMLElement,
	label: string,
	checked: boolean,
	change: (checked: boolean) => void,
) {
	const wrapper = parent.createEl("label", { cls: "persian-calendar-timeline-modal__check" });
	const input = wrapper.createEl("input", { type: "checkbox" });
	input.checked = checked;
	input.addEventListener("change", () => change(input.checked));
	wrapper.createSpan({ text: label });
	return input;
}

export type FilterDraft = {
	noteKinds: NoteKind[];
	preferences: TimelinePreferences;
};

export default class FilterModal extends Modal {
	private draft: FilterDraft;
	private saving = false;
	private closed = false;

	constructor(
		app: App,
		value: FilterDraft,
		private readonly commit: (draft: FilterDraft) => Promise<void>,
		private readonly availableKinds: readonly NoteKind[] = kinds,
	) {
		super(app);
		const filteredKinds = value.noteKinds.filter((kind) => availableKinds.includes(kind));
		this.draft = {
			noteKinds: filteredKinds.length ? filteredKinds : [...availableKinds],
			preferences: normalizeTimelinePreferences(value.preferences),
		};
	}

	onOpen() {
		this.setTitle(t("timeline.filterTitle"));
		this.modalEl.dir = getDirection();
		this.contentEl.dir = getDirection();
		this.contentEl.addClass("persian-calendar", "persian-calendar-timeline-modal");
		const { preferences } = this.draft;
		if (this.availableKinds.length > 1) {
			const kindsGroup = this.contentEl.createEl("fieldset");
			kindsGroup.createEl("legend", { text: t("timeline.noteTypes") });
			const kindsList = kindsGroup.createDiv({ cls: "persian-calendar-timeline-modal__kinds" });
			const kindButtons = new Map<NoteKind, HTMLButtonElement>();
			for (const kind of this.availableKinds) {
				const el = kindsList.createEl("button", {
					cls: "persian-calendar-timeline-modal__kind",
					text: t("timeline.kinds." + kind),
					type: "button",
				});
				el.addEventListener("click", () => {
					const selected = this.draft.noteKinds.includes(kind);
					if (selected && this.draft.noteKinds.length === 1) return;
					this.draft.noteKinds = selected
						? this.draft.noteKinds.filter((item) => item !== kind)
						: [...this.draft.noteKinds, kind];
					this.syncKindButtons(kindButtons);
				});
				kindButtons.set(kind, el);
			}
			this.syncKindButtons(kindButtons);
		}

		const categories = this.contentEl.createEl("fieldset", {
			cls: "persian-calendar-timeline-modal__categories",
		});
		categories.createEl("legend", { text: t("timeline.customizeCategories") });
		const rows = categories.createDiv();
		const renderCategories = () => {
			rows.empty();
			const checks: HTMLInputElement[] = [];
			for (const [index, category] of preferences.categoryOrder.entries()) {
				const row = rows.createDiv({ cls: "persian-calendar-timeline-modal__category" });
				checks.push(
					checkbox(
						row,
						t("timeline.filters." + category),
						preferences.visibleCategories.includes(category),
						(checked) => {
							preferences.visibleCategories = checked
								? [...preferences.visibleCategories, category]
								: preferences.visibleCategories.filter((item) => item !== category);
							this.limitCheckboxes(checks);
						},
					),
				);
				for (const delta of [-1, 1]) {
					const label =
						t(delta < 0 ? "timeline.moveEarlier" : "timeline.moveLater") +
						" " +
						t("timeline.filters." + category);
					const move = row.createEl("button", { type: "button", attr: { "aria-label": label } });
					setIcon(move, delta < 0 ? "arrow-up" : "arrow-down");
					setTooltip(move, label);
					move.disabled = index + delta < 0 || index + delta >= preferences.categoryOrder.length;
					move.addEventListener("click", () => {
						const order = preferences.categoryOrder;
						[order[index], order[index + delta]] = [order[index + delta], order[index]];
						renderCategories();
						rows.children[index + delta]
							?.querySelector<HTMLButtonElement>("button:not(:disabled)")
							?.focus();
					});
				}
			}
			this.limitCheckboxes(checks);
		};
		renderCategories();

		const error = this.contentEl.createDiv({
			cls: "persian-calendar-timeline-modal__error",
			attr: { role: "status" },
		});
		const actions = this.contentEl.createDiv({ cls: "persian-calendar-timeline-modal__actions" });
		button(actions, t("timeline.cancel"), () => this.close());
		const apply = button(actions, t("timeline.apply"), () => {
			if (this.saving) return;
			this.saving = true;
			apply.disabled = true;
			this.contentEl.inert = true;
			void this.commit(this.draft)
				.then(() => {
					if (!this.closed) this.close();
				})
				.catch(() => {
					this.saving = false;
					this.contentEl.inert = false;
					apply.disabled = false;
					apply.focus();
					error.setText(t("timeline.saveError"));
				});
		});
		apply.addClass("mod-cta");
	}

	private syncKindButtons(buttons: Map<NoteKind, HTMLButtonElement>) {
		const onlyOne = this.draft.noteKinds.length === 1;
		for (const [kind, entry] of buttons) {
			const selected = this.draft.noteKinds.includes(kind);
			entry.setAttribute("aria-pressed", String(selected));
			entry.disabled = onlyOne && selected;
		}
	}

	private limitCheckboxes(checks: HTMLInputElement[]) {
		const count = checks.filter((entry) => entry.checked).length;
		for (const entry of checks) entry.disabled = count === 1 && entry.checked;
	}

	onClose() {
		this.closed = true;
		this.contentEl.empty();
	}
}
