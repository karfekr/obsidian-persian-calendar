import { normalizePath } from "obsidian";
import { t } from "src/languages";
import type { NoteKind, NoteNaming, NoteStorage, Profile, ProfileData, TSetting } from "src/types";
import { compilePattern, validatePattern } from "src/utils/dateEngine";
import { matches } from "./NoteService/periodicDetection";
import NotePathBuilder from "./NotePathBuilder";

export const kinds: NoteKind[] = ["daily", "weekly", "monthly", "seasonal", "yearly"];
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
		},
		...(s.profiles?.additional ?? []),
	];
}
export function profilePatch([first, ...additional]: Profile[]): NoteStorage & {
	profiles: ProfileData;
} {
	const { id, name, notes } = first;
	return {
		...noteStorage(notes),
		profiles: {
			version: 1,
			defaultProfile: { id, name },
			additional: additional.map((p) => ({ id: p.id, name: p.name, notes: noteStorage(p.notes) })),
		},
	};
}
function samplePaths(b: NotePathBuilder, weekCalculation: TSetting["weekCalculation"]) {
	const year = weekCalculation.startsWith("jalali") ? 1405 : 2026;
	const week = b.buildWeeklyNotePath(year, 1);
	return [
		b.buildDailyNotePath(1405, 1, 1).filePath,
		week.filePath,
		week.filePath.slice(0, -week.fileName.length) + year + "-W1.md",
		b.buildMonthlyNotePath(1405, 12).filePath,
		b.buildSeasonalNotePath(1405, 4).filePath,
		b.buildYearlyNotePath(1405).filePath,
	];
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
	if (!validatePattern(format).valid || format.includes("/")) return false;
	const { segments } = compilePattern(b.buildDetectionPattern() ?? "");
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
export function validateProfiles(s: TSetting) {
	if (s.profiles === undefined) return;
	const invalid = () => {
		throw new Error(t("profiles.invalid"));
	};
	const data = s.profiles;
	if (
		!data ||
		data.version !== 1 ||
		!Array.isArray(data.additional) ||
		!data.defaultProfile ||
		data.additional.some((item) => !item || typeof item !== "object")
	)
		invalid();
	const ids = new Set<string>(),
		names = new Set<string>();
	const reserved = new Map<string, string>();
	for (const { notes } of profiles(s))
		for (const k of kinds) {
			const template = notes?.[`${k}TemplatePath`];
			if (typeof template === "string" && template) reserved.set(folded(template), template);
		}
	const folders: { id: string; name: string; parts: (string | null)[]; path: string }[] = [];
	for (const { id, name, notes } of profiles(s)) {
		if (
			typeof id !== "string" ||
			!id.trim() ||
			ids.has(id) ||
			typeof name !== "string" ||
			!name.trim() ||
			names.has(name.trim().toLowerCase()) ||
			!notes
		)
			invalid();
		ids.add(id);
		names.add(name.trim().toLowerCase());
		try {
			if (
				Object.values(noteStorage(notes)).some((v) => typeof v !== "string") ||
				![s.monthlyNoteNaming, s.yearlyNoteNaming].every((x) => x === "jalali" || x === "gregorian")
			)
				invalid();
			const setting = { ...s, ...noteStorage(notes) };
			const b = new NotePathBuilder({ setting });
			const paths = samplePaths(b, s.weekCalculation);
			if (
				!checkDaily(b, s.dailyNoteFormat) ||
				[...reserved.values()].some((path) => matches(b, setting, path).length > 0) ||
				paths.some((path, i) => {
					const expected = ["daily", "weekly", "weekly", "monthly", "seasonal", "yearly"][i];
					const found = matches(b, setting, path);
					return (
						unsafe(path) ||
						reserved.has(folded(path)) ||
						found.length !== 1 ||
						found[0].type !== expected
					);
				}) ||
				new Set(paths.map(folded)).size !== paths.length
			)
				invalid();
			for (const kind of kinds) {
				const path = notes[`${kind}NotesPath`];
				const parts = directory(path);
				const template = notes[`${kind}TemplatePath`];
				if (template && (unsafe(template) || !template.endsWith(".md"))) invalid();
				const other = folders.find(
					(f) =>
						f.id !== id &&
						parts.length === f.parts.length &&
						!parts.some((part, i) => part !== null && f.parts[i] !== null && part !== f.parts[i]),
				);
				if (other)
					throw new Error(
						t("profiles.overlap") +
							" " +
							other.name +
							" (" +
							other.path +
							") / " +
							name +
							" (" +
							path +
							")",
					);
				folders.push({ id, name, parts, path });
			}
		} catch (e) {
			if (e instanceof Error && e.message.startsWith(t("profiles.overlap"))) throw e;
			throw Error(t("profiles.invalid") + " " + name, { cause: e });
		}
	}
}
