import type { CachedMetadata, TFile, ViewStateResult, WorkspaceLeaf } from "obsidian";
import {
	Component,
	getAllTags,
	ItemView,
	MarkdownRenderer,
	Notice,
	setIcon,
	setTooltip,
} from "obsidian";
import { getDirection, getLocal, t } from "src/languages";
import type NoteService from "src/services/NoteService";
import type { NoteKind, TSetting } from "src/types";
import { toFaNumber } from "src/utils/formatters";
import { enabledKinds, kinds } from "src/services/profiles";
import FilterModal from "./FilterModal";
import type { FilterDraft } from "./FilterModal";
import type { PreviewOutcome, TimelineNote } from "./filtering";
import { matchesMetadata, projectMarkdown } from "./filtering";
import type { TimelineFilter } from "./model";
import {
	compareTimelineNotes,
	formatTimelineNoteHeader,
	periodicNoteTarget,
	periodStartDate,
} from "./model";
import { matchesTags, matchesWords, parseQuery } from "./search";
import type { TimelineQuery } from "./search";
import { normalizeTimelinePreferences, normalizeTimelineState, visibleCategories } from "./state";

export const DAILY_NOTES_TIMELINE_VIEW = "persian-calendar-daily-notes-timeline";
export const DEFAULT_PREVIEW_MAX_HEIGHT = 240;

const PAGE_SIZE = 20;
const READ_BATCH = 8;
const PREVIEW_CACHE_SIZE = 128;
const MAX_CACHED_PREVIEW_LENGTH = 16_384;
const OVERFLOW_TOLERANCE_PX = 1;
const PREVIEW_TRANSITION_DURATION_MS = 280;
const PREVIEW_TRANSITION_CLEANUP_BUFFER_MS = 80;

export type DailyNotesTimelineOptions = {
	previewMaxHeight?: number;
};

type CachedPreview = {
	path: string;
	mtime: number;
	size: number;
	cache: CachedMetadata | null;
	category: TimelineFilter;
	outcome: PreviewOutcome;
};

type PreviewAnimation = {
	token: number;
	expanding: boolean;
	timerId?: number;
	onTransitionEnd: (event: TransitionEvent) => void;
};

type PreviewEntry = {
	path: string;
	component: Component;
	entry: HTMLElement;
	wrap: HTMLElement;
	body: HTMLElement;
	toggle: HTMLButtonElement;
	toggleLabel: HTMLElement;
	toggleIcon: HTMLElement;
	overflowing: boolean;
	animation?: PreviewAnimation;
};

type ScrollAnchor = {
	target: HTMLElement;
	offsetBefore: number;
};

type ActiveScrollAnchor = {
	token: number;
	anchor: ScrollAnchor;
	expectedScrollTop: number;
	rafId?: number;
};

type Results = {
	component: Component;
	notes: TimelineNote[];
	category: TimelineFilter;
	nextIndex: number;
	matched: number;
	failed: number;
	pending: number;
	busy: boolean;
	total?: number;
	firstPage?: Set<TFile>;
	previews: PreviewEntry[];
};

export default class DailyNotesTimeline extends ItemView {
	private state = normalizeTimelineState(null);
	private oldestFirst = false;
	private opened = false;
	private filterButtons = new Map<TimelineFilter, HTMLButtonElement>();
	private filtersEl!: HTMLElement;
	private filterButton!: HTMLButtonElement;
	private entriesEl!: HTMLElement;
	private moreButton!: HTMLButtonElement;
	private announceEl!: HTMLElement;
	private emptyEl!: HTMLElement;
	private contentRegion!: HTMLElement;
	private sortButton!: HTMLButtonElement;
	private chipsEl!: HTMLElement;
	private searchButton!: HTMLButtonElement;
	private searchFields!: Record<
		"include" | "exclude",
		{ label: HTMLElement; input: HTMLInputElement }
	>;
	private matchCountEl!: HTMLElement;
	private searchTimer?: number;
	private results?: Results;
	private notes: TimelineNote[] = [];
	private sourceFailed = false;
	private previewCache = new Map<TFile, CachedPreview>();
	private expandedPaths = new Set<string>();
	private observedPreviews = new Map<HTMLElement, PreviewEntry>();
	private resizeObserver?: ResizeObserver;
	private previewIdCounter = 0;
	private animationTokenCounter = 0;
	private activeScrollAnchor?: ActiveScrollAnchor;
	private measuredPreviewMaxHeight?: number;
	private visibleLimit = PAGE_SIZE;
	private selected?: string;
	private modal?: FilterModal;

	constructor(
		leaf: WorkspaceLeaf,
		private readonly noteService: NoteService,
		private readonly setting: TSetting,
		private readonly options?: DailyNotesTimelineOptions,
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

	getState(): Record<string, unknown> {
		return { ...this.state };
	}

	async setState(value: unknown, result: ViewStateResult) {
		this.state = normalizeTimelineState(value, visibleCategories(this.setting.timeline));
		await super.setState(value, result);
		if (this.opened) this.applyFilters();
	}

	async onOpen() {
		this.opened = true;
		this.contentEl.addClass("persian-calendar", "persian-calendar-timeline");
		const maxHeight = this.configuredPreviewMaxHeight();
		if (maxHeight !== undefined) {
			this.contentEl.setCssProps?.({
				"--persian-calendar-timeline-preview-max-height": `${maxHeight}px`,
			});
		}
		if (typeof ResizeObserver === "function") {
			this.resizeObserver = new ResizeObserver((entries) => {
				if (!this.opened) return;
				const updates: Array<{ item: PreviewEntry; overflowing: boolean }> = [];
				for (const entry of entries) {
					const item = this.observedPreviews.get(entry.target as HTMLElement);
					if (!item || this.results?.component !== item.component) continue;
					updates.push({
						item,
						overflowing: this.isOverflowing(item, this.expandedPaths.has(item.path)),
					});
				}
				for (const { item, overflowing } of updates) {
					this.applyOverflowState(item, overflowing);
					if (overflowing && item.animation?.expanding) {
						item.wrap.setCssProps?.({
							"--persian-calendar-timeline-preview-animate-height": `${this.measurePreviewContentHeight(item)}px`,
						});
					}
				}
			});
		}
		const content = this.contentEl.createDiv({ cls: "persian-calendar-timeline__content" });
		const toolbar = content.createDiv({ cls: "persian-calendar-timeline__toolbar" });
		this.filtersEl = toolbar.createDiv({
			cls: "persian-calendar-timeline__filters",
			attr: { role: "group" },
		});
		const actions = toolbar.createDiv({ cls: "persian-calendar-timeline__actions" });
		this.sortButton = actions.createEl("button", {
			cls: "persian-calendar-timeline__sort",
			type: "button",
		});
		this.sortButton.addEventListener("click", () => {
			void this.toggleSortOrder();
		});
		this.filterButton = actions.createEl("button", {
			cls: "persian-calendar-timeline__filter-button",
			type: "button",
		});
		this.filterButton.addEventListener("click", () => this.openFilters());
		this.searchButton = actions.createEl("button", {
			cls: "persian-calendar-timeline__search-button",
			type: "button",
			attr: { "aria-expanded": "false" },
		});
		setIcon(this.searchButton, "search");
		const searchControls = content.createDiv({ cls: "persian-calendar-timeline__search-controls" });
		searchControls.hidden = true;
		const onSearch = () => {
			window.clearTimeout(this.searchTimer);
			this.releaseRenderedMarkdown();
			this.entriesEl.empty();
			this.moreButton.hidden = true;
			this.matchCountEl.empty();
			this.visibleLimit = PAGE_SIZE;
			this.searchTimer = window.setTimeout(() => this.applyFilters(false), 200);
		};
		const createField = () => {
			const wrapper = searchControls.createEl("label");
			const label = wrapper.createSpan();
			const input = wrapper.createEl("input", { type: "search" });
			input.addEventListener("input", onSearch);
			return { label, input };
		};
		this.searchFields = { include: createField(), exclude: createField() };
		this.searchButton.addEventListener("click", () => {
			searchControls.hidden = !searchControls.hidden;
			this.searchButton.setAttribute("aria-expanded", String(!searchControls.hidden));
			if (searchControls.hidden) {
				this.searchFields.include.input.value = "";
				this.searchFields.exclude.input.value = "";
				this.applyFilters(false);
			} else this.searchFields.include.input.focus();
		});
		this.chipsEl = content.createDiv({ cls: "persian-calendar-timeline__chips" });
		this.contentRegion = content.createDiv({ cls: "persian-calendar-timeline__results" });
		this.matchCountEl = this.contentRegion.createDiv({
			cls: "persian-calendar-timeline__match-count",
		});
		this.announceEl = this.contentRegion.createDiv({
			cls: "persian-calendar-timeline__announcement",
			attr: { role: "status", "aria-live": "polite" },
		});
		this.emptyEl = this.contentRegion.createDiv({ cls: "persian-calendar-timeline__empty" });
		this.entriesEl = this.contentRegion.createDiv();
		this.moreButton = this.contentRegion.createEl("button", { type: "button" });
		this.moreButton.addEventListener("click", () => {
			if (!this.results || this.results.busy) return;
			this.visibleLimit += PAGE_SIZE;
			void this.appendEntries(PAGE_SIZE);
		});
		this.refresh();
	}

	async onClose() {
		this.opened = false;
		window.clearTimeout(this.searchTimer);
		this.modal?.close();
		this.releaseRenderedMarkdown();
		this.resizeObserver?.disconnect();
		this.resizeObserver = undefined;
		this.expandedPaths.clear();
		this.measuredPreviewMaxHeight = undefined;
		this.filterButtons.clear();
		this.previewCache.clear();
		this.contentEl.empty();
	}

	private enabledNoteKinds(): NoteKind[] {
		return enabledKinds(this.noteService.current?.setting ?? this.setting);
	}

	private effectiveNoteKinds(): NoteKind[] {
		const enabled = this.enabledNoteKinds();
		const active = this.state.noteKinds.filter((kind) => enabled.includes(kind));
		return active.length ? active : enabled;
	}

	private openFilters() {
		if (this.modal) return;
		const expected = this.setting.timeline;
		const profile = this.selected;
		const availableKinds = this.enabledNoteKinds();
		const modal = new FilterModal(
			this.app,
			{ noteKinds: this.effectiveNoteKinds(), preferences: expected },
			async (draft: FilterDraft) => {
				if (!this.opened || this.selected !== profile) return;
				const preferences = normalizeTimelinePreferences(draft.preferences);
				if (JSON.stringify(preferences) !== JSON.stringify(expected)) {
					await this.noteService.plugin.saveTimelinePreferences(preferences, expected);
				}
				if (!this.opened || this.selected !== profile) return;
				const nextNoteKinds =
					availableKinds.length > 1
						? draft.noteKinds.filter((kind) => availableKinds.includes(kind))
						: this.state.noteKinds;
				const state = normalizeTimelineState(
					{ ...this.state, noteKinds: nextNoteKinds },
					visibleCategories(this.setting.timeline),
				);
				const changed = JSON.stringify(state) !== JSON.stringify(this.state);
				this.state = state;
				if (changed) this.applyFilters();
				else this.renderControls();
			},
			availableKinds,
		);
		this.modal = modal;
		modal.setCloseCallback(() => {
			if (this.modal === modal) this.modal = undefined;
			if (this.opened) this.filterButton.focus();
		});
		modal.open();
	}

	private async toggleSortOrder() {
		try {
			await this.noteService.plugin.toggleTimelineSortOrder();
		} catch {
			new Notice(t("timeline.sortSaveError"));
		}
	}

	refreshPreferences() {
		if (!this.opened) return;
		const category = this.state.category;
		const oldestFirst = this.oldestFirst;
		this.oldestFirst = this.setting.timeline.oldestFirst;
		this.state = normalizeTimelineState(this.state, visibleCategories(this.setting.timeline));
		if (category !== this.state.category || oldestFirst !== this.oldestFirst) {
			this.applyFilters(category !== this.state.category);
		} else {
			this.renderControls();
		}
	}

	hasPendingResults() {
		return !!this.results?.pending;
	}

	refresh() {
		if (!this.opened) return;
		this.previewCache.clear();
		const active = this.noteService.current.profile?.id ?? "default";
		const previous = this.selected;
		if (previous !== active) {
			if (previous !== undefined) this.modal?.close();
			this.visibleLimit = PAGE_SIZE;
			this.expandedPaths.clear();
			this.contentEl.scrollTop = 0;
		}
		this.selected = active;
		this.oldestFirst = this.setting.timeline.oldestFirst;
		this.state = normalizeTimelineState(this.state, visibleCategories(this.setting.timeline));
		this.sourceFailed = false;
		try {
			this.notes = this.noteService.plugin.periodicLinks
				.periodicNotes()
				.map(({ file, info }) => ({ file, info, date: periodStartDate(info) }));
			if (this.expandedPaths.size) {
				const existing = new Set(this.notes.map(({ file }) => file.path));
				for (const path of this.expandedPaths) {
					if (!existing.has(path)) this.expandedPaths.delete(path);
				}
			}
		} catch {
			this.notes = [];
			this.sourceFailed = true;
		}
		this.renderControls();
		this.renderEntries();
	}

	private renderControls() {
		this.contentEl.dir = getDirection();
		const categories = visibleCategories(this.setting.timeline);
		if (categories.join() !== [...this.filterButtons.keys()].join()) {
			const focused = this.filtersEl.contains(this.contentEl.ownerDocument.activeElement);
			this.filtersEl.empty();
			this.filterButtons.clear();
			for (const category of categories) {
				const button = this.filtersEl.createEl("button", { type: "button" });
				button.addEventListener("click", () => {
					if (category === this.state.category) return;
					this.state = { ...this.state, category };
					this.applyFilters();
				});
				this.filterButtons.set(category, button);
			}
			if (focused) this.filterButtons.get(this.state.category)?.focus();
		}
		for (const [category, button] of this.filterButtons) {
			button.textContent = t("timeline.filters." + category);
			button.setAttribute("aria-pressed", String(category === this.state.category));
		}
		const order = t(this.oldestFirst ? "timeline.order.oldest" : "timeline.order.newest");
		setIcon(this.sortButton, this.oldestFirst ? "arrow-down" : "arrow-up");
		setTooltip(this.sortButton, order);
		this.sortButton.setAttribute("aria-label", t("timeline.sort"));
		this.sortButton.setAttribute("aria-description", order);
		this.sortButton.setAttribute("aria-pressed", String(this.oldestFirst));
		const search = t("timeline.search");
		this.searchButton.setAttribute("aria-label", search);
		setTooltip(this.searchButton, search);
		for (const [name, { label, input }] of Object.entries(this.searchFields)) {
			label.setText(t("timeline." + name));
			input.dir = getDirection();
			input.setAttribute("placeholder", t("timeline.searchPlaceholder"));
		}
		this.moreButton.setText(t("timeline.loadMore"));
		this.renderKindFilter();
		for (const item of this.results?.previews ?? []) {
			if (item.overflowing) {
				this.applyExpansionState(item, this.expandedPaths.has(item.path));
			}
		}
	}

	private localized(value: string) {
		return getLocal() === "fa" ? toFaNumber(value) : value;
	}

	private hasKindFilter() {
		const enabled = this.enabledNoteKinds();
		return enabled.length > 1 && this.effectiveNoteKinds().length !== enabled.length;
	}

	private renderKindFilter() {
		const active = this.hasKindFilter();
		this.filterButton.empty();
		setIcon(this.filterButton, "sliders-horizontal");
		const label = t("timeline.filterTitle");
		this.filterButton.setAttribute("aria-label", label);
		setTooltip(this.filterButton, label);
		const focused = this.chipsEl.contains(this.contentEl.ownerDocument.activeElement);
		this.chipsEl.empty();
		this.chipsEl.hidden = !active;
		if (active) {
			const text = this.effectiveNoteKinds()
				.map((kind) => t("timeline.kinds." + kind))
				.join(" · ");
			const button = this.chipsEl.createEl("button", {
				type: "button",
				attr: { "aria-label": t("timeline.removeFilter") + " " + text },
			});
			button.createSpan({ text, attr: { dir: "auto" } });
			setIcon(button.createSpan(), "x");
			button.addEventListener("click", () => this.clearFilters());
		}
		if (focused) this.filterButton.focus();
	}

	private clearFilters() {
		this.state = { ...this.state, noteKinds: [...kinds] };
		this.applyFilters();
	}

	private applyFilters(saveLayout = true) {
		this.visibleLimit = PAGE_SIZE;
		this.contentEl.scrollTop = 0;
		this.renderControls();
		if (saveLayout) void this.app.workspace.requestSaveLayout();
		this.renderEntries();
	}

	private releaseRenderedMarkdown() {
		this.cancelAllPreviewAnimations();
		this.resizeObserver?.disconnect();
		this.observedPreviews.clear();
		if (this.results) this.removeChild(this.results.component);
		this.results = undefined;
	}

	private renderEntries() {
		window.clearTimeout(this.searchTimer);
		this.releaseRenderedMarkdown();
		this.matchCountEl.empty();
		this.entriesEl.empty();
		this.emptyEl.empty();
		this.emptyEl.hidden = true;
		this.moreButton.hidden = true;
		this.announceEl.empty();
		this.contentRegion.setAttribute("aria-busy", "false");
		if (this.sourceFailed) {
			this.showEmpty("error", () => this.refresh());
			return;
		}
		const state = this.state;
		if (!this.notes.length) {
			this.showEmpty("emptySource");
			return;
		}
		const include = parseQuery(this.searchFields.include.input.value);
		const exclude = parseQuery(this.searchFields.exclude.input.value);
		const activeKinds = this.effectiveNoteKinds();
		const notes = this.notes
			.filter(({ file, info }) => {
				if (!activeKinds.includes(info.type)) return false;
				if (state.category !== "tasks" && state.category !== "lists") return true;
				try {
					const cache = this.app.metadataCache.getFileCache(file);
					return !cache || matchesMetadata(cache, state.category);
				} catch {
					// Retain this candidate so the read phase reports an error rather than an empty result.
					return true;
				}
			})
			.sort((a, b) => compareTimelineNotes(a, b, this.oldestFirst));
		this.results = {
			component: this.addChild(new Component()),
			notes,
			category: state.category,
			nextIndex: 0,
			matched: 0,
			failed: 0,
			pending: 0,
			busy: false,
			previews: [],
		};
		if (include || exclude) void this.findMatches(this.results, include, exclude);
		else void this.appendEntries(this.visibleLimit);
	}

	private async findMatches(
		results: Results,
		include: TimelineQuery | null,
		exclude: TimelineQuery | null,
	) {
		this.contentRegion.setAttribute("aria-busy", "true");
		this.showEmpty("loading");
		const matches: TimelineNote[] = [];
		results.firstPage = new Set();
		for (let index = 0; index < results.notes.length; index += READ_BATCH) {
			const batch = results.notes.slice(index, index + READ_BATCH);
			const previews = await Promise.all(
				batch.map((note) => this.searchPreview(note, results, include, exclude)),
			);
			if (this.results !== results) return;
			for (const [offset, preview] of previews.entries()) {
				if (preview.kind === "match") {
					matches.push(batch[offset]);
					if (matches.length <= PAGE_SIZE) results.firstPage.add(batch[offset].file);
				} else if (preview.kind === "pending") results.pending++;
				else if (preview.kind === "error") results.failed++;
			}
			if (index + READ_BATCH < results.notes.length) {
				await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
				if (this.results !== results) return;
			}
		}
		results.firstPage = undefined;
		results.notes = matches;
		results.total = matches.length;
		await this.appendEntries(this.visibleLimit);
	}

	private async searchPreview(
		note: TimelineNote,
		results: Results,
		include: TimelineQuery | null,
		exclude: TimelineQuery | null,
	): Promise<PreviewOutcome> {
		try {
			if (include?.tags.length || exclude?.tags.length) {
				const cache = this.app.metadataCache.getFileCache(note.file);
				if (!cache) return { kind: "pending" };
				const tags = getAllTags(cache) ?? [];
				if (
					(include && !matchesTags(include, tags)) ||
					(exclude && matchesTags(exclude, tags, "any"))
				)
					return { kind: "no-match" };
			}
			const preview = await this.readPreview(note, results);
			if (preview.kind === "match") {
				const text = `${note.file.basename}\n${preview.markdown}`;
				if (
					(include && !matchesWords(include, text)) ||
					(exclude && matchesWords(exclude, text, "any"))
				)
					return { kind: "no-match" };
			}
			return preview;
		} catch {
			return { kind: "error" };
		}
	}

	private formatMatchCount(total: number) {
		return t(total === 1 ? "timeline.noteMatched" : "timeline.notesMatched").replace(
			"{count}",
			this.localized(String(total)),
		);
	}

	private showEmpty(reason: "emptySource" | "noMatches" | "loading" | "error", retry?: () => void) {
		this.emptyEl.empty();
		this.emptyEl.hidden = false;
		const body = this.emptyEl.createDiv({ cls: "persian-calendar-timeline__empty-body" });
		const icon = body.createDiv({
			cls: "persian-calendar-timeline__empty-icon",
			attr: { "aria-hidden": "true" },
		});
		setIcon(
			icon,
			reason === "error"
				? "circle-alert"
				: reason === "loading"
					? "loader-circle"
					: reason === "emptySource"
						? "notebook"
						: "search-x",
		);
		const message = t("timeline." + reason);
		body.createDiv({ text: message });
		this.announceEl.setText(message);
		if (retry)
			body
				.createEl("button", { type: "button", text: t("timeline.retry") })
				.addEventListener("click", () => {
					retry();
					this.filterButton.focus();
				});
		if (reason === "noMatches" && this.hasKindFilter()) {
			body
				.createEl("button", { type: "button", text: t("timeline.clearFilters") })
				.addEventListener("click", () => {
					this.clearFilters();
					this.filterButton.focus();
				});
		}
	}

	private async readPreview(note: TimelineNote, results: Results): Promise<PreviewOutcome> {
		const { file } = note;
		const { category } = results;
		try {
			const needsMetadata = category === "tasks" || category === "lists";
			const cache = needsMetadata ? this.app.metadataCache.getFileCache(file) : null;
			if (needsMetadata && !cache) return { kind: "pending" };
			if (cache && !matchesMetadata(cache, category)) return { kind: "no-match" };
			const { mtime, size } = file.stat;
			const path = file.path;
			const saved = this.previewCache.get(file);
			if (
				saved &&
				saved.path === path &&
				saved.mtime === mtime &&
				saved.size === size &&
				saved.cache === cache &&
				saved.category === category
			) {
				this.previewCache.delete(file);
				this.previewCache.set(file, saved);
				return saved.outcome;
			}
			const source = await this.app.vault.cachedRead(file);
			if (
				this.results !== results ||
				file.path !== path ||
				file.stat.mtime !== mtime ||
				file.stat.size !== size
			) {
				return { kind: "pending" };
			}
			const latest = needsMetadata ? this.app.metadataCache.getFileCache(file) : null;
			const outcome = projectMarkdown(source, latest, category);
			if (
				outcome.kind === "no-match" ||
				(outcome.kind === "match" && outcome.markdown.length <= MAX_CACHED_PREVIEW_LENGTH)
			) {
				this.previewCache.delete(file);
				this.previewCache.set(file, { path, mtime, size, cache: latest, category, outcome });
				if (this.previewCache.size > PREVIEW_CACHE_SIZE) {
					for (const oldest of this.previewCache.keys()) {
						if (results.firstPage?.has(oldest)) continue;
						this.previewCache.delete(oldest);
						break;
					}
				}
			}
			return outcome;
		} catch {
			return { kind: "error" };
		}
	}

	private async appendEntries(limit: number) {
		const results = this.results;
		if (!results || results.busy) return;
		results.busy = true;
		this.moreButton.disabled = true;
		this.contentRegion.setAttribute("aria-busy", "true");
		if (!results.matched) this.showEmpty("loading");
		else this.announceEl.setText(t("timeline.loading"));
		let remaining = limit;
		while (results.nextIndex < results.notes.length && remaining > 0) {
			const batch = results.notes.slice(
				results.nextIndex,
				results.nextIndex + Math.min(READ_BATCH, remaining),
			);
			const previews = await Promise.all(batch.map((note) => this.readPreview(note, results)));
			if (this.results !== results) return;
			results.nextIndex += batch.length;
			for (const [index, preview] of previews.entries()) {
				if (preview.kind === "pending") results.pending++;
				else if (preview.kind === "error") results.failed++;
				else if (preview.kind === "match") {
					this.emptyEl.hidden = true;
					const rendered = await this.renderNote(batch[index], results.component, preview.markdown);
					if (this.results !== results) return;
					if (rendered) results.matched++;
					else results.failed++;
					remaining--;
				}
			}
			if (remaining > 0 && results.nextIndex < results.notes.length) {
				await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
				if (this.results !== results) return;
			}
		}
		if (this.results !== results) return;
		results.busy = false;
		this.contentRegion.setAttribute("aria-busy", "false");
		this.moreButton.disabled = false;
		this.moreButton.hidden = results.nextIndex >= results.notes.length;
		if (!results.matched && !this.entriesEl.childElementCount) {
			this.showEmpty(
				results.failed ? "error" : results.pending ? "loading" : "noMatches",
				results.failed || results.pending ? () => this.renderEntries() : undefined,
			);
			return;
		}
		this.emptyEl.hidden = true;
		const count =
			results.total !== undefined
				? this.formatMatchCount(results.total)
				: t(results.matched === 1 ? "timeline.noteShown" : "timeline.notesShown").replace(
						"{count}",
						this.localized(String(results.matched)),
					);
		const summary =
			results.failed || results.pending
				? count + " " + t(results.failed ? "timeline.partialError" : "timeline.pending")
				: count;
		if (results.total !== undefined) this.matchCountEl.setText(summary);
		this.announceEl.setText(summary);
	}

	private async renderNote({ file, info }: TimelineNote, component: Component, markdown: string) {
		const entry = this.entriesEl.createEl("article", {
			cls:
				info.type === "daily"
					? "persian-calendar-timeline__note"
					: ["persian-calendar-timeline__note", `persian-calendar-timeline__note--${info.type}`],
		});
		const title = entry.createEl("h2").createEl("button", {
			cls: "persian-calendar-timeline__note-link",
			type: "button",
		});
		title.createSpan({
			cls: "persian-calendar-timeline__note-filename",
			text: file.basename,
			attr: { dir: "auto" },
		});
		const { weekday, date: dateText } = formatTimelineNoteHeader(info, getLocal());
		if (weekday) {
			title.createSpan({
				cls: "persian-calendar-timeline__note-weekday",
				text: weekday,
			});
		}
		if (dateText) {
			title.createSpan({
				cls: "persian-calendar-timeline__note-date",
				text: dateText,
			});
		}
		const service = this.noteService.current;
		title.addEventListener("click", () => {
			if (
				!service.isKindEnabled(info.type) ||
				(service.profile &&
					(this.noteService.current !== service ||
						service.getPeriodicNoteFile(periodicNoteTarget(info)) !== file))
			)
				return;
			void this.app.workspace.getLeaf("tab").openFile(file, { active: true });
		});
		const previewId = `persian-calendar-timeline-preview-${++this.previewIdCounter}`;
		const previewWrap = entry.createDiv({
			cls: "persian-calendar-timeline__preview-wrap",
			attr: { id: previewId },
		});
		const body = previewWrap.createDiv({
			cls: ["markdown-rendered", "persian-calendar-timeline__preview"],
			attr: { dir: "auto" },
		});
		const toggle = entry.createEl("button", {
			cls: "persian-calendar-timeline__preview-toggle",
			type: "button",
			attr: { "aria-controls": previewId, "aria-expanded": "false" },
		});
		toggle.hidden = true;
		const toggleLabel = toggle.createSpan({
			cls: "persian-calendar-timeline__preview-toggle-label",
		});
		const toggleIcon = toggle.createSpan({
			cls: "persian-calendar-timeline__preview-toggle-icon",
			attr: { "aria-hidden": "true" },
		});

		try {
			if (this.results?.component !== component) return false;

			await MarkdownRenderer.render(this.app, markdown, body, file.path, component);
			if (this.results?.component !== component) return false;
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
			const item: PreviewEntry = {
				path: file.path,
				component,
				entry,
				wrap: previewWrap,
				body,
				toggle,
				toggleLabel,
				toggleIcon,
				overflowing: false,
			};
			toggle.addEventListener("click", () => this.toggleNotePreview(item));
			this.results.previews.push(item);
			this.observedPreviews.set(body, item);
			this.resizeObserver?.observe(body);
			this.updatePreviewOverflow(item, false);
			return true;
		} catch {
			if (this.results?.component === component) body.setText(t("timeline.readError"));
			return false;
		}
	}

	private configuredPreviewMaxHeight(): number | undefined {
		const value = this.options?.previewMaxHeight;
		return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
	}

	private resolvePreviewMaxHeight(wrap: HTMLElement, item?: PreviewEntry): number {
		const configured = this.configuredPreviewMaxHeight();
		if (configured !== undefined) return configured;
		if (typeof getComputedStyle === "function") {
			if (!item?.animation) {
				const maxBlock = getComputedStyle(wrap).maxBlockSize;
				if (maxBlock.endsWith("px")) {
					const parsed = Number.parseFloat(maxBlock);
					if (Number.isFinite(parsed) && parsed > 0) {
						this.measuredPreviewMaxHeight = parsed;
						return parsed;
					}
				}
			}
			const custom = getComputedStyle(this.contentEl)
				.getPropertyValue("--persian-calendar-timeline-preview-max-height")
				.trim();
			if (custom.endsWith("px")) {
				const parsed = Number.parseFloat(custom);
				if (Number.isFinite(parsed) && parsed > 0) {
					this.measuredPreviewMaxHeight = parsed;
					return parsed;
				}
			}
			if (custom.endsWith("rem")) {
				const rootSize = Number.parseFloat(
					getComputedStyle(this.contentEl.ownerDocument.documentElement).fontSize || "16",
				);
				const parsed = Number.parseFloat(custom) * (Number.isFinite(rootSize) ? rootSize : 16);
				if (Number.isFinite(parsed) && parsed > 0) {
					this.measuredPreviewMaxHeight = parsed;
					return parsed;
				}
			}
		}
		return this.measuredPreviewMaxHeight ?? DEFAULT_PREVIEW_MAX_HEIGHT;
	}

	private measurePreviewContentHeight(item: PreviewEntry): number {
		const bodyRectHeight =
			typeof item.body.getBoundingClientRect === "function"
				? item.body.getBoundingClientRect().height
				: 0;
		return Math.max(bodyRectHeight, item.body.scrollHeight || 0);
	}

	private isOverflowing(item: PreviewEntry, expanded: boolean): boolean {
		const { wrap } = item;
		if (typeof wrap.getClientRects === "function" && wrap.getClientRects().length === 0) {
			return item.overflowing;
		}
		if (!expanded && !item.animation && wrap.clientHeight > 0) {
			const overflowing = wrap.scrollHeight - wrap.clientHeight > OVERFLOW_TOLERANCE_PX;
			if (overflowing) {
				const rectHeight =
					typeof wrap.getBoundingClientRect === "function"
						? wrap.getBoundingClientRect().height
						: 0;
				this.measuredPreviewMaxHeight = rectHeight > 0 ? rectHeight : wrap.clientHeight;
			}
			return overflowing;
		}
		const maxHeight = this.resolvePreviewMaxHeight(wrap, item);
		const contentHeight = Math.max(
			this.measurePreviewContentHeight(item),
			!item.animation ? wrap.scrollHeight || 0 : 0,
		);
		return contentHeight > maxHeight + OVERFLOW_TOLERANCE_PX;
	}

	private applyExpansionState(item: PreviewEntry, expanded: boolean) {
		item.entry.toggleClass("persian-calendar-timeline__note--expanded", expanded);
		item.toggle.setAttribute("aria-expanded", String(expanded));
		item.toggleLabel.setText(t(expanded ? "timeline.showLess" : "timeline.showMore"));
		setIcon(item.toggleIcon, expanded ? "chevron-up" : "chevron-down");
	}

	private applyOverflowState(item: PreviewEntry, overflowing: boolean) {
		item.overflowing = overflowing;
		item.entry.toggleClass("persian-calendar-timeline__note--truncated", overflowing);
		item.toggle.hidden = !overflowing;
		if (overflowing) {
			this.applyExpansionState(item, this.expandedPaths.has(item.path));
		} else {
			this.cancelPreviewAnimation(item);
			item.entry.removeClass("persian-calendar-timeline__note--expanded");
			item.toggle.setAttribute("aria-expanded", "false");
		}
	}

	private updatePreviewOverflow(
		item: PreviewEntry,
		measureAsExpanded = this.expandedPaths.has(item.path),
	) {
		this.applyOverflowState(item, this.isOverflowing(item, measureAsExpanded));
	}

	private hostWindow(): Window | undefined {
		return (
			this.contentEl.ownerDocument?.defaultView ??
			(typeof window !== "undefined" ? window : undefined)
		);
	}

	private prefersReducedMotion(): boolean {
		return Boolean(this.hostWindow()?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
	}

	private canAnimatePreview(item: PreviewEntry): boolean {
		if (this.prefersReducedMotion()) return false;
		if (typeof getComputedStyle !== "function") return false;
		if (typeof item.wrap.getBoundingClientRect !== "function") return false;
		if (typeof item.wrap.setCssProps !== "function") return false;
		if (typeof item.wrap.getClientRects === "function" && item.wrap.getClientRects().length === 0) {
			return false;
		}
		return true;
	}

	private toggleNotePreview(item: PreviewEntry) {
		const nextExpanded = !this.expandedPaths.has(item.path);
		const anchor = this.captureScrollAnchor(item, nextExpanded);
		if (!this.canAnimatePreview(item)) {
			this.cancelPreviewAnimation(item);
			if (nextExpanded) this.expandedPaths.add(item.path);
			else this.expandedPaths.delete(item.path);
			this.applyExpansionState(item, nextExpanded);
			this.updatePreviewOverflow(item);
			this.restoreScrollAnchor(anchor);
			return;
		}
		this.animatePreviewToggle(item, nextExpanded, anchor);
	}

	private animatePreviewToggle(
		item: PreviewEntry,
		nextExpanded: boolean,
		anchor: ScrollAnchor | null,
	) {
		const startHeight = item.wrap.getBoundingClientRect().height;
		this.clearPreviewAnimationTimers(item);
		const endHeight = nextExpanded
			? this.measurePreviewContentHeight(item) || item.wrap.scrollHeight || 0
			: this.resolvePreviewMaxHeight(item.wrap, item);

		if (nextExpanded) this.expandedPaths.add(item.path);
		else this.expandedPaths.delete(item.path);

		if (Math.abs(endHeight - startHeight) <= 0.5) {
			this.resetPreviewAnimation(item);
			this.applyExpansionState(item, nextExpanded);
			this.updatePreviewOverflow(item);
			this.restoreScrollAnchor(anchor);
			return;
		}

		// Commit the current height and mask opacity before switching target classes so
		// height and bottom-fade transitions start from their exact in-flight values.
		item.wrap.setCssProps?.({
			"--persian-calendar-timeline-preview-animate-height": `${startHeight}px`,
		});
		item.entry.addClass("persian-calendar-timeline__note--animating");
		void item.wrap.getBoundingClientRect();
		void getComputedStyle(item.wrap).maxBlockSize;

		this.applyExpansionState(item, nextExpanded);
		item.wrap.setCssProps?.({
			"--persian-calendar-timeline-preview-animate-height": `${endHeight}px`,
		});

		const token = ++this.animationTokenCounter;
		const finish = () => {
			if (item.animation?.token !== token) return;
			this.resetPreviewAnimation(item);
			this.updatePreviewOverflow(item);
			this.finishScrollAnchor(token);
		};
		const onTransitionEnd = (event: TransitionEvent) => {
			if (
				event.target !== item.wrap ||
				(event.propertyName !== "max-block-size" && event.propertyName !== "max-height")
			) {
				return;
			}
			finish();
		};
		const win = this.hostWindow();
		const timerId = win?.setTimeout?.(
			finish,
			PREVIEW_TRANSITION_DURATION_MS + PREVIEW_TRANSITION_CLEANUP_BUFFER_MS,
		);
		item.wrap.addEventListener("transitionend", onTransitionEnd as EventListener);
		item.wrap.addEventListener("transitioncancel", onTransitionEnd as EventListener);
		item.animation = {
			token,
			expanding: nextExpanded,
			timerId,
			onTransitionEnd,
		};
		this.startScrollAnchor(token, anchor);
	}

	private clearPreviewAnimationTimers(item: PreviewEntry) {
		const animation = item.animation;
		if (!animation) return;
		if (animation.timerId !== undefined) {
			this.hostWindow()?.clearTimeout?.(animation.timerId);
		}
		item.wrap.removeEventListener?.("transitionend", animation.onTransitionEnd as EventListener);
		item.wrap.removeEventListener?.("transitioncancel", animation.onTransitionEnd as EventListener);
	}

	private resetPreviewAnimation(item: PreviewEntry) {
		this.clearPreviewAnimationTimers(item);
		item.animation = undefined;
		item.entry.removeClass("persian-calendar-timeline__note--animating");
		item.wrap.setCssProps?.({ "--persian-calendar-timeline-preview-animate-height": "" });
	}

	private cancelPreviewAnimation(item: PreviewEntry) {
		const token = item.animation?.token;
		if (token === undefined) return;
		this.resetPreviewAnimation(item);
		if (this.activeScrollAnchor?.token === token) {
			this.stopScrollAnchor();
		}
	}

	private cancelAllPreviewAnimations() {
		this.stopScrollAnchor();
		for (const item of this.results?.previews ?? []) {
			this.cancelPreviewAnimation(item);
		}
	}

	private startScrollAnchor(token: number, anchor: ScrollAnchor | null) {
		this.stopScrollAnchor();
		if (!anchor) return;
		const win = this.hostWindow();
		if (typeof win?.requestAnimationFrame !== "function") return;
		const state: ActiveScrollAnchor = {
			token,
			anchor,
			expectedScrollTop: this.contentEl.scrollTop,
		};
		this.activeScrollAnchor = state;
		const tick = () => {
			if (this.activeScrollAnchor !== state || !this.opened) {
				this.stopScrollAnchor();
				return;
			}
			if (!this.isScrollAnchorAligned(state)) {
				this.stopScrollAnchor();
				return;
			}
			this.restoreScrollAnchor(state.anchor);
			state.expectedScrollTop = this.contentEl.scrollTop;
			if (this.activeScrollAnchor === state) {
				state.rafId = win.requestAnimationFrame(tick);
			}
		};
		state.rafId = win.requestAnimationFrame(tick);
	}

	private isScrollAnchorAligned(state: ActiveScrollAnchor): boolean {
		const currentScrollTop = this.contentEl.scrollTop;
		const bottomClamped =
			this.contentEl.scrollHeight > 0 &&
			currentScrollTop < state.expectedScrollTop &&
			currentScrollTop + this.contentEl.clientHeight >= this.contentEl.scrollHeight - 1;
		return bottomClamped || Math.abs(currentScrollTop - state.expectedScrollTop) <= 1;
	}

	private finishScrollAnchor(token: number) {
		const state = this.activeScrollAnchor;
		if (!state || state.token !== token) return;
		if (this.isScrollAnchorAligned(state)) {
			this.restoreScrollAnchor(state.anchor);
		}
		this.stopScrollAnchor();
	}

	private stopScrollAnchor() {
		const state = this.activeScrollAnchor;
		if (!state) return;
		if (state.rafId !== undefined) {
			this.hostWindow()?.cancelAnimationFrame?.(state.rafId);
		}
		this.activeScrollAnchor = undefined;
	}

	private captureScrollAnchor(item: PreviewEntry, expanding: boolean): ScrollAnchor | null {
		if (
			typeof this.contentEl.getBoundingClientRect !== "function" ||
			typeof item.entry.getBoundingClientRect !== "function" ||
			typeof item.toggle.getBoundingClientRect !== "function"
		) {
			return null;
		}
		const containerRect = this.contentEl.getBoundingClientRect();
		const entryRect = item.entry.getBoundingClientRect();
		const toggleRect = item.toggle.getBoundingClientRect();
		if (containerRect.height === 0 && entryRect.height === 0 && toggleRect.height === 0) {
			return null;
		}
		if (expanding || entryRect.top >= containerRect.top) {
			return { target: item.entry, offsetBefore: entryRect.top - containerRect.top };
		}
		return { target: item.toggle, offsetBefore: toggleRect.top - containerRect.top };
	}

	private restoreScrollAnchor(anchor: ScrollAnchor | null) {
		if (!anchor) return;
		const containerRect = this.contentEl.getBoundingClientRect();
		const targetRect = anchor.target.getBoundingClientRect();
		const delta = targetRect.top - containerRect.top - anchor.offsetBefore;
		if (Math.abs(delta) > 0.5) {
			this.contentEl.scrollTop = Math.max(0, this.contentEl.scrollTop + delta);
		}
	}
}
