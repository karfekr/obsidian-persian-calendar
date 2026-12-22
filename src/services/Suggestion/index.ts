import type { App, Editor, EditorPosition, EditorSuggestContext } from "obsidian";
import { EditorSuggest, TFile } from "obsidian";
import type { TSuggestProvider } from "src/types";

export default class Suggestion extends EditorSuggest<string> {
	providers: TSuggestProvider[];

	private activeProvider: TSuggestProvider | null = null;
	private lastContext: EditorSuggestContext | null = null;

	constructor(app: App, providers: TSuggestProvider[]) {
		super(app);
		this.providers = providers;
	}

	renderSuggestion(value: string, el: HTMLElement): void {
		const container = el.createDiv();
		if (value.startsWith("{+")) {
			const expression = container.createEl("bdi");
			expression.dir = "ltr";
			expression.createSpan({ text: "{+" });
			const key = expression.createEl("bdi", { text: value.slice(2, -1) });
			key.dir = "auto";
			expression.createSpan({ text: "}" });
			return;
		}

		if (value.startsWith("{{") && value.endsWith("}}")) {
			const placeholder = container.createEl("bdi", { text: value });
			placeholder.dir = "ltr";
			return;
		}

		container.createDiv({
			text: value,
		});
	}

	onTrigger(
		cursor: EditorPosition,
		editor: Editor,
		file?: TFile | null,
	): EditorSuggestContext | null {
		const line = editor.getLine(cursor.line).substring(0, cursor.ch);

		for (const provider of this.providers) {
			const match = line.match(provider.trigger);

			if (!match) continue;
			const trigger = match[1] ?? match[0];

			const activeFile = file ?? this.app.workspace.getActiveFile();

			if (!(activeFile instanceof TFile)) {
				return null;
			}

			const ctx: EditorSuggestContext = {
				start: {
					line: cursor.line,
					ch: line.length - trigger.length,
				},
				end: cursor,
				query: trigger.replace(/^(@|\{\{|\{\+)/, ""),
				editor,
				file: activeFile,
			};

			this.activeProvider = provider;
			this.lastContext = ctx;

			return ctx;
		}

		this.activeProvider = null;
		this.lastContext = null;

		return null;
	}

	getSuggestions(ctx: EditorSuggestContext): string[] {
		if (!this.activeProvider) return [];

		return this.activeProvider.getSuggestions(ctx.query);
	}

	selectSuggestion(value: string): void {
		if (!this.activeProvider || !this.lastContext) return;

		const ctx = this.lastContext;
		const editor = ctx.editor;
		const end = { ...ctx.end };

		const after = editor.getRange(end, {
			line: end.line,
			ch: end.ch + 2,
		});

		if (after === "}}") {
			end.ch += 2;
		} else if (after.startsWith("}")) {
			end.ch += 1;
		}

		const result = this.activeProvider.onSelect(value, ctx);
		editor.replaceRange(result, ctx.start, end);
	}
}
