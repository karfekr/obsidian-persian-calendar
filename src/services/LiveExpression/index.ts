import type { Extension } from "@codemirror/state";
import type { EventRef, MarkdownPostProcessorContext, TFile } from "obsidian";
import { MarkdownRenderChild } from "obsidian";
import type PersianCalendarPlugin from "src/main";
import type { TSetting, TSuggestProvider } from "src/types";
import { evaluateDynamicPlaceholder } from "../Placeholder/evaluator";
import { resolveNoteDate, resolveNotePeriod } from "../Placeholder/periodResolver";
import { PLACEHOLDER_SUGGESTIONS } from "../Placeholder/suggestions";
import { placeholderTokenRegistry, timeOnlyTokenRegistry } from "../Placeholder/tokens";
import { tokenize } from "src/utils/dateEngine";
import { nowTehran } from "src/utils/dateUtils";
import { toEnNumber, toFaNumber } from "src/utils/formatters";

import { createLiveExpressionEditorExtension } from "./livePreviewExtension";
import type { TLiveExpressionCadence } from "./registry";
import { ExpressionContext, findExpression, LIVE_EXPRESSION_KEYS } from "./registry";

export type { TLiveExpressionCadence } from "./registry";
export { LIVE_EXPRESSION_KEYS } from "./registry";

export const LIVE_EXPRESSION_PATTERN = /\{\+([^{}+]+)\}/g;

const LIVE_EXPRESSION_SETTING_KEYS = new Set<keyof TSetting>([
	"liveExpressionNumeralLanguage",
	"liveExpressionOutputLanguage",
	"weekCalculation",
	"hijriBase",
	"showIROfficialEvents",
	"showIRHistoricalEvents",
	"showIRAncientEvents",
	"showShiaEvents",
	"showSunniEvents",
	"showGlobalEvents",
	"showCustomEvents",
	"vaultEventSources",
]);

export function isLiveExpressionSetting(key: keyof TSetting): boolean {
	return LIVE_EXPRESSION_SETTING_KEYS.has(key);
}

const SKIPPED_TAG_NAMES = new Set(["CODE", "PRE", "SCRIPT", "STYLE", "TEXTAREA", "INPUT"]);

const suggestions = [
	...LIVE_EXPRESSION_KEYS,
	...PLACEHOLDER_SUGGESTIONS.map((key) => key.slice(2, -2)),
];

type RenderedExpressionEntry = {
	file?: TFile;
	el: HTMLElement;
	key: string;
	cadence: TLiveExpressionCadence;
};

class LiveExpressionRenderChild extends MarkdownRenderChild {
	constructor(
		containerEl: HTMLElement,
		private readonly entries: RenderedExpressionEntry[],
		private readonly liveExpression: LiveExpression,
	) {
		super(containerEl);
	}

	onload(): void {
		for (const entry of this.entries) {
			const unsubscribe = this.liveExpression.subscribe(entry.cadence, () => {
				const nextValue = this.liveExpression.calculateValue(entry.key, entry.file);
				if (nextValue !== null && entry.el.textContent !== String(nextValue)) {
					entry.el.textContent = String(nextValue);
				}
			});
			this.register(unsubscribe);
		}
	}
}

function shouldSkipElement(el: Element | null): boolean {
	let current: Element | null = el;
	while (current) {
		if (SKIPPED_TAG_NAMES.has(current.tagName)) return true;
		if (current.classList?.contains("persian-live-expression")) return true;
		current = current.parentElement;
	}
	return false;
}

export default class LiveExpression {
	plugin: PersianCalendarPlugin;

	private readonly listeners: Record<TLiveExpressionCadence, Set<() => void>> = {
		second: new Set(),
		minute: new Set(),
		day: new Set(),
	};

	private secondInterval: number | null = null;
	private minuteAlignTimeout: number | null = null;
	private minuteInterval: number | null = null;
	private dayTimeout: number | null = null;
	private readonly resumeListeners = new Map<Window, () => void>();
	private readonly resumeWindowEvents: EventRef[];
	private lastResumeAt = Number.NEGATIVE_INFINITY;

	constructor(plugin: PersianCalendarPlugin) {
		this.plugin = plugin;
		this.registerResumeWindow(window);
		const { workspace } = plugin.app;
		workspace.iterateAllLeaves((leaf) => {
			const win = leaf.view?.containerEl?.win;
			if (win) {
				this.registerResumeWindow(win);
			}
		});
		this.resumeWindowEvents = [
			workspace.on("window-open", (_workspaceWindow, win) => this.registerResumeWindow(win)),
			workspace.on("window-close", (_workspaceWindow, win) => this.unregisterResumeWindow(win)),
		];
	}

	public getCadence(keyword: string): TLiveExpressionCadence {
		const known = findExpression(keyword);
		if (known) return known.cadence ?? "day";
		const key = keyword.trim();
		if (key.startsWith("note:") || /^now:\s*(events$|(?:week|month|season|year)\.)/.test(key))
			return "day";
		const scoped = key.startsWith("now:");
		const segments = tokenize(
			scoped ? key.slice(4) : key,
			scoped ? placeholderTokenRegistry : timeOnlyTokenRegistry,
			"standard",
		);
		let cadence: TLiveExpressionCadence = "day";
		for (const segment of segments) {
			if (segment.type === "literal") continue;
			const field = segment.token.field;
			if (field === "second") return "second";
			if (field === "hour" || field === "minute") cadence = "minute";
		}
		return cadence;
	}

	public getActiveListenerCount(cadence?: TLiveExpressionCadence): number {
		if (cadence) return this.listeners[cadence].size;
		return this.listeners.second.size + this.listeners.minute.size + this.listeners.day.size;
	}

	public subscribe(cadence: TLiveExpressionCadence, listener: () => void): () => void {
		const bucket = this.listeners[cadence];
		bucket.add(listener);

		if (bucket.size === 1) {
			this.startCadenceTimer(cadence);
		}

		return () => {
			bucket.delete(listener);
			if (bucket.size === 0) {
				this.stopCadenceTimer(cadence);
			}
		};
	}

	private notifyCadence(cadence: TLiveExpressionCadence): void {
		for (const listener of [...this.listeners[cadence]]) {
			listener();
		}
	}

	public refresh(): void {
		this.notifyCadence("second");
		this.notifyCadence("minute");
		this.notifyCadence("day");
	}

	private registerResumeWindow(win: Window): void {
		if (this.resumeListeners.has(win)) return;
		const doc = win.document;
		const refreshIfVisible = () => {
			if (doc.visibilityState !== "hidden") this.refreshAfterResume();
		};

		doc.addEventListener("visibilitychange", refreshIfVisible);
		win.addEventListener("focus", refreshIfVisible);
		this.resumeListeners.set(win, () => {
			doc.removeEventListener("visibilitychange", refreshIfVisible);
			win.removeEventListener("focus", refreshIfVisible);
		});
	}

	private unregisterResumeWindow(win: Window): void {
		this.resumeListeners.get(win)?.();
		this.resumeListeners.delete(win);
	}

	private refreshAfterResume(): void {
		const resumedAt = Date.now();
		if (resumedAt - this.lastResumeAt < 100) return;
		this.lastResumeAt = resumedAt;

		this.refresh();

		for (const cadence of ["second", "minute", "day"] as const) {
			if (this.listeners[cadence].size === 0) continue;
			this.stopCadenceTimer(cadence);
			this.startCadenceTimer(cadence);
		}
	}

	private startCadenceTimer(cadence: TLiveExpressionCadence): void {
		// The main window owns the shared timers so closing a popout cannot stop them.
		if (cadence === "second") {
			if (this.secondInterval !== null) return;
			this.secondInterval = window.setInterval(() => {
				this.notifyCadence("second");
			}, 1000);
			return;
		}

		if (cadence === "minute") {
			if (this.minuteAlignTimeout !== null || this.minuteInterval !== null) return;
			const zdt = nowTehran();
			const msUntilNextMinute = Math.max(50, (60 - zdt.second) * 1000 - zdt.millisecond);
			this.minuteAlignTimeout = window.setTimeout(() => {
				this.minuteAlignTimeout = null;
				this.notifyCadence("minute");
				if (this.listeners.minute.size > 0) {
					this.minuteInterval = window.setInterval(() => {
						this.notifyCadence("minute");
					}, 60_000);
				}
			}, msUntilNextMinute);
			return;
		}

		this.scheduleNextDayTick();
	}

	private scheduleNextDayTick(): void {
		if (this.dayTimeout !== null || this.listeners.day.size === 0) return;

		const zdt = nowTehran();
		const secondsUntilMidnight = (24 - zdt.hour) * 3600 - zdt.minute * 60 - zdt.second;
		const msUntilMidnight = Math.max(1000, secondsUntilMidnight * 1000 - zdt.millisecond + 100);

		this.dayTimeout = window.setTimeout(() => {
			this.dayTimeout = null;
			this.notifyCadence("day");
			this.scheduleNextDayTick();
		}, msUntilMidnight);
	}

	private stopCadenceTimer(cadence: TLiveExpressionCadence): void {
		if (cadence === "second") {
			if (this.secondInterval !== null) {
				window.clearInterval(this.secondInterval);
				this.secondInterval = null;
			}
			return;
		}

		if (cadence === "minute") {
			if (this.minuteAlignTimeout !== null) {
				window.clearTimeout(this.minuteAlignTimeout);
				this.minuteAlignTimeout = null;
			}
			if (this.minuteInterval !== null) {
				window.clearInterval(this.minuteInterval);
				this.minuteInterval = null;
			}
			return;
		}

		if (this.dayTimeout !== null) {
			window.clearTimeout(this.dayTimeout);
			this.dayTimeout = null;
		}
	}

	public destroy(): void {
		this.stopCadenceTimer("second");
		this.stopCadenceTimer("minute");
		this.stopCadenceTimer("day");
		this.listeners.second.clear();
		this.listeners.minute.clear();
		this.listeners.day.clear();

		for (const event of this.resumeWindowEvents) {
			this.plugin.app.workspace.offref(event);
		}
		this.resumeWindowEvents.length = 0;
		for (const win of this.resumeListeners.keys()) {
			this.unregisterResumeWindow(win);
		}
	}

	private evaluateTokens(key: string, context: ExpressionContext, file?: TFile): string | null {
		const note = key.startsWith("note:");
		if (note && !file) return null;
		const fileDate = note && file ? resolveNoteDate(this.plugin, file) : null;
		if (/^now:\s*events$/.test(key)) return context.formatEvents();
		if (/^note:\s*events$/.test(key)) return fileDate ? context.formatEvents(fileDate) : null;
		const fileName = file?.basename ?? "";
		const { hour, minute, second } = context.now;
		return evaluateDynamicPlaceholder(
			this.plugin,
			key,
			{ currentDate: context.date, fileDate, fileName, baseDate: this.plugin.setting.dateFormat },
			{ hour, minute, second },
			note && !fileDate ? resolveNotePeriod(this.plugin, fileName) : null,
			context.outputLanguage,
		);
	}

	public calculateValue(key: string, file?: TFile): string | null {
		const expression = findExpression(key);
		const context = new ExpressionContext(this.plugin);
		const value = expression
			? expression.evaluate(context)
			: this.evaluateTokens(key.trim(), context, file);
		if (value === null) return null;
		const normalized = toEnNumber(String(value));
		return this.plugin.setting.liveExpressionNumeralLanguage === "fa"
			? toFaNumber(normalized)
			: normalized;
	}

	public handlePostProcess(element: HTMLElement, context: MarkdownPostProcessorContext): void {
		const ownerDoc = element.ownerDocument;
		if (!ownerDoc) return;

		const textNodes: Text[] = [];
		const walker = ownerDoc.createTreeWalker(element, 4 /* NodeFilter.SHOW_TEXT */);

		let currentNode = walker.nextNode();
		while (currentNode) {
			const textNode = currentNode as Text;
			if (textNode.nodeValue?.includes("{+") && !shouldSkipElement(textNode.parentElement)) {
				textNodes.push(textNode);
			}
			currentNode = walker.nextNode();
		}

		if (textNodes.length === 0) return;

		const renderedEntries: RenderedExpressionEntry[] = [];

		for (const textNode of textNodes) {
			const rawText = textNode.nodeValue ?? "";
			const regex = new RegExp(LIVE_EXPRESSION_PATTERN.source, "g");
			let lastIndex = 0;
			let hasReplacement = false;
			const fragment = ownerDoc.adoptNode(createFragment());

			for (const match of rawText.matchAll(regex)) {
				const matchIndex = match.index ?? 0;
				const key = match[1];
				const file = key.trim().startsWith("note:")
					? (this.plugin.app.vault.getFileByPath(context.sourcePath) ?? undefined)
					: undefined;
				const value = this.calculateValue(key, file);
				if (value === null) continue;

				if (matchIndex > lastIndex) {
					fragment.appendText(rawText.slice(lastIndex, matchIndex));
				}

				const span = fragment.createSpan({
					cls: "persian-live-expression",
					attr: { "data-key": key },
					text: String(value),
				});

				renderedEntries.push({
					el: span,
					file,
					key,
					cadence: this.getCadence(key),
				});

				lastIndex = matchIndex + match[0].length;
				hasReplacement = true;
			}

			if (hasReplacement) {
				if (lastIndex < rawText.length) {
					fragment.appendText(rawText.slice(lastIndex));
				}
				textNode.parentNode?.replaceChild(fragment, textNode);
			}
		}

		if (renderedEntries.length > 0) {
			context.addChild(new LiveExpressionRenderChild(element, renderedEntries, this));
		}
	}

	public createEditorExtension(): Extension {
		return createLiveExpressionEditorExtension(this);
	}

	public toProvider(): TSuggestProvider {
		return {
			trigger: /(?:^|[^{])(\{\+[^}]*$)/,
			getSuggestions: (query: string) => {
				const search = query.trim();
				return suggestions.filter((key) => key.includes(search)).map((key) => `{+${key}}`);
			},
			onSelect: (value: string) => value,
		};
	}
}
