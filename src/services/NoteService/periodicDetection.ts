import type { App } from "obsidian";
import { TFile } from "obsidian";
import { isNoteKindEnabled } from "src/services/profiles";
import type NotePathBuilder from "src/services/NotePathBuilder";
import type { TDateEngineContext, TJalali, TPeriodicNoteInfo, TSetting } from "src/types";
import { parse } from "persian-date-engine";
import {
	checkValidJalali,
	dateToJalali,
	getWeekStartCalculator,
	gregorianToJalali,
	jalaliMonthLength,
	jalaliToGregorian,
	todayTehran,
} from "src/utils/dateUtils";

/**
 * Looks up a vault file at the exact path, returning null for folders or missing entries.
 */
export function getNoteFileAtPath(app: App, filePath: string): TFile | null {
	const file = app.vault.getAbstractFileByPath(filePath);
	return file instanceof TFile ? file : null;
}

/**
 * Resolves the legacy unpadded weekly note path when weekNumber < 10.
 */
export function buildLegacyWeeklyNotePath(
	pathBuilder: NotePathBuilder,
	weekYear: number,
	weekNumber: number,
): string | null {
	const { filePath, fileName } = pathBuilder.buildWeeklyNotePath(weekYear, weekNumber);
	if (weekNumber >= 10) return null;
	return `${filePath.slice(0, -fileName.length)}${weekYear}-W${weekNumber}.md`;
}

/**
 * Finds a weekly note file supporting both padded and legacy unpadded week filenames.
 */
export function findWeeklyNoteFile(
	app: App,
	pathBuilder: NotePathBuilder,
	jy: number,
	weekNumber: number,
): TFile | null {
	const { filePath } = pathBuilder.buildWeeklyNotePath(jy, weekNumber);
	const file = getNoteFileAtPath(app, filePath);
	if (file || weekNumber >= 10) return file;

	// Reuse older unpadded filenames without renaming notes.
	const legacyPath = buildLegacyWeeklyNotePath(pathBuilder, jy, weekNumber);
	return legacyPath ? getNoteFileAtPath(app, legacyPath) : null;
}

/**
 * Searches within +/-2 years around the anchor year to uniquely resolve partial date contexts.
 */
function searchMatchingDate(ctx: TDateEngineContext): TJalali | null {
	const today = dateToJalali(todayTehran());
	const anchorJy = ctx.jy ?? (ctx.gy !== undefined ? ctx.gy - 621 : today.jy);
	const YEAR_RANGE = 2;

	let match: TJalali | null = null;
	let matchCount = 0;

	for (let jy = anchorJy - YEAR_RANGE; jy <= anchorJy + YEAR_RANGE; jy++) {
		for (let jm = 1; jm <= 12; jm++) {
			if (ctx.jm !== undefined && ctx.jm !== jm) continue;

			const daysInMonth = jalaliMonthLength(jy, jm);
			for (let jd = 1; jd <= daysInMonth; jd++) {
				if (ctx.jd !== undefined && ctx.jd !== jd) continue;

				const { gy, gm, gd } = jalaliToGregorian(jy, jm, jd);
				if (ctx.gy !== undefined && ctx.gy !== gy) continue;
				if (ctx.gm !== undefined && ctx.gm !== gm) continue;
				if (ctx.gd !== undefined && ctx.gd !== gd) continue;

				matchCount++;
				if (matchCount > 1) return null;
				match = { jy, jm, jd };
			}
		}
	}

	return matchCount === 1 ? match : null;
}

/**
 * Resolves full Jalali coordinates from parsed Date Engine fields, falling back to unique partial match search.
 */
export function resolveJalaliFromContext(ctx: TDateEngineContext): TJalali | null {
	if (ctx.jy !== undefined && ctx.jm !== undefined && ctx.jd !== undefined) {
		return { jy: ctx.jy, jm: ctx.jm, jd: ctx.jd };
	}
	if (ctx.gy !== undefined && ctx.gm !== undefined && ctx.gd !== undefined) {
		return gregorianToJalali(ctx.gy, ctx.gm, ctx.gd);
	}

	const hasAnyField =
		ctx.jy !== undefined ||
		ctx.jm !== undefined ||
		ctx.jd !== undefined ||
		ctx.gy !== undefined ||
		ctx.gm !== undefined ||
		ctx.gd !== undefined;
	if (!hasAnyField) return null;

	return searchMatchingDate(ctx);
}

/**
 * Detects whether a file corresponds to the configured daily note format and path.
 */
export function detectDailyNoteDate(
	pathBuilder: NotePathBuilder,
	file: Pick<TFile, "path">,
): TJalali | null {
	const detectionPattern = pathBuilder.buildDetectionPattern();
	if (!detectionPattern) return null;

	const parsed = parse(detectionPattern, file.path);
	if (!parsed) return null;

	const date = resolveJalaliFromContext(parsed);
	if (!date || !checkValidJalali(date.jy, date.jm, date.jd)) return null;

	const { filePath } = pathBuilder.buildDailyNotePath(date.jy, date.jm, date.jd);
	return filePath === file.path ? date : null;
}

function matchesCalendarYear(year: number, isGregorian: boolean): boolean {
	return isGregorian ? year >= 1800 && year <= 2200 : year >= 1200 && year < 1700;
}

function getWeeklyNoteInfo(
	pathBuilder: NotePathBuilder,
	setting: TSetting,
	file: Pick<TFile, "path" | "basename">,
): Extract<TPeriodicNoteInfo, { type: "weekly" }> | null {
	const match = file.basename.match(/^(\d{4})-W(\d{1,2})$/);
	if (!match) return null;

	const weekYear = Number(match[1]);
	const weekNumber = Number(match[2]);
	if (weekNumber < 1 || weekNumber > 53) return null;
	if (!matchesCalendarYear(weekYear, setting.weekCalculation.startsWith("gregorian-"))) {
		return null;
	}

	const { filePath } = pathBuilder.buildWeeklyNotePath(weekYear, weekNumber);
	const legacyPath = buildLegacyWeeklyNotePath(pathBuilder, weekYear, weekNumber);

	if (file.path !== filePath && file.path !== legacyPath) return null;

	const start = getWeekStartCalculator(setting.weekCalculation).getStartOfWeek(
		weekYear,
		weekNumber,
	);

	return {
		type: "weekly",
		weekYear,
		weekNumber,
		anchor: { jy: start.jy, jm: start.jm, jd: start.jd },
	};
}

function getMonthlyNoteInfo(
	pathBuilder: NotePathBuilder,
	setting: TSetting,
	file: Pick<TFile, "path" | "basename">,
): Extract<TPeriodicNoteInfo, { type: "monthly" }> | null {
	const match = file.basename.match(/^(\d{4})-(\d{2})$/);
	if (!match) return null;

	const rawYear = Number(match[1]);
	const rawMonth = Number(match[2]);
	if (rawMonth < 1 || rawMonth > 12) return null;

	const isGregorian = setting.monthlyNoteNaming === "gregorian";
	if (!matchesCalendarYear(rawYear, isGregorian)) return null;
	const jm = isGregorian ? (rawMonth >= 3 ? rawMonth - 2 : rawMonth + 10) : rawMonth;
	const jy = isGregorian ? (rawMonth >= 3 ? rawYear - 621 : rawYear - 622) : rawYear;

	const { filePath } = pathBuilder.buildMonthlyNotePath(jy, jm);
	return file.path === filePath ? { type: "monthly", jy, jm } : null;
}

function getSeasonalNoteInfo(
	pathBuilder: NotePathBuilder,
	file: Pick<TFile, "path" | "basename">,
): Extract<TPeriodicNoteInfo, { type: "seasonal" }> | null {
	const match = file.basename.match(/^(\d{4})-S([1-4])$/);
	if (!match) return null;

	const jy = Number(match[1]);
	const seasonNumber = Number(match[2]);
	const { filePath } = pathBuilder.buildSeasonalNotePath(jy, seasonNumber);
	return file.path === filePath ? { type: "seasonal", jy, seasonNumber } : null;
}

function getYearlyNoteInfo(
	pathBuilder: NotePathBuilder,
	setting: TSetting,
	file: Pick<TFile, "path" | "basename">,
): Extract<TPeriodicNoteInfo, { type: "yearly" }> | null {
	const match = file.basename.match(/^(\d{4})$/);
	if (!match) return null;

	const rawYear = Number(match[1]);
	const isGregorian = setting.yearlyNoteNaming === "gregorian";
	if (!matchesCalendarYear(rawYear, isGregorian)) return null;
	const jy = isGregorian ? rawYear - 621 : rawYear;

	const { filePath } = pathBuilder.buildYearlyNotePath(jy);
	return file.path === filePath ? { type: "yearly", jy } : null;
}

/**
 * Classifies an Obsidian file as a daily, weekly, monthly, seasonal, or yearly periodic note.
 */
export function matches(pathBuilder: NotePathBuilder, setting: TSetting, path: string) {
	const file = { path, basename: path.slice(path.lastIndexOf("/") + 1, -3) };
	const date = detectDailyNoteDate(pathBuilder, file);
	const daily: TPeriodicNoteInfo | null = date ? { type: "daily", ...date } : null;
	return [
		daily,
		isNoteKindEnabled(setting, "weekly") ? getWeeklyNoteInfo(pathBuilder, setting, file) : null,
		isNoteKindEnabled(setting, "monthly") ? getMonthlyNoteInfo(pathBuilder, setting, file) : null,
		isNoteKindEnabled(setting, "seasonal") ? getSeasonalNoteInfo(pathBuilder, file) : null,
		isNoteKindEnabled(setting, "yearly") ? getYearlyNoteInfo(pathBuilder, setting, file) : null,
	].filter((x) => x !== null);
}
export function detectPeriodicNoteInfo(
	pathBuilder: NotePathBuilder,
	setting: TSetting,
	file: Pick<TFile, "path" | "basename">,
): TPeriodicNoteInfo | null {
	const daily = detectDailyNoteDate(pathBuilder, file);
	if (daily) {
		return { type: "daily", ...daily };
	}

	return (
		(isNoteKindEnabled(setting, "weekly") ? getWeeklyNoteInfo(pathBuilder, setting, file) : null) ??
		(isNoteKindEnabled(setting, "monthly")
			? getMonthlyNoteInfo(pathBuilder, setting, file)
			: null) ??
		(isNoteKindEnabled(setting, "seasonal") ? getSeasonalNoteInfo(pathBuilder, file) : null) ??
		(isNoteKindEnabled(setting, "yearly") ? getYearlyNoteInfo(pathBuilder, setting, file) : null)
	);
}
