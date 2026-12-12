import { MarkdownView, setIcon } from "obsidian";
import type PersianCalendarPlugin from "src/main";
import type { TNoteNavTarget, TOpenNoteMode } from "src/types";
import { resolveCalendarDirection } from "src/utils/calendarLayout";
import { todayTehran } from "src/utils/dateUtils";
import type { TNoteNavModel, TNoteNavSideSlot } from "./model";
import { buildNoteNavigationModel } from "./model";

const NAV_ROOT_CLASS = "persian-calendar-note-nav";
const READING_TITLE =
	":scope > .markdown-reading-view > .markdown-preview-view > .markdown-preview-sizer > .mod-header > .inline-title";
const EDITOR_TITLE =
	":scope > .markdown-source-view > .cm-editor > .cm-scroller > .cm-sizer > .inline-title";

export default class NoteNavigation {
	private readonly mounts = new Map<
		MarkdownView,
		{ rootEl: HTMLElement; observer?: MutationObserver }
	>();
	private destroyed = false;

	constructor(private readonly plugin: PersianCalendarPlugin) {}

	public refreshAll(): void {
		if (this.destroyed) return;
		const views = new Set<MarkdownView>();
		for (const leaf of this.plugin.app.workspace.getLeavesOfType("markdown")) {
			if (leaf.view instanceof MarkdownView) {
				views.add(leaf.view);
				this.updateView(leaf.view);
			}
		}
		for (const view of this.mounts.keys()) {
			if (!views.has(view)) this.removeView(view);
		}
	}

	private updateView(view: MarkdownView): void {
		const info =
			this.plugin.setting.showInNoteNavigation && view.file
				? this.plugin.noteService.getPeriodicNoteInfo(view.file)
				: null;
		if (!info) {
			this.removeView(view);
			return;
		}

		let mount = this.mounts.get(view);
		if (!mount) {
			const rootEl = view.containerEl.doc.adoptNode(
				createDiv({ cls: [NAV_ROOT_CLASS, "persian-calendar"] }),
			);
			mount = { rootEl };
			mount.observer = new MutationObserver(() => {
				if (
					!view.contentEl.contains(rootEl) ||
					!rootEl.nextElementSibling?.classList.contains("inline-title")
				) {
					this.place(view, rootEl);
				}
			});
			mount.observer.observe(view.contentEl, { childList: true, subtree: true });
			this.mounts.set(view, mount);
		}

		this.place(view, mount.rootEl);
		const model = buildNoteNavigationModel(
			info,
			this.plugin.setting.weekCalculation,
			todayTehran(),
			this.plugin.setting.language,
			this.plugin.setting.primaryCalendar,
		);

		this.render(mount.rootEl, model);
	}

	private place(view: MarkdownView, rootEl: HTMLElement): void {
		const anchor = view.contentEl.querySelector(
			view.getMode() === "preview" ? READING_TITLE : EDITOR_TITLE,
		);
		if (!anchor) {
			rootEl.remove();
		} else if (anchor.previousElementSibling !== rootEl) {
			anchor.before(rootEl);
		}
	}

	private removeView(view: MarkdownView): void {
		const mount = this.mounts.get(view);
		mount?.observer?.disconnect();
		mount?.rootEl.remove();
		this.mounts.delete(view);
	}

	public destroy(): void {
		this.destroyed = true;
		for (const view of this.mounts.keys()) {
			this.removeView(view);
		}
	}

	private getOpenModeFromEvent(event: MouseEvent): TOpenNoteMode {
		return event.metaKey || event.ctrlKey || event.button === 1 ? "tab" : "current";
	}

	private async navigateTo(target: TNoteNavTarget, openMode: TOpenNoteMode = "current") {
		switch (target.mode) {
			case "daily":
				await this.plugin.noteService.openOrCreateDailyNote(
					target.jy,
					target.jm,
					target.jd,
					openMode,
				);
				break;
			case "weekly":
				await this.plugin.noteService.openOrCreateWeeklyNote(
					target.weekYear,
					target.weekNumber,
					openMode,
				);
				break;
			case "monthly":
				await this.plugin.noteService.openOrCreateMonthlyNote(target.jy, target.jm, openMode);
				break;
			case "seasonal":
				await this.plugin.noteService.openOrCreateSeasonalNote(
					target.jy,
					target.seasonNumber,
					openMode,
				);
				break;
			case "yearly":
				await this.plugin.noteService.openOrCreateYearlyNote(target.jy, openMode);
				break;
		}
	}

	private bindNavigation(el: HTMLElement, target: TNoteNavTarget): void {
		el.addEventListener("click", (event) => {
			event.preventDefault();
			void this.navigateTo(target, this.getOpenModeFromEvent(event));
		});

		el.addEventListener("auxclick", (event) => {
			if (event.button !== 1) return;
			event.preventDefault();
			void this.navigateTo(target, "tab");
		});
	}

	private render(rootEl: HTMLElement, model: TNoteNavModel): void {
		rootEl.empty();
		rootEl.lang = model.locale;
		rootEl.dataset.locale = model.locale;
		rootEl.dataset.mode = model.mode;
		const dir = resolveCalendarDirection(this.plugin.setting);
		rootEl.dir = dir;
		rootEl.dataset.dir = dir;

		const shell = rootEl.createDiv({ cls: "persian-calendar-note-nav__shell" });

		this.renderTopBar(shell, model);
		this.renderStage(shell, model);
	}

	private renderTopBar(shell: HTMLElement, model: TNoteNavModel): void {
		const topBar = shell.createDiv({ cls: "persian-calendar-note-nav__top-bar" });

		topBar.createSpan({
			cls: "persian-calendar-note-nav__type-badge",
			text: model.noteTypeLabel,
		});

		topBar.createSpan({ cls: "persian-calendar-note-nav__year", text: model.year });

		const todayBtn = topBar.createEl("button", {
			cls: "persian-calendar-note-nav__today-btn",
			type: "button",
			text: model.currentButtonLabel,
		});

		todayBtn.disabled = model.isCurrent;
		if (!model.isCurrent) this.bindNavigation(todayBtn, model.todayTarget);
	}

	private renderStage(shell: HTMLElement, model: TNoteNavModel): void {
		const stage = shell.createDiv({ cls: "persian-calendar-note-nav__stage" });

		this.renderSideSlot(stage, model.prev, model.prevLabel, "prev");
		if (model.center) {
			const center = stage.createDiv({
				cls: `persian-calendar-note-nav__slot persian-calendar-note-nav__slot--center${model.isCurrent ? " is-current" : ""}`,
			});
			if (model.center.kicker) {
				center.createSpan({
					cls: "persian-calendar-note-nav__center-kicker",
					text: model.center.kicker,
				});
			}
			center.createSpan({
				cls: "persian-calendar-note-nav__center-title",
				text: model.center.main,
			});
		}
		this.renderSideSlot(stage, model.next, model.nextLabel, "next");
	}

	private renderSideSlot(
		stage: HTMLElement,
		slot: TNoteNavSideSlot,
		directionLabel: string,
		direction: "prev" | "next",
	): void {
		const { target } = slot;
		const exists = this.plugin.noteService.getPeriodicNoteFile(target) !== null;
		const button = stage.createEl("button", {
			cls: `persian-calendar-note-nav__slot persian-calendar-note-nav__slot--side persian-calendar-note-nav__slot--${direction}${exists ? "" : " is-missing"}`,
			type: "button",
			attr: {
				"aria-label": `${directionLabel}: ${[slot.kicker, slot.main].filter(Boolean).join(" ")}`,
			},
		});
		const text = button.createSpan({ cls: "persian-calendar-note-nav__side-text" });
		if (slot.kicker) {
			text.createSpan({ cls: "persian-calendar-note-nav__slot-kicker", text: slot.kicker });
		}
		text.createSpan({ cls: "persian-calendar-note-nav__slot-main", text: slot.main });

		const icon = button.createSpan({
			cls: "persian-calendar-note-nav__side-icons",
			attr: { "aria-hidden": "true" },
		});
		const isRtl = resolveCalendarDirection(this.plugin.setting) === "rtl";
		const backIcon = isRtl ? "chevron-right" : "chevron-left";
		const forwardIcon = isRtl ? "chevron-left" : "chevron-right";
		setIcon(icon, direction === "prev" ? backIcon : forwardIcon);
		this.bindNavigation(button, target);
	}
}
