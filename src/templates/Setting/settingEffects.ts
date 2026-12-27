import { enablementKeys, namingKeys, kinds } from "src/services/profiles";
import Notice from "src/components/Notice";
import { setLocal, t } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import { isLiveExpressionSetting } from "src/services/LiveExpression";
import type { TLocale, TSetting } from "src/types";

const REFRESH_DEBOUNCE_MS = 400;

type EffectKind = "refresh-immediate" | "refresh-debounced" | "language" | "note-navigation";

const SETTING_EFFECTS: Partial<Record<keyof TSetting, EffectKind>> = {
	language: "language",
	dateFormat: "refresh-immediate",
	askForCreateNote: "refresh-immediate",
	askForDeleteNote: "refresh-immediate",
	openDailyNoteOnStartup: "refresh-immediate",
	weeklyNotesEnabled: "refresh-immediate",
	monthlyNotesEnabled: "refresh-immediate",
	seasonalNotesEnabled: "refresh-immediate",
	yearlyNotesEnabled: "refresh-immediate",
	primaryCalendar: "refresh-immediate",
	showInNoteNavigation: "note-navigation",

	dailyNotesPath: "refresh-debounced",
	weeklyNotesPath: "refresh-debounced",
	monthlyNotesPath: "refresh-debounced",
	seasonalNotesPath: "refresh-debounced",
	yearlyNotesPath: "refresh-debounced",

	dailyTemplatePath: "refresh-debounced",
	weeklyTemplatePath: "refresh-debounced",
	monthlyTemplatePath: "refresh-debounced",
	seasonalTemplatePath: "refresh-debounced",
	yearlyTemplatePath: "refresh-debounced",

	dailyNoteFormat: "refresh-debounced",
	weekCalculation: "refresh-immediate",
	monthlyNoteNaming: "refresh-immediate",
	yearlyNoteNaming: "refresh-immediate",

	showGeorgianDates: "refresh-immediate",
	showHijriDates: "refresh-immediate",
	showJalaliDates: "refresh-immediate",
	hijriBase: "refresh-immediate",

	showHolidays: "refresh-immediate",
	weekendDays: "refresh-immediate",

	showIROfficialEvents: "refresh-immediate",
	showGlobalEvents: "refresh-immediate",
	showIRHistoricalEvents: "refresh-immediate",
	showIRAncientEvents: "refresh-immediate",
	showShiaEvents: "refresh-immediate",
	showSunniEvents: "refresh-immediate",
	showCustomEvents: "refresh-immediate",
	vaultEventSources: "refresh-immediate",
};

export function getNestedValue(obj: unknown, path: string): unknown {
	return path.split(".").reduce((current, key) => {
		if (current === null || typeof current !== "object") {
			return undefined;
		}

		return (current as Record<string, unknown>)[key];
	}, obj);
}

export function setNestedValue(obj: Record<string, unknown>, path: string, value: unknown): void {
	const keys = path.split(".");
	const lastKey = keys.pop();

	if (!lastKey) return;

	let current = obj;

	for (const key of keys) {
		if (current[key] === null || typeof current[key] !== "object" || Array.isArray(current[key])) {
			current[key] = {};
		}

		current = current[key] as Record<string, unknown>;
	}

	current[lastKey] = value;
}

export function createSettingChangeHandler(
	plugin: PersianCalendarPlugin,
	onLocaleChange: () => void,
	registerCleanup?: (cleanup: () => void) => void,
): (key: string, value: unknown) => Promise<void> {
	let debounceTimer: number | undefined;
	let pendingSelection = false;
	const save = async () => {
		try {
			await plugin.saveSetting();
		} catch {
			Notice(t("notice.error.saveSettings"));
		}
	};
	const refresh = () => {
		plugin.refreshViews(pendingSelection);
		pendingSelection = false;
	};

	registerCleanup?.(() => {
		if (debounceTimer) {
			window.clearTimeout(debounceTimer);
			debounceTimer = undefined;
		}
	});

	return async function applySettingChange(key: string, value: unknown): Promise<void> {
		const settingKey = key as keyof TSetting;

		setNestedValue(plugin.setting, key, value);

		if (
			(plugin.setting.profiles && key === "vaultEventSources") ||
			namingKeys.some((name) => key === name) ||
			enablementKeys.some((name) => key === name) ||
			kinds.some((kind) => key === kind + "NotesPath")
		) {
			plugin.periodicLinks?.filesChanged();
			pendingSelection = true;
		}

		if (settingKey === "language") {
			setLocal(value as TLocale);
		}

		const effect = SETTING_EFFECTS[settingKey] ?? "refresh-immediate";

		if (effect === "note-navigation") {
			plugin.noteNavigation?.refreshAll();
			await save();
			return;
		}

		if (effect === "refresh-debounced") {
			if (debounceTimer) {
				window.clearTimeout(debounceTimer);
			}

			debounceTimer = window.setTimeout(() => {
				debounceTimer = undefined;

				refresh();
			}, REFRESH_DEBOUNCE_MS);
			await save();
			return;
		}

		if (debounceTimer) {
			window.clearTimeout(debounceTimer);
			debounceTimer = undefined;
		}

		const refreshLiveExpressionsImmediately =
			settingKey === "liveExpressionNumeralLanguage" ||
			settingKey === "liveExpressionOutputLanguage";
		if (refreshLiveExpressionsImmediately) {
			plugin.liveExpression?.refresh();
		}

		const refreshEvents =
			settingKey === "vaultEventSources" || settingKey === "hijriBase"
				? plugin.vaultEventService.refresh()
				: undefined;
		await Promise.all([save(), refreshEvents]);
		refresh();
		if (
			!refreshEvents &&
			!refreshLiveExpressionsImmediately &&
			isLiveExpressionSetting(settingKey)
		) {
			plugin.liveExpression?.refresh();
		}

		if (effect === "language") {
			onLocaleChange();
		}
	};
}
