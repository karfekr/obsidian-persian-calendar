import type { NoteKind } from "src/types";
import { kinds } from "src/services/profiles";
import type { TimelineFilter } from "./model";
import { TIMELINE_FILTERS } from "./model";

export type TimelineState = {
	category: TimelineFilter;
	noteKinds: NoteKind[];
};

export type TimelinePreferences = {
	visibleCategories: TimelineFilter[];
	categoryOrder: TimelineFilter[];
	oldestFirst: boolean;
};

function record(value: unknown): Record<string, unknown> {
	return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function choices<T extends string>(value: unknown, allowed: readonly T[]): T[] {
	return Array.isArray(value)
		? Array.from(
				new Set(
					value.filter(
						(item): item is T =>
							typeof item === "string" && allowed.some((choice) => choice === item),
					),
				),
			)
		: [];
}

export function normalizeTimelineState(
	value: unknown,
	visible: readonly TimelineFilter[] = TIMELINE_FILTERS,
): TimelineState {
	const state = record(value);
	const categories = choices([state.category], visible);
	const noteKinds = choices(state.noteKinds, kinds);
	return {
		category: categories[0] ?? (visible.includes("all") ? "all" : (visible[0] ?? "all")),
		noteKinds: noteKinds.length ? noteKinds : [...kinds],
	};
}

export function normalizeTimelinePreferences(value: unknown): TimelinePreferences {
	const prefs = record(value);
	const selected = choices(prefs.visibleCategories, TIMELINE_FILTERS);
	const order = choices(prefs.categoryOrder, TIMELINE_FILTERS);
	return {
		visibleCategories: selected.length ? selected : [...TIMELINE_FILTERS],
		categoryOrder: [...order, ...TIMELINE_FILTERS.filter((category) => !order.includes(category))],
		oldestFirst: prefs.oldestFirst === true,
	};
}

export function visibleCategories(prefs: TimelinePreferences): TimelineFilter[] {
	return prefs.categoryOrder.filter((category) => prefs.visibleCategories.includes(category));
}
