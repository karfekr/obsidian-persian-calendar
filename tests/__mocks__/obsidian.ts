export class TAbstractFile {
	path = "";
	name = "";
	parent: unknown = null;
	vault: unknown = null;
}

export class TFile extends TAbstractFile {
	stat: Record<string, unknown> = { ctime: 0, mtime: 0, size: 0 };
	basename = "";
	extension = "";

	constructor(path = "", basename = "") {
		super();
		this.path = path;
		this.basename =
			basename ||
			(path
				.split("/")
				.pop()
				?.replace(/\.[^/.]+$/, "") ??
				"");
	}
}

export class TFolder extends TAbstractFile {
	children: unknown[] = [];
	isRoot = () => false;
}

export abstract class AbstractInputSuggest<T> {
	private selectCallback?: (value: T, evt: MouseEvent | KeyboardEvent) => unknown;

	constructor(
		public app: unknown,
		public inputEl: HTMLInputElement | HTMLDivElement,
	) {}

	setValue(value: string): void {
		if ("value" in this.inputEl) {
			this.inputEl.value = value;
		}
	}

	getValue(): string {
		return "value" in this.inputEl ? this.inputEl.value : "";
	}

	protected abstract getSuggestions(query: string): T[] | Promise<T[]>;
	abstract renderSuggestion(value: T, el: HTMLElement): void;

	selectSuggestion(value: T, evt: MouseEvent | KeyboardEvent): void {
		this.selectCallback?.(value, evt);
	}

	onSelect(callback: (value: T, evt: MouseEvent | KeyboardEvent) => unknown): this {
		this.selectCallback = callback;
		return this;
	}

	open(): void {}
	close(): void {}
}

export function prepareFuzzySearch(query: string) {
	const needle = query.trim().toLowerCase();
	return (text: string) => {
		if (!needle) return { score: 0, matches: [] };
		const haystack = text.toLowerCase();
		const index = haystack.indexOf(needle);
		if (index >= 0) return { score: 100 - index - haystack.length * 0.01, matches: [] };
		let pos = 0;
		for (const ch of needle) {
			pos = haystack.indexOf(ch, pos);
			if (pos < 0) return null;
			pos++;
		}
		return { score: 10 - haystack.length * 0.01, matches: [] };
	};
}

export class MarkdownView {
	file: unknown = null;
	leaf: unknown = null;
}

export class MarkdownRenderChild {
	containerEl: HTMLElement;
	private cleanups: Array<() => void> = [];

	constructor(containerEl: HTMLElement) {
		this.containerEl = containerEl;
	}

	onload(): void {}

	onunload(): void {
		for (const fn of this.cleanups) {
			fn();
		}
		this.cleanups = [];
	}

	register(cb: () => void): void {
		this.cleanups.push(cb);
	}
}

export class EditorSuggest {
	constructor(public app: unknown) {}
}

export const editorLivePreviewField = {};
export const editorInfoField = {};

export class View {}
export class ItemView extends View {}
export class Plugin {}
export class PluginSettingTab {}
export class Setting {}
export class ButtonComponent {
	readonly buttonEl: HTMLButtonElement;

	constructor(container: HTMLElement) {
		this.buttonEl = container.createEl("button", { attr: { type: "button" } });
	}

	setButtonText(text: string) {
		this.buttonEl.textContent = text;
		return this;
	}

	setCta() {
		this.buttonEl.addClass("mod-cta");
		return this;
	}

	onClick(callback: () => unknown) {
		this.buttonEl.addEventListener("click", callback);
		return this;
	}
}
export class Modal {}
export class Notice {
	messageEl = { dir: "" };
}
export function setIcon() {}
export function setTooltip() {}
export function debounce<T extends (...args: unknown[]) => unknown>(fn: T): T {
	return fn;
}
export const Platform = { isMobile: false, isMobileApp: false };
export function normalizePath(path: string): string {
	return path
		.replace(/\\/g, "/")
		.replace(/\/{2,}/g, "/")
		.replace(/^\/|\/$/g, "");
}

// Minimal YAML subset for tests; production uses Obsidian's native parser.
export function parseYaml(source: string): unknown {
	const tokens: Array<{ indent: number; content: string }> = [];

	const stripComment = (text: string): string => {
		let quote: string | null = null;
		for (let i = 0; i < text.length; i++) {
			const char = text[i];
			if (quote) {
				if (char === quote) quote = null;
			} else if (char === '"' || char === "'") {
				quote = char;
			} else if (char === "#" && (i === 0 || /\s/.test(text[i - 1]))) {
				return text.slice(0, i);
			}
		}
		return text;
	};

	const splitTopLevel = (text: string, delimiter: string): string[] => {
		const parts: string[] = [];
		let quote: string | null = null;
		let start = 0;
		for (let i = 0; i < text.length; i++) {
			const char = text[i];
			if (quote) {
				if (char === quote) quote = null;
			} else if (char === '"' || char === "'") {
				quote = char;
			} else if (char === delimiter) {
				parts.push(text.slice(start, i));
				start = i + 1;
			}
		}
		parts.push(text.slice(start));
		return parts;
	};

	const findColon = (text: string): number => {
		let quote: string | null = null;
		for (let i = 0; i < text.length; i++) {
			const char = text[i];
			if (quote) {
				if (char === quote) quote = null;
			} else if (char === '"' || char === "'") {
				quote = char;
			} else if (char === ":") {
				return i;
			}
		}
		return -1;
	};

	const parseScalar = (raw: string): unknown => {
		const value = raw.trim();
		if (!value) return null;
		if (value.startsWith('"') && value.endsWith('"')) {
			return JSON.parse(value) as string;
		}
		if (value.startsWith("'") && value.endsWith("'")) {
			return value.slice(1, -1).replace(/''/g, "'");
		}
		if (value.startsWith("[") && value.endsWith("]")) {
			const inner = value.slice(1, -1).trim();
			if (!inner) return [];
			return splitTopLevel(inner, ",").map((item) => parseScalar(item.trim()));
		}
		if (value === "true") return true;
		if (value === "false") return false;
		if (value === "null" || value === "~") return null;
		if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) return Number(value);
		return value;
	};

	for (const line of source.replace(/\r\n?/g, "\n").split("\n")) {
		const match = /^([ \t]*)(.*)$/.exec(line);
		if (!match) continue;
		const [, indentRaw, rest] = match;
		if (indentRaw.includes("\t")) throw new Error("Tabs are not allowed in YAML indentation");
		const content = stripComment(rest).trimEnd();
		if (!content.trim() || content.trim() === "---" || content.trim() === "...") continue;
		tokens.push({ indent: indentRaw.length, content: content.trimStart() });
	}

	if (tokens.length === 0) return null;

	let index = 0;
	const parseBlock = (indent: number): unknown => {
		const first = tokens[index];
		if (!first || first.indent !== indent) throw new Error("Invalid YAML");

		if (first.content === "-" || first.content.startsWith("- ")) {
			const list: unknown[] = [];
			while (index < tokens.length) {
				const token = tokens[index];
				if (token.indent !== indent || !(token.content === "-" || token.content.startsWith("- "))) {
					break;
				}
				const rest = token.content === "-" ? "" : token.content.slice(2).trim();
				index++;
				if (!rest) {
					const next = tokens[index];
					if (next && next.indent > indent) {
						list.push(parseBlock(next.indent));
					} else {
						list.push(null);
					}
				} else {
					list.push(parseScalar(rest));
				}
			}
			if (index < tokens.length && tokens[index].indent > indent) {
				throw new Error("Invalid YAML");
			}
			return list;
		}

		if (tokens.length === 1 && !first.content.includes(":")) {
			index = 1;
			return parseScalar(first.content);
		}

		const record: Record<string, unknown> = {};
		while (index < tokens.length) {
			const token = tokens[index];
			if (token.indent !== indent) break;
			if (token.content === "-" || token.content.startsWith("- ")) {
				throw new Error("Invalid YAML");
			}
			const colon = findColon(token.content);
			if (colon < 0) throw new Error("Invalid YAML");
			const key = String(parseScalar(token.content.slice(0, colon).trim()));
			const rest = token.content.slice(colon + 1).trim();
			index++;
			if (!rest) {
				const next = tokens[index];
				if (next && next.indent > indent) {
					record[key] = parseBlock(next.indent);
				} else {
					record[key] = null;
				}
			} else {
				record[key] = parseScalar(rest);
			}
		}
		if (index < tokens.length && tokens[index].indent > indent) {
			throw new Error("Invalid YAML");
		}
		return record;
	};

	const result = parseBlock(tokens[0].indent);
	if (index !== tokens.length) throw new Error("Invalid YAML");
	return result;
}

export function getFrontMatterInfo(content: string) {
	const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
	return {
		exists: !!match,
		frontmatter: match?.[1] ?? "",
		from: match ? content.indexOf(match[1]) : 0,
		to: match ? match[0].length - 3 : 0,
		contentStart: match?.[0].length ?? 0,
	};
}
