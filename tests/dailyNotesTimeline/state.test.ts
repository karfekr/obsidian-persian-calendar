import type { CachedMetadata, ListItemCache, Pos } from "obsidian";
import { describe, expect, it, vi } from "vitest";
import PersianCalendarPlugin from "src/main";
import { applySettingsMigrations } from "src/services/SettingsMigration";
import { projectMarkdown, matchesMetadata } from "src/templates/DailyNotesTimeline/filtering";
import { TIMELINE_FILTERS } from "src/templates/DailyNotesTimeline/model";
import {
	normalizeTimelinePreferences,
	normalizeTimelineState,
	visibleCategories,
} from "src/templates/DailyNotesTimeline/state";

describe("Timeline preferences and state", () => {
	it("normalizes every nonempty visibility subset and selects All or the first visible category", () => {
		for (let mask = 1; mask < 1 << TIMELINE_FILTERS.length; mask++) {
			const categories = TIMELINE_FILTERS.filter((_, index) => mask & (1 << index));
			const preferences = normalizeTimelinePreferences({ visibleCategories: categories });
			const visible = visibleCategories(preferences);
			expect(visible).toEqual(categories);
			expect(normalizeTimelineState(null, visible).category).toBe(categories[0]);
			for (const category of TIMELINE_FILTERS) {
				expect(normalizeTimelineState({ category }, visible).category).toBe(
					visible.includes(category) ? category : categories[0],
				);
			}
		}
	});

	it("drops obsolete presets while retaining valid visibility and ordering across migration", () => {
		expect(applySettingsMigrations(null).timeline.visibleCategories).toEqual(TIMELINE_FILTERS);
		const legacy = {
			visibleCategories: ["tasks", "tasks", "invalid"],
			categoryOrder: ["tasks", "tasks", "callouts", "invalid"],
			presets: [{ name: "Review", state: { date: { kind: "preset", value: "last7" } } }],
		};
		const preferences = normalizeTimelinePreferences(legacy);
		expect(preferences).toEqual({
			visibleCategories: ["tasks"],
			categoryOrder: ["tasks", "callouts", "all", "lists", "media"],
			oldestFirst: false,
		});
		expect(normalizeTimelinePreferences({ oldestFirst: true }).oldestFirst).toBe(true);
		expect(normalizeTimelinePreferences({ oldestFirst: "yes" }).oldestFirst).toBe(false);
		expect(normalizeTimelinePreferences({ visibleCategories: [] }).visibleCategories).toEqual(
			TIMELINE_FILTERS,
		);
	});

	it("ignores removed view-state fields and preserves only category and valid note types", () => {
		const state = normalizeTimelineState({
			category: "tasks",
			oldestFirst: true,
			noteKinds: ["daily", "weekly", "daily", "unknown"],
			date: { kind: "preset", value: "week" },
			taskStatus: "checked",
			tags: ["#work"],
			folder: "Missing",
			heading: "Journal",
			link: "Somewhere",
			property: "Project",
			groupByDate: true,
			query: "old query",
			profile: "old profile",
		});
		expect(state).toEqual({ category: "tasks", noteKinds: ["daily", "weekly"] });
		expect(normalizeTimelineState({ noteKinds: [] }).noteKinds).toEqual([
			"daily",
			"weekly",
			"monthly",
			"seasonal",
			"yearly",
		]);
	});

	it("persists reordered visible categories, sort order, and removes obsolete presets from stored settings on load", async () => {
		const initial = applySettingsMigrations(null);
		const legacy = {
			...initial,
			timeline: {
				visibleCategories: initial.timeline.visibleCategories,
				categoryOrder: initial.timeline.categoryOrder,
				presets: [{ name: "Old" }],
			},
		};
		let stored = legacy as unknown as typeof initial;
		const saveData = vi.fn(async (data: typeof initial) => {
			stored = structuredClone(data);
		});
		const plugin = Object.assign(
			Object.create(PersianCalendarPlugin.prototype) as PersianCalendarPlugin,
			{
				app: { loadLocalStorage: () => undefined, workspace: { getLeavesOfType: () => [] } },
				loadData: async () => structuredClone(stored),
				saveData,
			},
		);
		await plugin.loadSetting();
		expect(stored.timeline).not.toHaveProperty("presets");
		expect(stored.timeline.oldestFirst).toBe(false);
		await plugin.toggleTimelineSortOrder();
		expect(saveData).toHaveBeenCalledTimes(2);
		expect(stored.timeline.oldestFirst).toBe(true);
		expect(plugin.setting.timeline.oldestFirst).toBe(true);
		await plugin.loadSetting();
		expect(plugin.setting.timeline.oldestFirst).toBe(true);
		const next = normalizeTimelinePreferences({
			visibleCategories: ["all", "callouts"],
			categoryOrder: ["callouts", "all", "tasks", "lists", "media"],
			oldestFirst: plugin.setting.timeline.oldestFirst,
		});
		await plugin.saveTimelinePreferences(next, plugin.setting.timeline);
		await plugin.loadSetting();
		expect(visibleCategories(plugin.setting.timeline)).toEqual(["callouts", "all"]);
		expect(plugin.setting.timeline.oldestFirst).toBe(true);
		expect(stored.timeline).toEqual(next);
	});
});

function pos(source: string, line: number): Pos {
	const lines = source.split("\n");
	const offset = lines.slice(0, line).reduce((total, text) => total + text.length + 1, 0);
	return {
		start: { line, col: 0, offset },
		end: { line, col: lines[line].length, offset: offset + lines[line].length },
	};
}

function item(source: string, line: number, task?: string): ListItemCache {
	return { position: pos(source, line), task, parent: -line };
}

describe("Timeline category content", () => {
	const source =
		"---\ntags: [work]\n---\n# Review\n- [ ] Plan\n- [x] Done\n- [/] Custom\n- Plain\n> [!note] Highlight\n";
	const cache: CachedMetadata = {
		listItems: [item(source, 4, " "), item(source, 5, "x"), item(source, 6, "/"), item(source, 7)],
	};

	it("includes both checked and unchecked tasks and preserves Lists separately", () => {
		expect(matchesMetadata(cache, "tasks")).toBe(true);
		expect(matchesMetadata(cache, "lists")).toBe(true);
		expect(projectMarkdown(source, cache, "tasks")).toEqual({
			kind: "match",
			markdown: "- [ ] Plan\n- [x] Done\n- [/] Custom",
		});
		expect(projectMarkdown(source, cache, "lists")).toEqual({ kind: "match", markdown: "- Plain" });
		expect(projectMarkdown(source, {}, "tasks")).toEqual({ kind: "no-match" });
		expect(projectMarkdown(source, null, "tasks")).toEqual({ kind: "pending" });
	});

	it("renders All, Callouts, and Media directly from Markdown before metadata indexing completes", () => {
		expect(projectMarkdown(source, null, "all")).toEqual({
			kind: "match",
			markdown: "# Review\n- [ ] Plan\n- [x] Done\n- [/] Custom\n- Plain\n> [!note] Highlight\n",
		});
		expect(projectMarkdown(source, null, "callouts")).toEqual({
			kind: "match",
			markdown: "> [!note] Highlight",
		});
		expect(projectMarkdown("Ordinary text", null, "callouts")).toEqual({ kind: "no-match" });
		expect(
			projectMarkdown(
				"---\ncover: ![[ignored.png]]\n---\nText ![[photo.png]] ![clip](a.mp4)",
				null,
				"media",
			),
		).toEqual({
			kind: "match",
			markdown: "![[photo.png]]\n\n![clip](a.mp4)",
		});
		expect(projectMarkdown("Ordinary text ![[Other Note]]", null, "media")).toEqual({
			kind: "no-match",
		});
	});
});
