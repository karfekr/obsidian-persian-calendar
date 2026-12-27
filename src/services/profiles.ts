import { normalizePath } from "obsidian";
import { t } from "src/languages";
import type {
	NoteEnablement,
	NoteEnablementKey,
	NoteKind,
	NoteNaming,
	NoteStorage,
	OptionalNoteKind,
	Profile,
	ProfileData,
	TLocale,
	TSetting,
} from "src/types";
import { compile, validate } from "persian-date-engine";
import { matches } from "./NoteService/periodicDetection";
import NotePathBuilder from "./NotePathBuilder";

export const kinds: NoteKind[] = ["daily", "weekly", "monthly", "seasonal", "yearly"];
export const optionalKinds: OptionalNoteKind[] = ["weekly", "monthly", "seasonal", "yearly"];
export const enablementKeys = [
	"weeklyNotesEnabled",
	"monthlyNotesEnabled",
	"seasonalNotesEnabled",
	"yearlyNotesEnabled",
] as const satisfies readonly NoteEnablementKey[];

export function isNoteKindEnabled(
	source: Partial<NoteEnablement> | undefined,
	kind: NoteKind,
): boolean {
	if (kind === "daily") return true;
	return source?.[`${kind}NotesEnabled`] !== false;
}

export function enabledKinds(source: Partial<NoteEnablement> | undefined): NoteKind[] {
	return kinds.filter((kind) => isNoteKindEnabled(source, kind));
}

export function noteEnablement(source?: Partial<NoteEnablement>): NoteEnablement {
	return {
		weeklyNotesEnabled: source?.weeklyNotesEnabled !== false,
		monthlyNotesEnabled: source?.monthlyNotesEnabled !== false,
		seasonalNotesEnabled: source?.seasonalNotesEnabled !== false,
		yearlyNotesEnabled: source?.yearlyNotesEnabled !== false,
	};
}
export const namingKeys = [
	"dailyNoteFormat",
	"weekCalculation",
	"monthlyNoteNaming",
	"yearlyNoteNaming",
] as const satisfies readonly (keyof NoteNaming)[];
export const selectionKey = "persian-calendar:profile";
export function noteStorage(s: NoteStorage): NoteStorage {
	const {
		dailyNotesPath,
		weeklyNotesPath,
		monthlyNotesPath,
		seasonalNotesPath,
		yearlyNotesPath,
		dailyTemplatePath,
		weeklyTemplatePath,
		monthlyTemplatePath,
		seasonalTemplatePath,
		yearlyTemplatePath,
	} = s;
	return {
		dailyNotesPath,
		weeklyNotesPath,
		monthlyNotesPath,
		seasonalNotesPath,
		yearlyNotesPath,
		dailyTemplatePath,
		weeklyTemplatePath,
		monthlyTemplatePath,
		seasonalTemplatePath,
		yearlyTemplatePath,
	};
}
export function profiles(s: TSetting): Profile[] {
	return [
		{
			...(s.profiles?.defaultProfile ?? { id: "default", name: t("profiles.default") }),
			notes: noteStorage(s),
			...noteEnablement(s),
		},
		...(s.profiles?.additional ?? []),
	];
}
export function profilePatch([first, ...additional]: Profile[]): NoteStorage &
	NoteEnablement & {
		profiles: ProfileData;
	} {
	const { id, name, notes } = first;
	return {
		...noteStorage(notes),
		...noteEnablement(first),
		profiles: {
			version: 1,
			defaultProfile: { id, name },
			additional: additional.map((p) => {
				const enabled: Partial<NoteEnablement> = {};
				for (const key of enablementKeys) {
					if (p[key] !== undefined) enabled[key] = p[key];
				}
				return {
					id: p.id,
					name: p.name,
					notes: noteStorage(p.notes),
					...enabled,
				};
			}),
		},
	};
}
function samplePaths(
	b: NotePathBuilder,
	weekCalculation: TSetting["weekCalculation"],
	activeKinds: readonly NoteKind[] = kinds,
): { kind: NoteKind; path: string }[] {
	const samples: { kind: NoteKind; path: string }[] = [];
	if (activeKinds.includes("daily")) {
		samples.push({ kind: "daily", path: b.buildDailyNotePath(1405, 1, 1).filePath });
	}
	if (activeKinds.includes("weekly")) {
		const year = weekCalculation.startsWith("jalali") ? 1405 : 2026;
		const week = b.buildWeeklyNotePath(year, 1);
		samples.push(
			{ kind: "weekly", path: week.filePath },
			{
				kind: "weekly",
				path: week.filePath.slice(0, -week.fileName.length) + year + "-W1.md",
			},
		);
	}
	if (activeKinds.includes("monthly")) {
		samples.push({ kind: "monthly", path: b.buildMonthlyNotePath(1405, 12).filePath });
	}
	if (activeKinds.includes("seasonal")) {
		samples.push({ kind: "seasonal", path: b.buildSeasonalNotePath(1405, 4).filePath });
	}
	if (activeKinds.includes("yearly")) {
		samples.push({ kind: "yearly", path: b.buildYearlyNotePath(1405).filePath });
	}
	return samples;
}
export function folded(path: string) {
	return normalizePath(path).normalize("NFC").toLowerCase();
}
export function unsafe(path: string) {
	return (
		/[\\:*?"<>|#^\p{Cc}]/u.test(path) ||
		path.split("/").some((s) => !s || s !== s.trim() || s.endsWith("."))
	);
}
function directory(path: string) {
	const trimmed = path.trim().replace(/^\/+|\/+$/g, "");
	if (!trimmed) return [];
	if (
		unsafe(trimmed) ||
		path.trim().startsWith("/") ||
		/[[\]]/.test(trimmed.replace(/\[[^[\]/]+\]/g, ""))
	)
		throw Error();
	return trimmed.split("/").map((segment) => (segment.includes("[") ? null : folded(segment)));
}
function checkDaily(b: NotePathBuilder, format: string) {
	if (!validate(format).valid || format.includes("/")) return false;
	const { segments } = compile(b.buildDetectionPattern() ?? "");
	const safe = new Set<string>();
	for (const [i, part] of segments.entries()) {
		if (part.type !== "token") continue;
		const key = part.token.token;
		if (["jYY", "YY"].includes(key)) return false;
		if (
			["jM", "jD", "M", "D"].includes(key) &&
			[segments[i - 1], segments[i + 1]].some((x) => x?.type === "token")
		)
			return false;
		safe.add(key);
	}
	return ["", "j"].some(
		(p) =>
			safe.has(p + "YYYY") &&
			(safe.has(p + "MM") || safe.has(p + "M")) &&
			(safe.has(p + "DD") || safe.has(p + "D")),
	);
}
export function normalizeProfileName(name: string): string {
	return name.trim().normalize("NFC").toLowerCase();
}

const profileCollators = new Map<TLocale, Intl.Collator>();

function getProfileCollator(locale: TLocale): Intl.Collator {
	let collator = profileCollators.get(locale);
	if (!collator) {
		collator = new Intl.Collator(locale, { sensitivity: "base", numeric: true });
		profileCollators.set(locale, collator);
	}
	return collator;
}

export function getDefaultProfileId(s: TSetting): string {
	return s.profiles?.defaultProfile?.id ?? "default";
}

export function sortProfilesByName<T>(
	items: readonly T[],
	getName: (item: T) => string,
	locale: TLocale = "en",
	options?: { getId?: (item: T) => string; defaultId?: string },
): T[] {
	const collator = getProfileCollator(locale);
	const defaultId = options?.defaultId;
	const getId = options?.getId;
	return [...items].sort((a, b) => {
		if (defaultId !== undefined && getId) {
			const aIsDefault = getId(a) === defaultId;
			const bIsDefault = getId(b) === defaultId;
			if (aIsDefault !== bIsDefault) return aIsDefault ? -1 : 1;
		}
		return collator.compare(getName(a).trim(), getName(b).trim());
	});
}

export type ProfileFieldKey = "profileName" | `${NoteKind}NotesPath` | `${NoteKind}TemplatePath`;

export type ProfileValidationCode =
	| "nameRequired"
	| "nameDuplicate"
	| "pathRequired"
	| "pathInvalid"
	| "pathOverlap"
	| "pathConflict"
	| "templateInvalid"
	| "templateConflict"
	| "dailyFormatInvalid"
	| "invalid";

export type ProfileValidationIssue = {
	field?: ProfileFieldKey;
	code: ProfileValidationCode;
	message: string;
	otherName?: string;
	otherPath?: string;
	path?: string;
};

function formatOverlapMessage(otherName: string, otherPath: string): string {
	// Isolate dynamic profile name (first-strong) and folder path (LTR) for plain-text error surfaces.
	const isolatedName = `\u2068${otherName}\u2069`;
	const isolatedPath = `\u2066${otherPath}\u2069`;
	return t("profiles.pathOverlap")
		.replace("{profile}", () => isolatedName)
		.replace("{path}", () => isolatedPath);
}

function collectProfileIssues(
	s: TSetting,
	list: Profile[],
	options: { targetId?: string; requirePaths?: boolean } = {},
): ProfileValidationIssue[] {
	const { targetId, requirePaths = false } = options;
	const issues: ProfileValidationIssue[] = [];
	const push = (issue: ProfileValidationIssue, ownerId?: string) => {
		if (targetId === undefined || ownerId === undefined || ownerId === targetId) {
			issues.push(issue);
		}
	};

	const ids = new Set<string>();
	const names = new Set<string>();
	const reserved = new Map<string, { path: string; ownerId: string; field: ProfileFieldKey }[]>();
	for (const profile of list) {
		for (const k of enabledKinds(profile)) {
			const template = profile.notes?.[`${k}TemplatePath`];
			if (typeof template === "string" && template) {
				const key = folded(template);
				const entries = reserved.get(key) ?? [];
				entries.push({ path: template, ownerId: profile.id, field: `${k}TemplatePath` });
				reserved.set(key, entries);
			}
		}
	}

	const dailyValid =
		typeof s.dailyNoteFormat === "string" &&
		[s.monthlyNoteNaming, s.yearlyNoteNaming].every((x) => x === "jalali" || x === "gregorian");
	const folders: { id: string; name: string; parts: (string | null)[]; path: string }[] = [];

	// When validating a specific draft, check existing profiles first so duplicate/overlap
	// issues are attributed to the edited draft rather than an unrelated saved profile.
	const ordered =
		targetId !== undefined
			? [...list.filter((p) => p.id !== targetId), ...list.filter((p) => p.id === targetId)]
			: list;

	let reportedDailyFormat = false;
	for (const profile of ordered) {
		const { id, name, notes } = profile;
		const idInvalid = typeof id !== "string" || !id.trim() || ids.has(id);
		const enablementInvalid = enablementKeys.some(
			(key) => profile[key] !== undefined && typeof profile[key] !== "boolean",
		);
		if (idInvalid || !notes || typeof notes !== "object" || enablementInvalid) {
			push({ code: "invalid", message: t("profiles.invalid") }, id);
			continue;
		}
		ids.add(id);

		const nameValidType = typeof name === "string";
		const trimmedName = nameValidType ? name.trim() : "";
		if (!trimmedName) {
			push({ field: "profileName", code: "nameRequired", message: t("profiles.nameRequired") }, id);
		} else {
			const normalized = normalizeProfileName(trimmedName);
			if (names.has(normalized)) {
				push(
					{ field: "profileName", code: "nameDuplicate", message: t("profiles.nameDuplicate") },
					id,
				);
			} else {
				names.add(normalized);
			}
		}

		if (
			Object.values(noteStorage(notes)).some((v) => typeof v !== "string") ||
			![s.monthlyNoteNaming, s.yearlyNoteNaming].every((x) => x === "jalali" || x === "gregorian")
		) {
			push({ code: "invalid", message: t("profiles.invalid") }, id);
			continue;
		}

		const activeKinds = enabledKinds(profile);
		const validFolderKinds = new Set<NoteKind>();
		for (const kind of activeKinds) {
			const template = notes[`${kind}TemplatePath`];
			if (template && (unsafe(template) || !template.endsWith(".md"))) {
				push(
					{
						field: `${kind}TemplatePath`,
						code: "templateInvalid",
						message: t("profiles.templateInvalid"),
						path: template,
					},
					id,
				);
			}

			const path = notes[`${kind}NotesPath`];
			const field: ProfileFieldKey = `${kind}NotesPath`;
			const trimmedPath = path.trim();
			if (requirePaths && !trimmedPath) {
				push({ field, code: "pathRequired", message: t("profiles.pathRequired") }, id);
				continue;
			}
			let parts: (string | null)[];
			try {
				parts = directory(path);
			} catch {
				push({ field, code: "pathInvalid", message: t("profiles.pathInvalid"), path }, id);
				continue;
			}
			validFolderKinds.add(kind);
			const other = folders.find(
				(f) =>
					f.id !== id &&
					parts.length === f.parts.length &&
					!parts.some((part, i) => part !== null && f.parts[i] !== null && part !== f.parts[i]),
			);
			if (other) {
				push(
					{
						field,
						code: "pathOverlap",
						message: formatOverlapMessage(other.name, other.path),
						otherName: other.name,
						otherPath: other.path,
						path,
					},
					id,
				);
			}
			folders.push({ id, name: trimmedName, parts, path });
		}

		const setting = { ...s, ...noteStorage(notes), ...noteEnablement(profile) };
		const b = new NotePathBuilder({ setting });
		if (dailyValid && validFolderKinds.has("daily") && !checkDaily(b, s.dailyNoteFormat)) {
			if (!reportedDailyFormat) {
				reportedDailyFormat = true;
				push({ code: "dailyFormatInvalid", message: t("profiles.dailyFormatInvalid") });
			}
			continue;
		}
		if (!dailyValid) {
			if (!reportedDailyFormat) {
				reportedDailyFormat = true;
				push({ code: "dailyFormatInvalid", message: t("profiles.dailyFormatInvalid") });
			}
			continue;
		}

		// Skip path round-trip checks if any enabled folder path has invalid syntax.
		if (validFolderKinds.size !== activeKinds.length) continue;

		let paths: { kind: NoteKind; path: string }[];
		try {
			paths = samplePaths(b, s.weekCalculation, activeKinds);
		} catch {
			push({ code: "invalid", message: t("profiles.invalid") }, id);
			continue;
		}

		for (const entries of reserved.values()) {
			const sample = entries[0];
			const matched = matches(b, setting, sample.path);
			if (matched.length > 0) {
				const ownEntry = entries.find((entry) => entry.ownerId === id);
				if (ownEntry) {
					push(
						{
							field: ownEntry.field,
							code: "templateConflict",
							message: t("profiles.templateConflict"),
							path: ownEntry.path,
						},
						id,
					);
				} else {
					const matchedKind = matched[0]?.type;
					push(
						{
							field: matchedKind ? `${matchedKind}NotesPath` : undefined,
							code: "pathConflict",
							message: t("profiles.pathConflict"),
							path: sample.path,
						},
						id,
					);
				}
			}
		}

		const seenSamplePaths = new Map<string, NoteKind>();
		for (const { kind: expectedKind, path } of paths) {
			const field: ProfileFieldKey = `${expectedKind}NotesPath`;
			const key = folded(path);
			if (unsafe(path)) {
				push({ field, code: "pathInvalid", message: t("profiles.pathInvalid"), path }, id);
				continue;
			}
			if (reserved.has(key)) {
				const entries = reserved.get(key)!;
				const ownEntry = entries.find((entry) => entry.ownerId === id);
				push(
					ownEntry
						? {
								field: ownEntry.field,
								code: "templateConflict",
								message: t("profiles.templateConflict"),
								path: ownEntry.path,
							}
						: {
								field,
								code: "pathConflict",
								message: t("profiles.pathConflict"),
								path,
							},
					id,
				);
				continue;
			}
			const found = matches(b, setting, path);
			if (found.length !== 1 || found[0].type !== expectedKind) {
				push({ field, code: "pathConflict", message: t("profiles.pathConflict"), path }, id);
				continue;
			}
			const prev = seenSamplePaths.get(key);
			if (prev && !(prev === "weekly" && expectedKind === "weekly")) {
				push({ field, code: "pathConflict", message: t("profiles.pathConflict"), path }, id);
			} else {
				seenSamplePaths.set(key, expectedKind);
			}
		}
	}

	return issues;
}

export function validateProfileDraft(
	s: TSetting,
	draft: Profile,
	list: Profile[],
	isExisting: boolean,
): ProfileValidationIssue[] {
	const next = isExisting ? list.map((p) => (p.id === draft.id ? draft : p)) : [...list, draft];
	return collectProfileIssues(s, next, { targetId: draft.id, requirePaths: true });
}

export function validateProfiles(s: TSetting) {
	if (s.profiles === undefined) return;
	const data = s.profiles;
	if (
		!data ||
		data.version !== 1 ||
		!Array.isArray(data.additional) ||
		!data.defaultProfile ||
		data.additional.some((item) => !item || typeof item !== "object")
	)
		throw new Error(t("profiles.invalid"));
	const issues = collectProfileIssues(s, profiles(s), { requirePaths: false });
	if (issues.length > 0) throw new Error(issues[0].message);
}
