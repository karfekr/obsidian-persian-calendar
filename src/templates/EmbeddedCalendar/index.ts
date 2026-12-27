import { MarkdownRenderChild } from "obsidian";
import { getDirection, t } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import type { TSetting } from "src/types";
import { todayTehran } from "src/utils/dateUtils";
import type { CalendarDisplayOptions } from "../CalendarView/CalendarRenderer";
import CalendarRenderer from "../CalendarView/CalendarRenderer";
import CalendarState from "../CalendarView/CalendarState";
import { CalendarConfigError, parseEmbeddedCalendarConfig, resolveEmbeddedProfile } from "./config";
import type { EmbeddedCalendarConfig } from "./config";

export default class EmbeddedCalendar extends MarkdownRenderChild {
	private config?: EmbeddedCalendarConfig;
	private configError?: CalendarConfigError;
	private state?: CalendarState;
	private setting?: TSetting;
	private readonly displayOptions: CalendarDisplayOptions = {};
	private renderer?: CalendarRenderer;
	private cleanup?: () => void;
	private active = false;
	private refreshPending = false;

	constructor(
		containerEl: HTMLElement,
		private readonly plugin: PersianCalendarPlugin,
		private readonly source: string,
	) {
		super(containerEl);
	}

	onload() {
		this.active = true;
		try {
			this.config = parseEmbeddedCalendarConfig(this.source);
			this.state = new CalendarState(this.config.initial);
		} catch (error) {
			if (!(error instanceof CalendarConfigError)) throw error;
			this.configError = error;
		}
		let lastDay = todayTehran().toString();
		const unsubscribeDay = this.plugin.liveExpression.subscribe("day", () => {
			const day = todayTehran().toString();
			if (day === lastDay) return;
			lastDay = day;
			this.requestRefresh();
		});
		const unregister = this.plugin.registerEmbeddedCalendar(this);
		this.cleanup = () => {
			unsubscribeDay();
			unregister();
		};
		this.refresh();
	}

	requestRefresh() {
		if (!this.active || this.refreshPending) return;
		this.refreshPending = true;
		queueMicrotask(() => {
			this.refreshPending = false;
			if (this.active) this.refresh();
		});
	}

	private refresh() {
		if (this.configError) {
			this.renderError(this.configError);
			return;
		}
		const config = this.config;
		if (!config || !this.state) return;
		const notes = resolveEmbeddedProfile(this.plugin.noteService, config.profile);
		if (!notes) {
			this.renderError(new CalendarConfigError("missingProfile", config.profile));
			return;
		}
		// Renderer components retain this private settings object across refreshes.
		this.setting ??= { ...this.plugin.setting };
		Object.assign(this.setting, this.plugin.setting, config.overrides);
		Object.assign(this.displayOptions, config.options, {
			...(config.overrides.showSeasonalNotes !== undefined
				? { showSeasonalNotes: config.overrides.showSeasonalNotes }
				: {}),
			...(config.overrides.showWeeklyNotes !== undefined
				? { showWeeklyNotes: config.overrides.showWeeklyNotes }
				: {}),
		});
		this.renderer ??= new CalendarRenderer(
			this.containerEl,
			this.state,
			() => {
				const service = resolveEmbeddedProfile(this.plugin.noteService, config.profile);
				if (!service) this.requestRefresh();
				return service;
			},
			this.setting,
			() => this.plugin.vaultEventService.getEvents(this.setting?.showCustomEvents),
			undefined,
			this.displayOptions,
		);
		this.renderer.render();
	}

	private renderError(error: CalendarConfigError) {
		this.renderer?.destroy();
		this.renderer = undefined;
		this.containerEl.replaceChildren();
		this.containerEl.createDiv({
			cls: "persian-calendar persian-calendar__render-error",
			attr: { dir: getDirection(), role: "status" },
			text: t("embeddedCalendar.title") + " " + error.localizedMessage(),
		});
	}

	onunload() {
		this.active = false;
		this.cleanup?.();
		this.cleanup = undefined;
		this.renderer?.destroy();
		this.renderer = undefined;
		this.containerEl.replaceChildren();
	}
}
