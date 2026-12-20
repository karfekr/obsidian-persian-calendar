import type { TFile, WorkspaceLeaf } from "obsidian";
import { Component, debounce, ItemView, MarkdownRenderer } from "obsidian";
import { getDirection, t } from "src/languages";
import type NoteService from "src/services/NoteService";
import type { TJalali } from "src/types";

import type { TimelineFilter } from "./model";
import { filterListMarkdown, matchesFilter, newestFirst, TIMELINE_FILTERS } from "./model";

export const DAILY_NOTES_TIMELINE_VIEW = "persian-calendar-daily-notes-timeline";

const PAGE_SIZE = 20;

type DailyNote = { file: TFile; date: TJalali };

export default class DailyNotesTimeline extends ItemView {
	private filter: TimelineFilter = "all";
	private filterButtons = new Map<TimelineFilter, HTMLButtonElement>();
	private filtersEl!: HTMLElement;
	private entriesEl!: HTMLElement;
	private moreButton!: HTMLButtonElement;
	private renderComponent?: Component;
	private notes: DailyNote[] = [];
	private visibleCount = PAGE_SIZE;
	private readonly scheduleRefresh = debounce(() => this.refresh(), 150, true);

	constructor(
		leaf: WorkspaceLeaf,
		private readonly noteService: NoteService,
	) {
		super(leaf);
	}

	getViewType() {
		return DAILY_NOTES_TIMELINE_VIEW;
	}

	getDisplayText() {
		return t("timeline.title");
	}

	getIcon() {
		return "list-tree";
	}

	async onOpen() {
		this.contentEl.addClass("persian-calendar", "persian-calendar-timeline");
		this.filtersEl = this.contentEl.createDiv({
			cls: "persian-calendar-timeline__filters",
			attr: { role: "group" },
		});
		for (const filter of TIMELINE_FILTERS) {
			const button = this.filtersEl.createEl("button", { type: "button" });
			button.addEventListener("click", () => {
				if (filter === this.filter) return;
				this.filter = filter;
				this.visibleCount = PAGE_SIZE;
				this.contentEl.scrollTop = 0;
				this.renderEntries();
			});
			this.filterButtons.set(filter, button);
		}
		this.entriesEl = this.contentEl.createDiv();
		this.moreButton = this.contentEl.createEl("button", { type: "button" });
		this.moreButton.addEventListener("click", () => {
			const from = this.visibleCount;
			this.visibleCount += PAGE_SIZE;
			this.appendEntries(from);
		});
		this.registerEvent(this.app.vault.on("create", this.scheduleRefresh));
		this.registerEvent(this.app.vault.on("delete", this.scheduleRefresh));
		this.registerEvent(this.app.vault.on("rename", this.scheduleRefresh));
		this.registerEvent(
			this.app.metadataCache.on("changed", (file) => {
				if (this.noteService.getDailyNoteDate(file)) this.scheduleRefresh();
			}),
		);
		this.refresh();
	}

	async onClose() {
		this.scheduleRefresh.cancel();
		this.releaseRenderedMarkdown();
		this.filterButtons.clear();
		this.contentEl.empty();
	}

	refresh() {
		if (this.filterButtons.size === 0) return;

		this.contentEl.dir = getDirection();
		this.filtersEl.setAttribute("aria-label", t("timeline.filter"));
		for (const [filter, button] of this.filterButtons) {
			button.textContent = t(`timeline.filters.${filter}`);
		}
		this.moreButton.textContent = t("timeline.loadMore");
		this.notes = this.app.vault
			.getMarkdownFiles()
			.flatMap((file) => {
				const date = this.noteService.getDailyNoteDate(file);
				return date ? [{ file, date }] : [];
			})
			.sort((a, b) => newestFirst(a.date, b.date));

		this.renderEntries();
	}

	private releaseRenderedMarkdown() {
		if (this.renderComponent) this.removeChild(this.renderComponent);
		this.renderComponent = undefined;
	}

	private renderEntries() {
		for (const [filter, button] of this.filterButtons) {
			button.setAttribute("aria-pressed", String(filter === this.filter));
		}

		this.releaseRenderedMarkdown();
		this.entriesEl.empty();
		this.renderComponent = this.addChild(new Component());
		this.appendEntries(0);
	}

	private appendEntries(from: number) {
		const component = this.renderComponent;
		if (!component) return;

		const filter = this.filter;
		const notes =
			filter === "all"
				? this.notes
				: this.notes.filter(({ file }) =>
						this.app.metadataCache
							.getFileCache(file)
							?.listItems?.some((item) => matchesFilter(item, filter)),
					);

		this.moreButton.hidden = notes.length <= this.visibleCount;
		if (notes.length === 0) {
			this.entriesEl.createEl("p", {
				text: t(this.notes.length === 0 ? "timeline.empty" : `timeline.emptyFilters.${filter}`),
				attr: { role: "status" },
			});
			return;
		}

		for (const { file } of notes.slice(from, this.visibleCount)) {
			void this.renderNote(file, filter, component);
		}
	}

	private async renderNote(file: TFile, filter: TimelineFilter, component: Component) {
		const entry = this.entriesEl.createEl("article", { cls: "persian-calendar-timeline__note" });
		const title = entry.createEl("h2").createEl("button", {
			cls: "persian-calendar-timeline__note-link",
			text: file.basename,
			type: "button",
			attr: { dir: "auto" },
		});
		title.addEventListener("click", () => {
			void this.app.workspace.getLeaf("tab").openFile(file, { active: true });
		});
		const body = entry.createDiv({ cls: "markdown-rendered", attr: { dir: "auto" } });

		try {
			const source = await this.app.vault.cachedRead(file);
			if (this.renderComponent !== component) return;

			const cache = this.app.metadataCache.getFileCache(file);
			const markdown =
				filter === "all"
					? source.slice(cache?.frontmatterPosition?.end.offset ?? 0)
					: filterListMarkdown(source, cache?.listItems ?? [], filter);

			await MarkdownRenderer.render(this.app, markdown, body, file.path, component);
			for (const checkbox of body.querySelectorAll<HTMLInputElement>(
				"input.task-list-item-checkbox",
			)) {
				checkbox.disabled = true;
			}
			for (const link of body.querySelectorAll<HTMLAnchorElement>("a.internal-link[data-href]")) {
				link.addEventListener("click", (event) => {
					const target = link.dataset.href;
					if (!target || event.defaultPrevented) return;
					event.preventDefault();
					void this.app.workspace.openLinkText(target, file.path, "tab");
				});
			}
		} catch {
			body.setText(t("timeline.readError"));
		}
	}
}
