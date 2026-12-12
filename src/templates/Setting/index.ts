import type { App, SettingDefinitionItem } from "obsidian";
import { PluginSettingTab, Setting } from "obsidian";
import SocialLinks from "src/components/SocialLinks";
import { getDirection, onLocalChange, t } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import { getEventSettings } from "./sections/EventSection";
import { getExtraCalendarSettings } from "./sections/ExtraCalendarSection";
import { getGeneralSettings } from "./sections/GeneralSection";
import { getHolidaySettings } from "./sections/HolidaySection";
import { getNameSettings } from "./sections/NameSection";
import { getPathSettings } from "./sections/PathSection";
import { getTemplateSettings } from "./sections/TemplateSection";
import { createSettingChangeHandler, getNestedValue } from "./settingEffects";

export default class CalendarSettingTab extends PluginSettingTab {
	readonly plugin: PersianCalendarPlugin;

	private readonly applySettingChange: (key: string, value: unknown) => Promise<void>;
	private cleanupBannerLinks?: () => void;

	constructor(app: App, plugin: PersianCalendarPlugin) {
		super(app, plugin);
		this.plugin = plugin;
		this.applySettingChange = createSettingChangeHandler(
			plugin,
			() => this.update(),
			(cleanup) => this.plugin.register(cleanup),
		);
		this.plugin.register(onLocalChange(() => this.update()));
		this.plugin.register(() => {
			this.cleanupBannerLinks?.();
			this.cleanupBannerLinks = undefined;
		});
	}

	getControlValue(key: string): unknown {
		return getNestedValue(this.plugin.setting, key);
	}

	private renderBanner(setting: Setting): void {
		setting.settingEl.addClass("persian-calendar-banner");

		const contentEl = setting.settingEl.createDiv({
			cls: "persian-calendar-banner-content",
		});

		contentEl.createDiv({
			cls: "persian-calendar-banner-title",
			text: t("setting.banner.title"),
		});

		this.cleanupBannerLinks?.();
		SocialLinks(contentEl, {
			registerCleanup: (cleanup) => {
				this.cleanupBannerLinks = cleanup;
			},
		});
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const change = this.applySettingChange(key, value);
		if (key === "showCustomEvents" || key === "primaryCalendar") this.update();
		await change;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				name: "",
				searchable: false,
				render: (setting: Setting) => {
					setting.settingEl.empty();

					this.containerEl.addClass("persian-calendar");
					this.containerEl.setAttr("dir", getDirection());

					this.renderBanner(new Setting(setting.settingEl));
				},
			},

			...getGeneralSettings(),
			...getPathSettings(),
			...getNameSettings(),
			...getTemplateSettings(),
			...getExtraCalendarSettings(this.plugin.setting.primaryCalendar),
			...getHolidaySettings(),
			...getEventSettings(this.plugin, async (sources) => {
				await this.applySettingChange("vaultEventSources", sources);
				this.update();
			}),
		];
	}
}
