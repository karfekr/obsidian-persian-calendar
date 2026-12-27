import { t } from "src/languages";
import type { Profile, TNoteNavTarget, TPeriodicNoteInfo, TSetting } from "src/types";
import { enabledKinds, folded, profiles, unsafe } from "../profiles";
import type NoteService from "./index";
import { matches } from "./periodicDetection";

type ProfileEntry = { service: NoteService; prefixes: string[] };
type NoteMatch = { service: NoteService; info: TPeriodicNoteInfo };

type ProfileCache = {
	data: TSetting["profiles"];
	items: NoteService[];
	roots: Map<string, Set<ProfileEntry>>;
	templates: Set<string>;
};

/**
 * Owns the root service's profile instances and path-ownership index.
 * It classifies paths without opening, creating or deleting vault notes.
 */
export class ProfileNoteIndex {
	private cached?: ProfileCache;

	constructor(
		private readonly root: NoteService,
		private readonly createService: (profile: Profile) => NoteService,
	) {}

	all(): NoteService[] {
		const { profiles: data } = this.root.plugin.setting;
		if (!data) return [this.root];
		if (!this.cached || !this.cached.items[0].valid) {
			const items = profiles(this.root.setting).map(this.createService);
			const roots = new Map<string, Set<ProfileEntry>>();
			const templates = new Set<string>();
			for (const service of items) {
				const activeKinds = enabledKinds(service.setting);
				const prefixes = activeKinds.map(
					(kind) =>
						service.pathBuilder
							.normalizeFolderPath(service.setting[`${kind}NotesPath`])
							.split("[")[0],
				);
				const entry = { service, prefixes };
				for (const prefix of prefixes) {
					const key = prefix.includes("/") ? prefix.split("/")[0] : "";
					if (!roots.has(key)) roots.set(key, new Set());
					roots.get(key)?.add(entry);
				}
				for (const k of activeKinds) {
					const path = service.setting[`${k}TemplatePath`];
					if (path) templates.add(folded(path));
				}
			}
			this.cached = { data, items, roots, templates };
		}
		return this.cached.items;
	}

	isTemplate(path: string) {
		if (!this.root.plugin.setting.profiles) {
			const key = folded(path);
			return enabledKinds(this.root.setting).some((kind) => {
				const template = this.root.setting[`${kind}TemplatePath`];
				return template && folded(template) === key;
			});
		}
		if (this.cached?.data !== this.root.plugin.setting.profiles) void this.all();
		return this.cached?.templates.has(folded(path)) ?? false;
	}

	private reserved(path: string) {
		const key = folded(path);
		return (
			this.isTemplate(path) ||
			this.root.plugin.setting.vaultEventSources.some(
				(s) => folded(s.path.replace(/\.md$/, "") + ".md") === key,
			)
		);
	}

	private classify(service: NoteService, path: string) {
		if (!service.valid || unsafe(path)) return null;
		const found = matches(service.pathBuilder, service.setting, path);
		if (found.length > 1 || (found.length && this.reserved(path)))
			throw Error(t("profiles.conflict"));
		return found[0] ?? null;
	}

	resolvePath(path: string): NoteMatch | null | "conflict" {
		let result: NoteMatch | null = null;
		void this.all();
		const roots = this.cached?.roots;
		const prefix = path.split("/", 1)[0];
		const wildcard = roots?.get("");
		const candidates = roots?.get(prefix);
		if (!wildcard && !candidates) return null;
		for (const { service, prefixes } of new Set([...(candidates ?? []), ...(wildcard ?? [])])) {
			if (!prefixes.some((p) => path.startsWith(p))) continue;
			const info = this.classify(service, path);
			if (!info) continue;
			if (result) return "conflict";
			result = { service, info };
		}
		return result;
	}
}

/** Check that a resolved destination still belongs to the requested periodic note. */
export function isPermittedNoteTarget(service: NoteService, path: string, target: TNoteNavTarget) {
	if (!service.valid || !service.isKindEnabled(target.mode)) return false;
	if (!service.profile) return true;
	try {
		const match = service.resolvePath(path);
		if (!match || match === "conflict" || match.service !== service) return false;
		const info = match.info;
		if (info.type !== target.mode) return false;
		switch (info.type) {
			case "daily":
				return (
					target.mode === "daily" &&
					info.jy === target.jy &&
					info.jm === target.jm &&
					info.jd === target.jd
				);
			case "weekly":
				return (
					target.mode === "weekly" &&
					info.weekYear === target.weekYear &&
					info.weekNumber === target.weekNumber
				);
			case "monthly":
				return target.mode === "monthly" && info.jy === target.jy && info.jm === target.jm;
			case "seasonal":
				return (
					target.mode === "seasonal" &&
					info.jy === target.jy &&
					info.seasonNumber === target.seasonNumber
				);
			case "yearly":
				return target.mode === "yearly" && info.jy === target.jy;
		}
	} catch {
		return false;
	}
}
