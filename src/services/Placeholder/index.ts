import type { CalendarDate } from "@internationalized/date";
import { toCalendarDate } from "@internationalized/date";
import { TFile } from "obsidian";
import { Notice } from "src/components";
import { t } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import type { TBuildContext, TLocale, TSuggestProvider } from "src/types";
import { nowTehran, todayTehran } from "src/utils/dateUtils";
import { evaluateDynamicPlaceholder } from "./evaluator";
import { buildLegacyPlaceholderMap } from "./legacyMap";
import { resolveNoteDate, resolveNotePeriod } from "./periodResolver";
import { PLACEHOLDER_SUGGESTIONS } from "./suggestions";

const DYNAMIC_PLACEHOLDER_REGEX = /\{\{([^{}]+)\}\}/g;

export default class Placeholder {
	plugin: PersianCalendarPlugin;
	private placeholderPatterns: Map<string, RegExp> = new Map();

	constructor(plugin: PersianCalendarPlugin) {
		this.plugin = plugin;
	}

	public getAllPlaceholderKeys(): string[] {
		return [...PLACEHOLDER_SUGGESTIONS];
	}

	public async getTemplateContent(
		templatePath: string,
		targetFile: TFile | Pick<TBuildContext, "fileName" | "fileDate">,
	): Promise<string | null> {
		if (!templatePath.trim()) return null;

		const templateFile = this.plugin.app.vault.getAbstractFileByPath(templatePath);
		if (!templateFile || !(templateFile instanceof TFile)) return null;

		try {
			const templateContent = await this.plugin.app.vault.read(templateFile);
			return this.processPlaceholders(targetFile, templateContent);
		} catch {
			return null;
		}
	}

	public async insertPersianDate(file: TFile, automatic = false) {
		const { vault } = this.plugin.app;
		const root = this.plugin.noteService;
		const service = root.current;
		const path = file.path;
		const initial = service.profile ? root.owner(file) : null;
		if (typeof initial === "string") return false;
		const valid = () => {
			if (
				!service.valid ||
				file.path !== path ||
				vault.getFileByPath(path) !== file ||
				(automatic && (root.isTemplate(path) || root.writing.has(path)))
			)
				return false;
			if (!service.profile) return true;
			const owner = root.owner(file);
			return typeof owner !== "string" && owner?.service === initial?.service;
		};
		try {
			const current = await vault.read(file);
			if (!valid()) return false;
			if (!current.includes("{{")) return true;
			const changed = this.processPlaceholders(file, current);
			if (current === changed) return true;
			let applied = false;
			await vault.process(file, (text) => {
				applied = text === current && valid();
				return applied ? changed : text;
			});
			if (applied && automatic && !service.profile) Notice(t("notice.success.placeholder"));
			return applied;
		} catch {
			if (automatic && service.valid) Notice(t("notice.error.placeholder") + " " + path);
			return false;
		}
	}

	private getOrCreatePattern(placeholder: string): RegExp {
		let pattern = this.placeholderPatterns.get(placeholder);
		if (!pattern) {
			const escaped = placeholder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			pattern = new RegExp(escaped, "g");
			this.placeholderPatterns.set(placeholder, pattern);
		}
		return pattern;
	}

	public processPlaceholders(
		file: TFile | Pick<TBuildContext, "fileName" | "fileDate">,
		content: string,
	): string {
		if (
			"path" in file &&
			this.plugin.setting.profiles &&
			typeof this.plugin.noteService.owner(file) === "string"
		)
			return content;
		const now = nowTehran();
		const currentDate = toCalendarDate(now);
		const context =
			"path" in file
				? this.buildContext(file, currentDate)
				: {
						...file,
						currentDate,
						baseDate: this.plugin.setting.dateFormat,
					};

		let result = content;
		for (const [placeholder, value] of this.getPlaceholderMap(context).entries()) {
			if (value === null || !result.includes(placeholder)) continue;

			result = result.replace(this.getOrCreatePattern(placeholder), String(value));
		}

		if (!result.includes("{{")) {
			return result;
		}

		const locale: TLocale = this.plugin.setting.language ?? "en";
		const timeParts = { hour: now.hour, minute: now.minute, second: now.second };
		const notePeriod = context.fileDate ? null : resolveNotePeriod(this.plugin, context.fileName);

		return result.replace(DYNAMIC_PLACEHOLDER_REGEX, (match, rawExpression: string) => {
			const evaluated = evaluateDynamicPlaceholder(
				this.plugin,
				rawExpression.trim(),
				context,
				timeParts,
				notePeriod,
				locale,
			);
			return evaluated !== null ? evaluated : match;
		});
	}

	public resolveNoteDate(file: TFile): CalendarDate | null {
		return resolveNoteDate(this.plugin, file);
	}

	public buildContext(file: TFile, currentDate: CalendarDate = todayTehran()): TBuildContext {
		return {
			currentDate,
			fileDate: this.resolveNoteDate(file),
			fileName: file.basename,
			baseDate: this.plugin.setting.dateFormat,
		};
	}

	public getPlaceholderMap(
		context: TBuildContext,
	): Map<string, string | number | boolean | null | undefined> {
		return buildLegacyPlaceholderMap(this.plugin, context);
	}

	public toProvider(): TSuggestProvider {
		return {
			trigger: /\{\{[^}]*$/,
			getSuggestions: (query: string) => {
				const normalizedQuery = query.toLowerCase();
				return this.getAllPlaceholderKeys().filter((key) =>
					key.slice(2, -2).toLowerCase().includes(normalizedQuery),
				);
			},
			onSelect: (value: string) => value,
		};
	}
}
