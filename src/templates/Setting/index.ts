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

const SETTINGS_TABS = ["general", "periodicNotes", "calendars", "events"] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number];

export default class CalendarSettingTab extends PluginSettingTab {
	readonly plugin: PersianCalendarPlugin;

	private readonly applySettingChange: (key: string, value: unknown) => Promise<void>;
	private cleanupBannerLinks?: () => void;
	private activeTab: SettingsTab = "general";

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

	private renderTabs(container: HTMLElement): void {
		const tabBar = container.createDiv({
			cls: "persian-calendar-settings-tabs",
			attr: { role: "group", "aria-label": t("setting.tabs.label") },
		});
		const buttons = SETTINGS_TABS.map((tab) =>
			tabBar.createEl("button", {
				text: t(`setting.tabs.${tab}`),
				attr: { type: "button", "aria-pressed": String(tab === this.activeTab) },
			}),
		);

		buttons.forEach((button, index) => {
			button.addEventListener("click", () => {
				this.activeTab = SETTINGS_TABS[index];
				buttons.forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
				this.refreshDomState();
			});
		});
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const sections: Record<SettingsTab, SettingDefinitionItem[]> = {
			general: getGeneralSettings(),
			periodicNotes: [...getPathSettings(), ...getNameSettings(), ...getTemplateSettings()],
			calendars: [
				...getExtraCalendarSettings(this.plugin.setting.primaryCalendar),
				...getHolidaySettings(),
			],
			events: getEventSettings(this.plugin, async (sources) => {
				await this.applySettingChange("vaultEventSources", sources);
				this.update();
			}),
		};

		return [
			{
				name: "",
				searchable: false,
				render: (setting: Setting) => {
					setting.settingEl.empty();
					setting.setClass("persian-calendar-settings-header");

					this.containerEl.addClass("persian-calendar");
					this.containerEl.setAttr("dir", getDirection());

					this.renderBanner(new Setting(setting.settingEl));
					this.renderTabs(setting.settingEl);
				},
			},

			...SETTINGS_TABS.flatMap((tab) =>
				sections[tab].map((section) => ({ ...section, visible: () => this.activeTab === tab })),
			),
		];
	}
}
