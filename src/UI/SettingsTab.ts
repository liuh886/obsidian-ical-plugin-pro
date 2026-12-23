import { App, Notice, PluginSettingTab, type SettingDefinitionItem } from "obsidian";
import ObsidianIcalPlugin from "../ObsidianIcalPlugin";
import { DEFAULT_SETTINGS, type Settings } from "../Model/Settings";
import {
	INDEX_REBUILD_KEYS,
	RESCHEDULE_SYNC_KEYS,
	normalizeControlSettingValue,
} from "../Model/SettingsControlRules";
import type { SectionContext } from "./Settings/SectionContext";
import { refreshSetupChecklist, refreshStatusCard, renderSetupChecklist, renderStatusCard } from "./Settings/StatusCard";
import { buildSettingDefinitions } from "./Settings/DeclarativeSettings";

function isSettingKey(key: string): key is keyof Settings {
	return Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key);
}

export class SettingsTab extends PluginSettingTab {
	private readonly pendingUpdates = new Map<string, number>();
	private declarativeOverviewEl: HTMLElement | null = null;

	constructor(app: App, private readonly plugin: ObsidianIcalPlugin) {
		super(app, plugin);
	}

	hide(): void {
		for (const timeoutId of this.pendingUpdates.values()) {
			window.clearTimeout(timeoutId);
		}
		this.pendingUpdates.clear();
		this.declarativeOverviewEl = null;
	}

	getSettingDefinitions(): SettingDefinitionItem<keyof Settings>[] {
		const ctx = this.createSectionContext();

		return buildSettingDefinitions({
			ctx,
			mountOverview: (slotEl) => {
				const overviewEl = slotEl.createDiv({ cls: "ical-pro-overview" });
				this.declarativeOverviewEl = overviewEl;
				renderSetupChecklist(ctx, overviewEl);
				renderStatusCard(ctx, overviewEl);
				return () => {
					if (this.declarativeOverviewEl === overviewEl) {
						this.declarativeOverviewEl = null;
					}
				};
			},
			onGistUrlFilled: () => {
				this.update();
			},
		});
	}

	getControlValue(key: string): unknown {
		return isSettingKey(key) ? this.plugin.settings[key] : undefined;
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		if (!isSettingKey(key)) return;
		const patch = normalizeControlSettingValue(key, value);
		await this.plugin.updateSettings(patch, {
			rebuildIndex: INDEX_REBUILD_KEYS.has(key),
			rescheduleSync: RESCHEDULE_SYNC_KEYS.has(key),
		});

		const overviewEl = this.declarativeOverviewEl;
		if (overviewEl) {
			const ctx = this.createSectionContext();
			refreshSetupChecklist(ctx, overviewEl);
			refreshStatusCard(ctx, overviewEl);
		}

		this.refreshDomState();
	}

	private createSectionContext(): SectionContext {
		const ctx: SectionContext = {
			app: this.app,
			plugin: this.plugin,
			scheduleUpdate: (key, task, delay) => this.scheduleUpdate(key, task, delay),
			runAsync: (task) => this.runAsync(task),
			refreshOverview: () => {
				const target = this.declarativeOverviewEl;
				if (!target) return;
				refreshSetupChecklist(ctx, target);
				refreshStatusCard(ctx, target);
			},
			rerender: () => this.update(),
		};
		return ctx;
	}

	private scheduleUpdate(key: string, task: () => Promise<void>, delay = 250): void {
		const existing = this.pendingUpdates.get(key);
		if (existing !== undefined) {
			window.clearTimeout(existing);
		}

		const timeoutId = window.setTimeout(() => {
			this.pendingUpdates.delete(key);
			void task();
		}, delay);

		this.pendingUpdates.set(key, timeoutId);
	}

	private runAsync(task: () => Promise<void>): void {
		task().catch((error) => {
			console.error("iCal Pro settings error:", error);
			new Notice(`iCal Pro: ${error instanceof Error ? error.message : "Unexpected error"}`);
		});
	}
}
