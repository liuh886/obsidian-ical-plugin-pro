import { Notice, normalizePath, setIcon } from "obsidian";
import type { SectionContext } from "./SectionContext";
import { Setting, createDescriptionWithLink } from "./SectionContext";
import { FolderSuggest } from "../FolderSuggest";
import { refreshSetupChecklist, updateUrlDisplay } from "./StatusCard";

export function renderDestinationSettings(ctx: SectionContext, containerEl: HTMLElement): void {
	const { plugin, scheduleUpdate, runAsync, addSection } = ctx;
	const sectionEl = addSection(containerEl, "destination", "cloud", "Sync and cloud connectivity");

	const body = sectionEl.createDiv({ cls: "ical-pro-section-body" });

	// ── Local File card ──────────────────────────────────────────────────
	const localCard = body.createDiv({ cls: "ical-pro-destination-card" });
	const localHeader = localCard.createDiv({ cls: "ical-pro-card-header" });
	setIcon(localHeader, "folder");
	localHeader.createEl("h4", { text: "Local File" });
	localHeader.createSpan({
		text: plugin.settings.isSaveToFileEnabled ? "Enabled" : "Disabled",
		cls: plugin.settings.isSaveToFileEnabled ? "ical-pro-badge-on" : "ical-pro-badge-off",
	});

	const localBody = localCard.createDiv({ cls: `ical-pro-card-body${plugin.settings.isSaveToFileEnabled ? "" : " is-hidden"}` });

	new Setting(localBody)
		.setName("Enable local file export")
		.setDesc("Export the .ics file to your vault for local sync workflows.")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.isSaveToFileEnabled).onChange((value) => {
				runAsync(async () => {
					await plugin.updateSettings({ isSaveToFileEnabled: value });
					localBody.classList.toggle("is-hidden", !value);
					localHeader.querySelector(".ical-pro-badge-on, .ical-pro-badge-off")!.textContent = value ? "Enabled" : "Disabled";
					localHeader.querySelector(".ical-pro-badge-on, .ical-pro-badge-off")!.className = value ? "ical-pro-badge-on" : "ical-pro-badge-off";
					updateUrlDisplay(ctx, containerEl);
					refreshSetupChecklist(ctx, containerEl);
				});
			}),
		);

	new Setting(localBody)
		.setName("Vault storage path")
		.setDesc("Specify the folder for the local .ics file relative to vault root.")
		.addText((text) => {
			new FolderSuggest(plugin.app, text.inputEl);
			text.setValue(plugin.settings.savePath).onChange((value) => {
				scheduleUpdate("savePath", async () => {
					await plugin.updateSettings({ savePath: normalizePath(value) || "/" });
					updateUrlDisplay(ctx, containerEl);
				});
			});
		});

	// ── Hosted Gist card ─────────────────────────────────────────────────
	const gistCard = body.createDiv({ cls: "ical-pro-destination-card" });
	const gistHeader = gistCard.createDiv({ cls: "ical-pro-card-header" });
	setIcon(gistHeader, "cloud");
	gistHeader.createEl("h4", { text: "Hosted Gist" });
	gistHeader.createSpan({
		text: plugin.settings.isSaveToGistEnabled ? "Enabled" : "Disabled",
		cls: plugin.settings.isSaveToGistEnabled ? "ical-pro-badge-on" : "ical-pro-badge-off",
	});

	const gistBody = gistCard.createDiv({ cls: `ical-pro-card-body${plugin.settings.isSaveToGistEnabled ? "" : " is-hidden"}` });

	new Setting(gistBody)
		.setName("Enable gist sync")
		.setDesc("Publish your calendar to a private gist for subscriptions across devices.")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.isSaveToGistEnabled).onChange((value) => {
				runAsync(async () => {
					await plugin.updateSettings({ isSaveToGistEnabled: value });
					gistBody.classList.toggle("is-hidden", !value);
					gistHeader.querySelector(".ical-pro-badge-on, .ical-pro-badge-off")!.textContent = value ? "Enabled" : "Disabled";
					gistHeader.querySelector(".ical-pro-badge-on, .ical-pro-badge-off")!.className = value ? "ical-pro-badge-on" : "ical-pro-badge-off";
					updateUrlDisplay(ctx, containerEl);
					refreshSetupChecklist(ctx, containerEl);
				});
			}),
		);

	new Setting(gistBody)
		.setName("Calendar filename")
		.setDesc("Used for both local storage and hosted gist sync, for example calendar.ics.")
		.addText((text) =>
			text.setPlaceholder("Calendar.ics").setValue(plugin.settings.filename).onChange((value) => {
				scheduleUpdate("filename", async () => {
					await plugin.updateSettings({ filename: value || "obsidian.ics" });
					updateUrlDisplay(ctx, containerEl);
				});
			}),
		);

	new Setting(gistBody)
		.setName("GitHub username")
		.setDesc("Used to build the raw subscription link for your hosted gist.")
		.addText((text) =>
			text.setValue(plugin.settings.githubUsername).onChange((value) => {
				scheduleUpdate("githubUsername", async () => {
					await plugin.updateSettings({ githubUsername: value });
					updateUrlDisplay(ctx, containerEl);
				});
			}),
		);

	new Setting(gistBody)
		.setName("Gist ID")
		.setDesc(createDescriptionWithLink(
			"Enter the identifier from the gist link used as the sync target. ",
			"Open Gist",
			"https://gist.github.com/",
		))
		.addText((text) =>
			text.setValue(plugin.settings.githubGistId).onChange((value) => {
				scheduleUpdate("githubGistId", async () => {
					await plugin.updateSettings({ githubGistId: value });
					updateUrlDisplay(ctx, containerEl);
				});
			}),
		);

	new Setting(gistBody)
		.setName("Personal access token")
		.setDesc(createDescriptionWithLink(
			"Stored locally by Obsidian plugin data. Only the gist scope is required — create a fine-grained PAT scoped to Gist only. ",
			"Create token",
			"https://docs.github.com/en/github/authenticating-to-github/keeping-your-account-and-data-secure/creating-a-personal-access-token",
		))
		.addText((text) =>
			text.setPlaceholder("Paste access token").setValue(plugin.settings.githubPersonalAccessToken).onChange((value) => {
				scheduleUpdate("githubPersonalAccessToken", () =>
					plugin.updateSettings({ githubPersonalAccessToken: value }),
				);
			}).inputEl.setAttribute("type", "password"),
		);

	const validateSetting = new Setting(gistBody)
		.setName("Validate gist access")
		.setDesc("Check whether the configured token and identifier are reachable.")
		.addButton((button) =>
			button.setButtonText("Validate").onClick(() => {
				runAsync(async () => {
					button.setDisabled(true);
					button.setButtonText("Checking access...");
					const result = await plugin.validateConnection();
					new Notice(result.message);
					button.setDisabled(false);
					button.setButtonText("Validate");
					// Update last-validated timestamp
					const descEl = validateSetting.descEl;
					const ts = new Date().toLocaleString();
					let tsEl = descEl.querySelector(".ical-pro-validated-time") as HTMLElement | null;
					if (!tsEl) {
						tsEl = descEl.createSpan({ cls: "ical-pro-validated-time" });
					}
					tsEl.textContent = ` Last validated: ${ts}`;
				});
			}),
		);
}
