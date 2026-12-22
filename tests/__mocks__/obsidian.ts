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
export class Notice {}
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
