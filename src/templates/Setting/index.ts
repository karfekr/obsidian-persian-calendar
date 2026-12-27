import type { App, SettingDefinitionItem } from "obsidian";
import { PluginSettingTab } from "obsidian";
import type { Setting } from "obsidian";
import SocialLinks from "src/components/SocialLinks";
import { getDirection, onLocalChange, t } from "src/languages";
import type PersianCalendarPlugin from "src/main";
import { getEventSettings } from "./sections/EventSection";
import { getExtraCalendarSettings } from "./sections/ExtraCalendarSection";
import { getGeneralSettings } from "./sections/GeneralSection";
import { getHolidaySettings } from "./sections/HolidaySection";
import { getNameSettings } from "./sections/NameSection";
import { getProfileSettings, ProfileEditorPage } from "./sections/ProfileSection";
import type { Profile } from "src/types";
import { createSettingChangeHandler, getNestedValue } from "./settingEffects";

const SETTINGS_TABS = ["general", "noteNaming", "profiles", "calendars", "events"] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number];

export default class CalendarSettingTab extends PluginSettingTab {
	readonly plugin: PersianCalendarPlugin;

	private readonly applySettingChange: (key: string, value: unknown) => Promise<void>;
	private cleanupBannerLinks?: () => void;
	private activeTab: SettingsTab = "general";
	private profilePage?: ProfileEditorPage;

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
		return this.profilePage
			? this.profilePage.getControlValue(key)
			: getNestedValue(this.plugin.setting, key);
	}

	private renderBanner(container: HTMLElement): void {
		const contentEl = container.createDiv({ cls: "persian-calendar-banner" });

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
		if (this.profilePage) {
			this.profilePage.setControlValue(key, value);
			return;
		}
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

	private openProfile(source?: Profile) {
		this.activeTab = "profiles";
		const page = new ProfileEditorPage(
			this.plugin,
			() => {
				if (this.profilePage !== page) return;
				this.profilePage = undefined;
				this.update();
			},
			source,
			() => this.update(),
		);
		this.profilePage = page;
		this.update();
	}

	hide(): void {
		this.profilePage = undefined;
		super.hide();
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		this.containerEl?.addClass("persian-calendar");
		this.containerEl?.addClass("persian-calendar-settings");
		if (this.profilePage) return this.profilePage.getSettingDefinitions(this.containerEl);
		const sections: Record<SettingsTab, SettingDefinitionItem[]> = {
			general: getGeneralSettings(),
			noteNaming: getNameSettings(this.plugin),
			profiles: getProfileSettings(
				this.plugin,
				(source) => this.openProfile(source),
				() => this.update(),
			),
			calendars: getExtraCalendarSettings(this.plugin.setting.primaryCalendar),
			events: [
				...getEventSettings(this.plugin, async (sources) => {
					await this.applySettingChange("vaultEventSources", sources);
					this.update();
				}),
				...getHolidaySettings(),
			],
		};

		return [
			{
				name: "",
				searchable: false,
				render: (setting: Setting) => {
					setting.settingEl.empty();
					setting.setClass("persian-calendar-settings-header");

					this.containerEl.setAttr("dir", getDirection());

					this.renderBanner(setting.settingEl);
					this.renderTabs(setting.settingEl);
				},
			},

			...SETTINGS_TABS.flatMap((tab) =>
				sections[tab].map((section) => ({ ...section, visible: () => this.activeTab === tab })),
			),
		];
	}
}
