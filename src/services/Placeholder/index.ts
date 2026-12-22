import type { CalendarDate } from "@internationalized/date";
import { toCalendarDate } from "@internationalized/date";
import { TFile } from "obsidian";
import { Notice } from "src/components";
import { getDirection, t } from "src/languages";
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

	public async getTemplateContent(templatePath: string, targetFile: TFile): Promise<string | null> {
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

	public async insertPersianDate(file: TFile) {
		const { vault } = this.plugin.app;
		const data = this.plugin.setting.profiles;
		const path = file.path;
		if (data) {
			const initial = this.plugin.noteService.owner(file);
			if (typeof initial === "string") return false;
			const valid = () => {
				if (
					data !== this.plugin.setting.profiles ||
					file.path !== path ||
					vault.getFileByPath(path) !== file
				)
					return false;
				const owner = this.plugin.noteService.owner(file);
				return typeof owner !== "string" && owner?.service === initial?.service;
			};
			const current = await vault.read(file);
			if (!current.includes("{{")) return true;
			const changed = this.processPlaceholders(file, current);
			if (current !== changed) {
				if (!valid()) return false;
				let applied = false;
				await vault.process(file, (text) => {
					if (text !== current || !valid()) return text;
					applied = true;
					return changed;
				});
				return applied;
			}
			return true;
		}
		const fileContent = await this.plugin.app.vault.read(file);
		const updatedContent = this.processPlaceholders(file, fileContent);

		if (updatedContent !== fileContent) {
			await this.plugin.app.vault.modify(file, updatedContent);
			Notice(t("notice.success.placeholder"), getDirection());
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

	public processPlaceholders(file: TFile, content: string): string {
		const owner = this.plugin.setting.profiles ? this.plugin.noteService.owner(file) : null;
		if (typeof owner === "string") return content;
		const now = nowTehran();
		const context = this.buildContext(file, toCalendarDate(now));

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
