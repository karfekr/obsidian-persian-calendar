import type PersianCalendarPlugin from "src/main";
import type { TBuildContext, TLocale } from "src/types";
import {
	buildDateEngineContext,
	periodStart,
	getBoundaryDateForCalendarDate,
	getBoundaryDateForPeriod,
	getEventLookupOptions,
	type TNotePeriod,
	type TPeriodBoundaryKey,
	type TTimeParts,
} from "./periodResolver";
import { formatPlaceholderPattern, formatTimeOnlyPattern } from "./tokens";
import { dateToJWeekDash } from "src/utils/dashUtils";
import {
	dateToDaysPassedJMonth,
	dateToDaysPassedJYear,
	dateToDaysPassedSeason,
	dateToDaysRemainingJMonth,
	dateToDaysRemainingJYear,
	dateToDaysRemainingSeason,
} from "src/utils/dateUtils";
import { dashToEvents, dateToEvents, eventsToString } from "src/utils/eventUtils";
import { toWeekFormat } from "src/utils/formatters";

const PERIOD_BOUNDARY_REGEX = /^(week|month|season|year)\.(start|end)(?::(.*))?$/;
const DEFAULT_BOUNDARY_FORMAT = "YYYY-MM-DD";

function evaluateScopedExpression(
	plugin: PersianCalendarPlugin,
	scope: "now" | "note",
	expression: string,
	context: TBuildContext,
	time: TTimeParts,
	notePeriod: TNotePeriod | null,
	locale: TLocale,
): string | null {
	if (!expression) return null;

	const targetDate = scope === "now" ? context.currentDate : context.fileDate;

	if (expression === "events") {
		const options = getEventLookupOptions(plugin);
		return eventsToString(
			targetDate
				? dateToEvents(targetDate, options)
				: dashToEvents(context.fileName, context.baseDate, options),
		);
	}

	const formatDate = targetDate ?? (notePeriod ? periodStart(plugin, notePeriod) : null);
	if (expression === "week.id") {
		if (!targetDate && notePeriod?.type === "weekly") {
			return toWeekFormat(notePeriod.year, notePeriod.week);
		}
		return formatDate
			? dateToJWeekDash(formatDate, undefined, {
					mode: plugin.setting.weekCalculation,
				})
			: null;
	}

	// Elapsed and remaining day counters
	const counterDate =
		scope === "now" ? context.currentDate : (context.fileDate ?? context.currentDate);
	switch (expression) {
		case "year.elapsed":
			return String(dateToDaysPassedJYear(counterDate));
		case "year.remaining":
			return String(dateToDaysRemainingJYear(counterDate));
		case "season.elapsed":
			return String(dateToDaysPassedSeason(counterDate));
		case "season.remaining":
			return String(dateToDaysRemainingSeason(counterDate));
		case "month.elapsed":
			return String(dateToDaysPassedJMonth(counterDate));
		case "month.remaining":
			return String(dateToDaysRemainingJMonth(counterDate));
	}

	// Period start/end boundaries: e.g. week.start:YYYY-MM-DD
	const boundaryMatch = expression.match(PERIOD_BOUNDARY_REGEX);
	if (boundaryMatch) {
		const boundaryKey = `${boundaryMatch[1]}.${boundaryMatch[2]}` as TPeriodBoundaryKey;
		const format = boundaryMatch[3]?.trim() || DEFAULT_BOUNDARY_FORMAT;

		const boundaryDate = targetDate
			? getBoundaryDateForCalendarDate(plugin, targetDate, boundaryKey)
			: notePeriod
				? getBoundaryDateForPeriod(plugin, notePeriod, boundaryKey)
				: null;

		if (!boundaryDate) return null;
		return formatPlaceholderPattern(format, buildDateEngineContext(plugin, boundaryDate), locale);
	}

	if (!formatDate) return null;
	const fields = buildDateEngineContext(plugin, formatDate, scope === "now" ? time : undefined);
	if (!targetDate && notePeriod?.type === "weekly") fields.week = notePeriod.week;
	return formatPlaceholderPattern(expression, fields, locale);
}

/**
 * Evaluates a dynamic {{now:...}}, {{note:...}}, or bare time {{HH:mm}} placeholder expression.
 */
export function evaluateDynamicPlaceholder(
	plugin: PersianCalendarPlugin,
	expression: string,
	context: TBuildContext,
	time: TTimeParts,
	notePeriod: TNotePeriod | null,
	locale: TLocale,
): string | null {
	if (!expression) return null;

	if (expression.startsWith("now:")) {
		return evaluateScopedExpression(
			plugin,
			"now",
			expression.slice(4).trim(),
			context,
			time,
			notePeriod,
			locale,
		);
	}

	if (expression.startsWith("note:")) {
		return evaluateScopedExpression(
			plugin,
			"note",
			expression.slice(5).trim(),
			context,
			time,
			notePeriod,
			locale,
		);
	}

	// Bare time-only expressions (always evaluated against current Tehran time), e.g. {{HH:mm:ss}}
	return formatTimeOnlyPattern(expression, time, locale);
}
