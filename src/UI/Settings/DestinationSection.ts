import { Notice, TextComponent, normalizePath } from "obsidian";
import type { SectionContext } from "./SectionContext";
import { Setting, createDescriptionWithLink } from "./SectionContext";
import { FolderSuggest } from "../FolderSuggest";
import type { Settings } from "../../Model/Settings";
import { parseGistUrlInput } from "../../Model/SettingsPortability";

export function renderDestinationSettings(ctx: SectionContext, containerEl: HTMLElement): void {
	const { plugin, scheduleUpdate, runAsync, addSection, refreshOverview } = ctx;
	const activeCount = (plugin.settings.isSaveToFileEnabled ? 1 : 0) + (plugin.settings.isSaveToGistEnabled ? 1 : 0);
	const badge = activeCount === 0 ? "None" : `${activeCount} active`;
	const sectionEl = addSection(containerEl, "destination", "cloud", "Destinations", false, badge);

	const body = sectionEl.createDiv({ cls: "ical-pro-section-body" });

	let filenameInput: TextComponent | null = null;
	let usernameInput: TextComponent | null = null;
	let gistIdInput: TextComponent | null = null;

	new Setting(body)
		.setName("Calendar filename")
		.setDesc("Shared filename used for both local export and hosted gist sync.")
		.addText((text) => {
			filenameInput = text;
			text.setPlaceholder("Calendar.ics").setValue(plugin.settings.filename).onChange((value) => {
				scheduleUpdate("filename", async () => {
					await plugin.updateSettings({ filename: value.trim() || "obsidian.ics" });
					refreshOverview();
				});
			});
		});

	// Local file destination card
	const localCard = body.createDiv({
		cls: `ical-pro-dest-card${plugin.settings.isSaveToFileEnabled ? " is-active" : ""}`,
	});

	new Setting(localCard)
		.setName("Local file")
		.setDesc("Save the generated .ics file inside your Obsidian vault.")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.isSaveToFileEnabled).onChange((value) => {
				runAsync(async () => {
					await plugin.updateSettings({ isSaveToFileEnabled: value });
					localCard.classList.toggle("is-active", value);
					localFileDiv.classList.toggle("is-hidden", !value);
					refreshOverview();
				});
			}),
		);

	const localFileDiv = localCard.createDiv({
		cls: `ical-pro-conditional${plugin.settings.isSaveToFileEnabled ? "" : " is-hidden"}`,
	});

	new Setting(localFileDiv)
		.setName("Vault folder")
		.setDesc("Relative folder inside the vault where the .ics file is saved.")
		.addText((text) => {
			new FolderSuggest(plugin.app, text.inputEl);
			text.setPlaceholder("/").setValue(plugin.settings.savePath).onChange((value) => {
				scheduleUpdate("savePath", async () => {
					await plugin.updateSettings({ savePath: normalizePath(value) || "/" });
					refreshOverview();
				});
			});
		});

	// Hosted gist destination card
	const gistCard = body.createDiv({
		cls: `ical-pro-dest-card${plugin.settings.isSaveToGistEnabled ? " is-active" : ""}`,
	});

	new Setting(gistCard)
		.setName("Hosted gist")
		.setDesc("Publish to a private GitHub gist for cross-device subscriptions.")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.isSaveToGistEnabled).onChange((value) => {
				runAsync(async () => {
					await plugin.updateSettings({ isSaveToGistEnabled: value });
					gistCard.classList.toggle("is-active", value);
					gistDiv.classList.toggle("is-hidden", !value);
					refreshOverview();
				});
			}),
		);

	const gistDiv = gistCard.createDiv({
		cls: `ical-pro-conditional${plugin.settings.isSaveToGistEnabled ? "" : " is-hidden"}`,
	});

	new Setting(gistDiv)
		.setName("GitHub username")
		.setDesc("Used to construct the raw subscription link.")
		.addText((text) => {
			usernameInput = text;
			text.setValue(plugin.settings.githubUsername).onChange((value) => {
				scheduleUpdate("githubUsername", async () => {
					await plugin.updateSettings({ githubUsername: value.trim() });
					refreshOverview();
				});
			});
		});

	new Setting(gistDiv)
		.setName("Gist ID")
		.setDesc(createDescriptionWithLink(
			"Identifier or full gist URL (auto-fills username and filename). ",
			"Open gist",
			"https://gist.github.com/",
		))
		.addText((text) => {
			gistIdInput = text;
			text.setPlaceholder("Paste gist ID or full gist URL").setValue(plugin.settings.githubGistId).onChange((value) => {
				scheduleUpdate("githubGistId", async () => {
					const parsed = parseGistUrlInput(value);
					if (parsed) {
						const patch: Partial<Settings> = { githubGistId: parsed.gistId };
						gistIdInput?.setValue(parsed.gistId);
						if (parsed.username) {
							patch.githubUsername = parsed.username;
							usernameInput?.setValue(parsed.username);
						}
						if (parsed.filename) {
							patch.filename = parsed.filename;
							filenameInput?.setValue(parsed.filename);
						}
						await plugin.updateSettings(patch);
						refreshOverview();
						new Notice("Filled gist details from URL.");
						return;
					}
					await plugin.updateSettings({ githubGistId: value.trim() });
					refreshOverview();
				});
			});
		});

	new Setting(gistDiv)
		.setName("Personal access token")
		.setDesc(createDescriptionWithLink(
			"Stored locally in plaintext plugin data. Only the gist scope is needed. ",
			"Create token",
			"https://docs.github.com/en/github/authenticating-to-github/keeping-your-account-and-data-secure/creating-a-personal-access-token",
		))
		.addText((text) =>
			text.setPlaceholder("Paste access token").setValue(plugin.settings.githubPersonalAccessToken).onChange((value) => {
				scheduleUpdate("githubPersonalAccessToken", async () => {
					await plugin.updateSettings({ githubPersonalAccessToken: value.trim() });
					refreshOverview();
				});
			}).inputEl.setAttribute("type", "password"),
		);

	new Setting(gistDiv)
		.setName("Validate gist access")
		.setDesc("Verify the token and gist identifier are reachable.")
		.addButton((button) =>
			button.setButtonText("Validate").onClick(() => {
				runAsync(async () => {
					button.setDisabled(true);
					button.setButtonText("Checking access...");
					const result = await plugin.validateConnection();
					new Notice(result.message);
					button.setDisabled(false);
					button.setButtonText("Validate");
					refreshOverview();
				});
			}),
		);
}
