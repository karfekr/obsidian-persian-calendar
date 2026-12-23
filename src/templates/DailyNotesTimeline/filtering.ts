import type { CachedMetadata, TFile } from "obsidian";
import { getFrontMatterInfo } from "obsidian";
import type { TJalali, TPeriodicNoteInfo } from "src/types";
import { extractCalloutMarkdown } from "./callouts";
import { extractMediaMarkdown } from "./media";
import { filterListMarkdown, matchesFilter } from "./model";
import type { TimelineFilter } from "./model";

export type TimelineNote = { file: TFile; info: TPeriodicNoteInfo; date: TJalali };
export type PreviewOutcome =
	| { kind: "match"; markdown: string }
	| { kind: "no-match" | "pending" | "error" };

export function matchesMetadata(cache: CachedMetadata, category: TimelineFilter): boolean {
	if (category === "tasks" || category === "lists") {
		return !!cache.listItems?.some((item) => matchesFilter(item, category));
	}
	return true;
}

export function projectMarkdown(
	source: string,
	cache: CachedMetadata | null,
	category: TimelineFilter,
): PreviewOutcome {
	let markdown: string;
	if (category === "tasks" || category === "lists") {
		if (!cache) return { kind: "pending" };
		markdown = filterListMarkdown(source, cache.listItems ?? [], category);
	} else {
		const body = source.slice(getFrontMatterInfo(source).contentStart);
		markdown =
			category === "callouts"
				? extractCalloutMarkdown(body)
				: category === "media"
					? extractMediaMarkdown(body)
					: body;
	}
	if (category !== "all" && !markdown.trim()) return { kind: "no-match" };
	return { kind: "match", markdown };
}
