import type { SectionContext } from "./SectionContext";
import { Notice, Setting } from "./SectionContext";
import {
	HOW_TO_PARSE_INTERNAL_LINKS,
	LINK_PLACEMENT,
	type InternalLinkMode,
	type LinkPlacement,
} from "../../Model/Settings";
import { exportSettingsJson } from "../../Model/SettingsPortability";
import { SettingsImportModal } from "./SettingsImportModal";

function isInternalLinkMode(value: string): value is InternalLinkMode {
	return Object.prototype.hasOwnProperty.call(HOW_TO_PARSE_INTERNAL_LINKS, value);
}

function isLinkPlacement(value: string): value is LinkPlacement {
	return Object.prototype.hasOwnProperty.call(LINK_PLACEMENT, value);
}

export function attachSettingsBackupButtons(ctx: SectionContext, setting: Setting): void {
	const { plugin, runAsync } = ctx;
	setting
		.addButton((button) =>
			button.setButtonText("Copy backup").onClick(() => {
				runAsync(async () => {
					try {
						await navigator.clipboard.writeText(exportSettingsJson(plugin.settings));
						new Notice("Settings backup copied (token excluded).");
					} catch {
						new Notice("Copy failed. Please try downloading instead.");
					}
				});
			}),
		)
		.addButton((button) =>
			button.setButtonText("Download").onClick(() => {
				const blob = new Blob([exportSettingsJson(plugin.settings)], { type: "application/json" });
				const url = URL.createObjectURL(blob);
				const link = createEl("a", {
					attr: {
						href: url,
						download: "ical-pro-settings.json",
					},
				});
				link.click();
				URL.revokeObjectURL(url);
				new Notice("Settings backup downloaded (token excluded).");
			}),
		)
		.addButton((button) =>
			button.setButtonText("Import").onClick(() => {
				new SettingsImportModal(ctx.app, plugin.settings, async (imported) => {
					await plugin.replaceSettings(imported);
					ctx.rerender();
					if (imported.isSaveToGistEnabled && !imported.githubPersonalAccessToken) {
						new Notice("Settings imported. Paste your GitHub personal access token to enable gist sync.");
					} else {
						new Notice("Settings imported successfully.");
					}
				}).open();
			}),
		);
}

export function renderAdvancedSettings(ctx: SectionContext, containerEl: HTMLElement): void {
	const { plugin, runAsync, addSection, refreshOverview } = ctx;
	const sectionEl = addSection(containerEl, "advanced", "sliders", "Advanced and diagnostics", true);

	const body = sectionEl.createDiv({ cls: "ical-pro-section-body" });

	new Setting(body)
		.setName("Summary formatting")
		.setDesc("How [[wikilinks]] in task text appear in the calendar summary. Keep: use explicit display name if set. Prefer: always use note title. Remove: strip links, keep text only.")
		.addDropdown((dropdown) => {
			Object.entries(HOW_TO_PARSE_INTERNAL_LINKS).forEach(([value, label]) => {
				dropdown.addOption(value, label);
			});
			dropdown.setValue(plugin.settings.howToParseInternalLinks).onChange((value) => {
				if (isInternalLinkMode(value)) {
					runAsync(async () => {
						await plugin.updateSettings(
							{ howToParseInternalLinks: value },
							{ rebuildIndex: true },
						);
						refreshOverview();
					});
				}
			});
		});

	new Setting(body)
		.setName("Obsidian link placement")
		.setDesc("Where to place the app callback link in calendar entries.")
		.addDropdown((dropdown) => {
			Object.entries(LINK_PLACEMENT).forEach(([value, label]) => {
				dropdown.addOption(value, label);
			});
			dropdown.setValue(plugin.settings.linkPlacement).onChange((value) => {
				if (isLinkPlacement(value)) {
					runAsync(() => plugin.updateSettings({ linkPlacement: value }));
				}
			});
		});

	const autoSyncSetting = new Setting(body)
		.setName("Auto-sync interval")
		.setDesc("Frequency at which the calendar is regenerated and synced automatically.")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.isPeriodicSaveEnabled).onChange((value) => {
				runAsync(() => plugin.updateSettings({ isPeriodicSaveEnabled: value }, { rescheduleSync: true }));
				autoSyncSetting.settingEl.classList.toggle("is-off", !value);
			}),
		)
		.addSlider((slider) =>
			slider
				.setLimits(5, 120, 5)
				.setDynamicTooltip()
				.setValue(plugin.settings.periodicSaveInterval)
				.onChange((value) => {
					autoSyncValue.setText(`${value} min`);
					runAsync(() => plugin.updateSettings({ periodicSaveInterval: value }, { rescheduleSync: true }));
				}),
		);
	const autoSyncValue = autoSyncSetting.controlEl.createSpan({
		text: `${plugin.settings.periodicSaveInterval} min`,
		cls: "ical-slider-value",
	});
	if (!plugin.settings.isPeriodicSaveEnabled) autoSyncSetting.settingEl.classList.add("is-off");
	autoSyncSetting.settingEl.classList.add("ical-slider-row");

	new Setting(body)
		.setName("Dateless tasks as todos")
		.setDesc("In todo-only mode, export only dateless tasks as to-do items. Turn off to include dated tasks too. Ignored in events-and-todos mode.")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.isOnlyTasksWithoutDatesAreTodos).onChange((value) => {
				runAsync(async () => {
					await plugin.updateSettings({ isOnlyTasksWithoutDatesAreTodos: value });
					refreshOverview();
				});
			}),
		);

	const ignoreOldSetting = new Setting(body)
		.setName("Ignore old tasks")
		.setDesc("Skip tasks whose dates are older than the threshold below.")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.ignoreOldTasks).onChange((value) => {
				runAsync(async () => {
					await plugin.updateSettings({ ignoreOldTasks: value }, { rebuildIndex: true });
					refreshOverview();
				});
				ignoreOldSetting.settingEl.classList.toggle("is-off", !value);
			}),
		)
		.addSlider((slider) =>
			slider
				.setLimits(7, 730, 1)
				.setDynamicTooltip()
				.setValue(plugin.settings.oldTaskInDays)
				.onChange((value) => {
					ignoreOldValue.setText(`${value} days`);
					runAsync(async () => {
						await plugin.updateSettings({ oldTaskInDays: value }, { rebuildIndex: true });
						refreshOverview();
					});
				}),
		);
	const ignoreOldValue = ignoreOldSetting.controlEl.createSpan({
		text: `${plugin.settings.oldTaskInDays} days`,
		cls: "ical-slider-value",
	});
	if (!plugin.settings.ignoreOldTasks) ignoreOldSetting.settingEl.classList.add("is-off");
	ignoreOldSetting.settingEl.classList.add("ical-slider-row");

	new Setting(body)
		.setName("Debug mode")
		.setDesc("Enable verbose logging in the developer console.")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.isDebug).onChange((value) => {
				runAsync(() => plugin.updateSettings({ isDebug: value }));
			}),
		);

	const backupSetting = new Setting(body)
		.setName("Settings backup")
		.setDesc("Normal plugin updates preserve settings; uninstalling removes plugin data. Exports exclude your personal access token.");
	attachSettingsBackupButtons(ctx, backupSetting);

	body.createEl("p", {
		text: "Use the sync overview card above for live previews, per-destination status, and a redacted diagnostics bundle.",
		cls: "setting-item-description ical-pro-hint",
	});
}
