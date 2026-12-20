import type { TFile, WorkspaceLeaf } from "obsidian";
import { Component, debounce, ItemView, MarkdownRenderer } from "obsidian";
import { getDirection, t } from "src/languages";
import type NoteService from "src/services/NoteService";
import type { TJalali, TSetting } from "src/types";
import { todayTehran } from "src/utils/dateUtils";

import { filterCalloutMarkdown } from "./callouts";
import type { DateFilter } from "./dateRange";
import { DATE_FILTERS, getPresetRange, inDateRange, parseCustomRange } from "./dateRange";
import type { TimelineFilter } from "./model";
import { filterListMarkdown, matchesFilter, newestFirst, TIMELINE_FILTERS } from "./model";

export const DAILY_NOTES_TIMELINE_VIEW = "persian-calendar-daily-notes-timeline";

const PAGE_SIZE = 20;

type DailyNote = { file: TFile; date: TJalali };
type Results = { component: Component; notes: DailyNote[]; nextIndex: number };

export default class DailyNotesTimeline extends ItemView {
	private filter: TimelineFilter = "all";
	private filterButtons = new Map<TimelineFilter, HTMLButtonElement>();
	private filtersEl!: HTMLElement;
	private entriesEl!: HTMLElement;
	private moreButton!: HTMLButtonElement;
	private statusEl!: HTMLElement;
	private dateLabel!: HTMLElement;
	private sortLabel!: HTMLElement;
	private dateSelect!: HTMLSelectElement;
	private sortSelect!: HTMLSelectElement;
	private rangeEl!: HTMLElement;
	private fromLabel!: HTMLElement;
	private toLabel!: HTMLElement;
	private fromInput!: HTMLInputElement;
	private toInput!: HTMLInputElement;
	private calloutLabel!: HTMLLabelElement;
	private calloutText!: HTMLElement;
	private calloutInput!: HTMLInputElement;
	private results?: Results;
	private notes: DailyNote[] = [];
	private visibleLimit = PAGE_SIZE;
	private readonly scheduleFilter = debounce(() => this.applyFilters(), 250, true);
	private readonly scheduleRefresh = debounce(() => this.refresh(), 150, true);

	constructor(
		leaf: WorkspaceLeaf,
		private readonly noteService: NoteService,
		private readonly setting: TSetting,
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
		const content = this.contentEl.createDiv({ cls: "persian-calendar-timeline__content" });
		this.filtersEl = content.createDiv({
			cls: "persian-calendar-timeline__filters",
			attr: { role: "group" },
		});
		for (const filter of TIMELINE_FILTERS) {
			const button = this.filtersEl.createEl("button", { type: "button" });
			button.addEventListener("click", () => {
				if (filter === this.filter) return;
				this.filter = filter;
				this.applyFilters();
			});
			this.filterButtons.set(filter, button);
		}
		this.renderOptions(content);
		this.statusEl = content.createEl("p", { attr: { role: "status" } });
		this.entriesEl = content.createDiv();
		this.moreButton = content.createEl("button", { type: "button" });
		this.moreButton.addEventListener("click", () => {
			this.visibleLimit += PAGE_SIZE;
			void this.appendEntries(PAGE_SIZE);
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
		this.scheduleFilter.cancel();
		this.releaseRenderedMarkdown();
		this.filterButtons.clear();
		this.contentEl.empty();
	}

	private renderOptions(content: HTMLElement) {
		const options = content.createDiv({ cls: "persian-calendar-timeline__options" });
		const dateControl = options.createEl("label");
		this.dateLabel = dateControl.createSpan();
		this.dateSelect = dateControl.createEl("select", { cls: "dropdown" });
		for (const value of DATE_FILTERS) {
			this.dateSelect.createEl("option", { value });
		}
		this.dateSelect.addEventListener("change", () => this.applyFilters());

		const sortControl = options.createEl("label");
		this.sortLabel = sortControl.createSpan();
		this.sortSelect = sortControl.createEl("select", { cls: "dropdown" });
		this.sortSelect.createEl("option", { value: "newest" });
		this.sortSelect.createEl("option", { value: "oldest" });
		this.sortSelect.addEventListener("change", () => this.applyFilters());

		this.rangeEl = options.createDiv({ cls: "persian-calendar-timeline__options" });
		const fromControl = this.rangeEl.createEl("label");
		this.fromLabel = fromControl.createSpan();
		this.fromInput = fromControl.createEl("input", { type: "text", attr: { dir: "ltr" } });
		const toControl = this.rangeEl.createEl("label");
		this.toLabel = toControl.createSpan();
		this.toInput = toControl.createEl("input", { type: "text", attr: { dir: "ltr" } });
		for (const input of [this.fromInput, this.toInput]) {
			input.addEventListener("input", () => this.scheduleFilter());
		}

		this.calloutLabel = options.createEl("label");
		this.calloutText = this.calloutLabel.createSpan();
		this.calloutInput = this.calloutLabel.createEl("input", { type: "search" });
		this.calloutInput.addEventListener("input", () => this.scheduleFilter());
	}

	refresh() {
		if (this.filterButtons.size === 0) return;

		this.contentEl.dir = getDirection();
		this.filtersEl.setAttribute("aria-label", t("timeline.filter"));
		for (const [filter, button] of this.filterButtons) {
			button.textContent = t(`timeline.filters.${filter}`);
		}
		this.dateLabel.setText(t("timeline.dateFilter"));
		this.sortLabel.setText(t("timeline.sort"));
		for (const option of Array.from(this.dateSelect.options)) {
			option.setText(t(`timeline.dates.${option.value}`));
		}
		for (const option of Array.from(this.sortSelect.options)) {
			option.setText(t(`timeline.order.${option.value}`));
		}
		this.fromLabel.setText(t("timeline.from"));
		this.toLabel.setText(t("timeline.to"));
		this.fromInput.placeholder = this.toInput.placeholder = t("timeline.dateExample");
		this.calloutText.setText(t("timeline.calloutSearch"));
		this.moreButton.textContent = t("timeline.loadMore");
		this.notes = this.app.vault.getMarkdownFiles().flatMap((file) => {
			const date = this.noteService.getDailyNoteDate(file);
			return date ? [{ file, date }] : [];
		});

		this.renderEntries();
	}

	private applyFilters() {
		this.scheduleFilter.cancel();
		this.visibleLimit = PAGE_SIZE;
		this.contentEl.scrollTop = 0;
		this.renderEntries();
	}

	private releaseRenderedMarkdown() {
		if (this.results) this.removeChild(this.results.component);
		this.results = undefined;
	}

	private renderEntries() {
		const dateFilter = this.dateSelect.value as DateFilter;
		const filter = this.filter;
		this.rangeEl.hidden = dateFilter !== "custom";
		this.calloutLabel.hidden = filter !== "callouts";
		for (const [value, button] of this.filterButtons) {
			button.setAttribute("aria-pressed", String(value === filter));
		}

		this.releaseRenderedMarkdown();
		this.entriesEl.empty();
		this.statusEl.setText("");
		this.moreButton.hidden = true;

		const range =
			dateFilter === "custom"
				? parseCustomRange(this.fromInput.value, this.toInput.value)
				: dateFilter === "all"
					? null
					: getPresetRange(dateFilter, todayTehran(), this.setting.weekCalculation);
		if (dateFilter === "custom" && !range) {
			this.statusEl.setText(t("timeline.invalidRange"));
			return;
		}

		const direction = this.sortSelect.value === "oldest" ? -1 : 1;
		const notes = this.notes
			.filter(({ date }) => !range || inDateRange(date, range))
			.sort((a, b) => direction * newestFirst(a.date, b.date));
		if (notes.length === 0) {
			this.statusEl.setText(t(this.notes.length === 0 ? "timeline.empty" : "timeline.emptyRange"));
			return;
		}

		this.results = {
			component: this.addChild(new Component()),
			notes:
				filter === "tasks" || filter === "lists"
					? notes.filter(({ file }) =>
							this.app.metadataCache
								.getFileCache(file)
								?.listItems?.some((item) => matchesFilter(item, filter)),
						)
					: notes,
			nextIndex: 0,
		};
		void this.appendEntries(this.visibleLimit);
	}

	private async appendEntries(limit: number) {
		const results = this.results;
		if (!results) return;

		const { notes, component } = results;
		const filter = this.filter;
		let remaining = limit;
		this.moreButton.disabled = true;

		if (filter === "callouts") {
			this.statusEl.setText(t("timeline.loading"));
			const query = this.calloutInput.value;
			while (results.nextIndex < notes.length && remaining > 0) {
				const batch = notes.slice(
					results.nextIndex,
					results.nextIndex + Math.min(PAGE_SIZE, remaining),
				);
				results.nextIndex += batch.length;
				const previews = await Promise.all(batch.map(({ file }) => this.readCallouts(file, query)));
				if (results !== this.results) return;
				for (const [index, preview] of previews.entries()) {
					if (!preview) continue;
					void this.renderNote(batch[index].file, filter, component, preview);
					remaining--;
				}
			}
		} else {
			for (const { file } of notes.slice(results.nextIndex, results.nextIndex + limit)) {
				void this.renderNote(file, filter, component);
			}
			results.nextIndex += limit;
		}

		this.moreButton.hidden = results.nextIndex >= notes.length;
		this.moreButton.disabled = false;
		this.statusEl.setText(
			this.entriesEl.childElementCount === 0 ? t(`timeline.emptyFilters.${filter}`) : "",
		);
	}

	private async readCallouts(file: TFile, query: string): Promise<string> {
		try {
			const source = await this.app.vault.cachedRead(file);
			const start = this.app.metadataCache.getFileCache(file)?.frontmatterPosition?.end.offset ?? 0;
			return filterCalloutMarkdown(source.slice(start), query);
		} catch {
			return "";
		}
	}

	private async renderNote(
		file: TFile,
		filter: TimelineFilter,
		component: Component,
		callouts?: string,
	) {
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
		const body = entry.createDiv({
			cls: ["markdown-rendered", "persian-calendar-timeline__preview"],
			attr: { dir: "auto" },
		});

		try {
			const source = callouts ?? (await this.app.vault.cachedRead(file));
			if (this.results?.component !== component) return;

			const cache = this.app.metadataCache.getFileCache(file);
			let markdown = source;
			if (filter === "all") {
				markdown = source.slice(cache?.frontmatterPosition?.end.offset ?? 0);
			} else if (filter === "tasks" || filter === "lists") {
				markdown = filterListMarkdown(source, cache?.listItems ?? [], filter);
			}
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
