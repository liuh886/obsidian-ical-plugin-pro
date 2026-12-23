import type { SectionContext } from "./SectionContext";
import { Notice, Setting } from "./SectionContext";
import { exportSettingsJson } from "../../Model/SettingsPortability";
import { SettingsImportModal } from "./SettingsImportModal";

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
