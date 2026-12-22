import type { TFile, WorkspaceLeaf } from "obsidian";
import {
	Component,
	debounce,
	getAllTags,
	ItemView,
	MarkdownRenderer,
	SearchComponent,
	setIcon,
	setTooltip,
} from "obsidian";
import { getDirection, getLocal, t } from "src/languages";
import type NoteService from "src/services/NoteService";
import type { TJalali, TSetting } from "src/types";
import { jalaliMonthName, todayTehran } from "src/utils/dateUtils";
import { toFaNumber } from "src/utils/formatters";

import { extractCalloutMarkdown } from "./callouts";
import type { DateFilter } from "./dateRange";
import { DATE_FILTERS, getPresetRange, inDateRange } from "./dateRange";
import type { TimelineFilter } from "./model";
import {
	filterListMarkdown,
	matchesFilter,
	newestFirst,
	TIMELINE_FILTERS,
	weekdayName,
} from "./model";
import type { TimelineQuery } from "./search";
import { matchesTags, matchesWords, parseQuery } from "./search";

export const DAILY_NOTES_TIMELINE_VIEW = "persian-calendar-daily-notes-timeline";

const PAGE_SIZE = 20;
/** Notes read at the same time while searching. */
const SEARCH_BATCH = 50;

/** A note that was searched already carries the text to show. */
type DailyNote = { file: TFile; date: TJalali; markdown?: string };
type Results = {
	component: Component;
	notes: DailyNote[];
	nextIndex: number;
	query: TimelineQuery | null;
};

export default class DailyNotesTimeline extends ItemView {
	private filter: TimelineFilter = "all";
	private filterButtons = new Map<TimelineFilter, HTMLButtonElement>();
	private filtersEl!: HTMLElement;
	private entriesEl!: HTMLElement;
	private moreButton!: HTMLButtonElement;
	private statusEl!: HTMLElement;
	private dateLabel!: HTMLElement;
	private dateSelect!: HTMLSelectElement;
	private sortButton!: HTMLButtonElement;
	private search!: SearchComponent;
	private readonly searchSoon = debounce(() => this.applyFilters(), 250, true);
	private oldestFirst = false;
	private results?: Results;
	private notes: DailyNote[] = [];
	private visibleLimit = PAGE_SIZE;
	private selected?: string;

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
		this.refresh();
	}

	async onClose() {
		this.searchSoon.cancel();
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

		this.sortButton = options.createEl("button", {
			cls: "persian-calendar-timeline__sort",
			type: "button",
		});
		this.sortButton.addEventListener("click", () => {
			this.oldestFirst = !this.oldestFirst;
			this.applyFilters();
		});

		const search = options.createDiv({ cls: "persian-calendar-timeline__search" });
		this.search = new SearchComponent(search).onChange(() => this.searchSoon());
	}

	refresh() {
		if (this.filterButtons.size === 0) return;

		this.contentEl.dir = getDirection();
		for (const [filter, button] of this.filterButtons) {
			button.textContent = t(`timeline.filters.${filter}`);
		}
		for (const option of Array.from(this.dateSelect.options)) {
			option.setText(t(`timeline.dates.${option.value}`));
		}
		this.moreButton.textContent = t("timeline.loadMore");
		this.search.setPlaceholder(t("timeline.search"));
		this.search.inputEl.setAttribute("aria-label", t("timeline.search"));
		const active = this.noteService.current.profile;
		if (this.selected !== active?.id) {
			this.selected = active?.id;
			this.visibleLimit = PAGE_SIZE;
			this.contentEl.scrollTop = 0;
		}
		this.dateLabel.setText((active ? active.name + " · " : "") + t("timeline.dates.label"));
		this.notes = this.noteService.plugin.periodicLinks.dailyNotes();
		this.renderEntries();
	}

	private applyFilters() {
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
		const order = t(this.oldestFirst ? "timeline.order.oldest" : "timeline.order.newest");
		setIcon(this.sortButton, this.oldestFirst ? "arrow-down" : "arrow-up");
		setTooltip(this.sortButton, order);
		this.sortButton.setAttribute("aria-label", t("timeline.sort"));
		this.sortButton.setAttribute("aria-description", order);
		this.sortButton.setAttribute("aria-pressed", String(this.oldestFirst));
		for (const [value, button] of this.filterButtons) {
			button.setAttribute("aria-pressed", String(value === filter));
		}

		this.releaseRenderedMarkdown();
		this.entriesEl.empty();
		this.statusEl.setText("");
		this.moreButton.hidden = true;

		const range =
			dateFilter === "all"
				? null
				: getPresetRange(dateFilter, todayTehran(), this.setting.weekCalculation);

		const direction = this.oldestFirst ? -1 : 1;
		const notes = this.notes
			.filter(({ date }) => !range || inDateRange(date, range))
			.sort((a, b) => direction * newestFirst(a.date, b.date));
		if (notes.length === 0) {
			this.statusEl.setText(t(this.notes.length === 0 ? "timeline.empty" : "timeline.emptyRange"));
			return;
		}

		const query = parseQuery(this.search.getValue());
		const results: Results = {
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
			query,
		};
		this.results = results;
		if (query) void this.searchNotes(results, query);
		else void this.appendEntries(this.visibleLimit);
	}

	/** Keeps the notes whose shown text has the words, and reads all of them so that they can be counted. */
	private async searchNotes(results: Results, query: TimelineQuery) {
		this.statusEl.setText(t("timeline.searching"));
		const { filter } = this;
		const tagged = results.notes.filter(({ file }) => {
			const cache = this.app.metadataCache.getFileCache(file);
			return matchesTags(query, (cache && getAllTags(cache)) ?? []);
		});
		const found: DailyNote[] = [];
		for (let index = 0; index < tagged.length; index += SEARCH_BATCH) {
			const batch = tagged.slice(index, index + SEARCH_BATCH);
			const texts = await Promise.all(
				batch.map(({ file }) => this.readShown(file, filter).catch(() => null)),
			);
			if (results !== this.results) return;
			for (const [position, markdown] of texts.entries()) {
				const note = batch[position];
				// Only the "All" button also shows notes that have nothing to show.
				if (markdown === null || (filter !== "all" && !markdown)) continue;
				if (matchesWords(query, `${note.file.basename}\n${markdown}`)) {
					found.push({ ...note, markdown });
				}
			}
		}
		results.notes = found;
		await this.appendEntries(this.visibleLimit);
	}

	private async appendEntries(limit: number) {
		const results = this.results;
		if (!results) return;

		const { notes, component, query } = results;
		const filter = this.filter;
		let remaining = limit;
		this.moreButton.disabled = true;

		if (filter === "callouts" && !query) {
			this.statusEl.setText(t("timeline.loading"));
			while (results.nextIndex < notes.length && remaining > 0) {
				const batch = notes.slice(
					results.nextIndex,
					results.nextIndex + Math.min(PAGE_SIZE, remaining),
				);
				results.nextIndex += batch.length;
				const previews = await Promise.all(
					batch.map(({ file }) => this.readShown(file, filter).catch(() => "")),
				);
				if (results !== this.results) return;
				for (const [index, preview] of previews.entries()) {
					if (!preview) continue;
					void this.renderNote({ ...batch[index], markdown: preview }, filter, component);
					remaining--;
				}
			}
		} else {
			for (const note of notes.slice(results.nextIndex, results.nextIndex + limit)) {
				void this.renderNote(note, filter, component);
			}
			results.nextIndex += limit;
		}

		this.moreButton.hidden = results.nextIndex >= notes.length;
		this.moreButton.disabled = false;
		if (query) {
			const count = getLocal() === "fa" ? toFaNumber(notes.length) : String(notes.length);
			this.statusEl.setText(
				notes.length === 0
					? t("timeline.emptySearch")
					: t(notes.length === 1 ? "timeline.foundOne" : "timeline.found").replace(
							"{count}",
							count,
						),
			);
			return;
		}
		this.statusEl.setText(
			this.entriesEl.childElementCount === 0 ? t(`timeline.emptyFilters.${filter}`) : "",
		);
	}

	/** The part of a note that a filter shows. */
	private async readShown(file: TFile, filter: TimelineFilter): Promise<string> {
		const source = await this.app.vault.cachedRead(file);
		const cache = this.app.metadataCache.getFileCache(file);
		if (filter === "tasks" || filter === "lists") {
			return filterListMarkdown(source, cache?.listItems ?? [], filter);
		}
		const body = source.slice(cache?.frontmatterPosition?.end.offset ?? 0);
		return filter === "callouts" ? extractCalloutMarkdown(body) : body;
	}

	private async renderNote(
		{ file, date, markdown: shown }: DailyNote,
		filter: TimelineFilter,
		component: Component,
	) {
		const entry = this.entriesEl.createEl("article", { cls: "persian-calendar-timeline__note" });
		const title = entry.createEl("h2").createEl("button", {
			cls: "persian-calendar-timeline__note-link",
			type: "button",
		});
		title.createSpan({
			cls: "persian-calendar-timeline__note-filename",
			text: file.basename,
			attr: { dir: "auto" },
		});
		const locale = getLocal();
		title.createSpan({
			cls: "persian-calendar-timeline__note-weekday",
			text: weekdayName(date, locale),
		});
		const dateText = `${date.jd} ${jalaliMonthName(date.jm, locale)} ${date.jy}`;
		title.createSpan({
			cls: "persian-calendar-timeline__note-date",
			text: locale === "fa" ? toFaNumber(dateText) : dateText,
		});
		const service = this.noteService.current;
		title.addEventListener("click", () => {
			if (
				service.profile &&
				(this.noteService.current !== service ||
					service.getDailyNoteFile(date.jy, date.jm, date.jd) !== file)
			)
				return;
			void this.app.workspace.getLeaf("tab").openFile(file, { active: true });
		});
		const body = entry.createDiv({
			cls: ["markdown-rendered", "persian-calendar-timeline__preview"],
			attr: { dir: "auto" },
		});

		try {
			const markdown = shown ?? (await this.readShown(file, filter));
			if (this.results?.component !== component) return;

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
