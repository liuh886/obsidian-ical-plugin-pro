import { App, Modal } from "obsidian";
import type { Settings } from "../../Model/Settings";
import { parseSettingsImport, type ParsedSettingsImport } from "../../Model/SettingsPortability";

export class SettingsImportModal extends Modal {
	constructor(
		app: App,
		private readonly currentSettings: Settings,
		private readonly onApply: (imported: Settings, meta: Pick<ParsedSettingsImport, "importedToken" | "preservedExistingToken">) => Promise<void>,
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		this.setTitle("Import settings");

		contentEl.createEl("p", {
			text: "Paste an exported settings backup or a saved data.json file. Your current access token is kept if the backup does not include one.",
			cls: "ical-import-desc",
		});

		const textarea = contentEl.createEl("textarea", {
			cls: "ical-import-textarea",
			attr: {
				placeholder: "Paste exported JSON here...",
				rows: "10",
			},
		});

		const fileInput = contentEl.createEl("input", {
			cls: "ical-import-file-input",
			attr: {
				type: "file",
				accept: ".json,application/json",
			},
		});

		const errorEl = contentEl.createDiv({ cls: "ical-import-error is-hidden" });

		const showError = (message: string) => {
			errorEl.setText(message);
			errorEl.classList.remove("is-hidden");
		};

		const clearError = () => {
			errorEl.setText("");
			errorEl.classList.add("is-hidden");
		};

		fileInput.addEventListener("change", () => {
			const file = fileInput.files?.[0];
			if (!file) return;
			clearError();
			void (async () => {
				textarea.value = await file.text();
			})().catch((error: unknown) => {
				showError(error instanceof Error ? error.message : "Failed to read the selected file.");
			});
		});

		const actions = contentEl.createDiv({ cls: "ical-import-actions" });

		const loadBtn = actions.createEl("button", { text: "Load file" });
		loadBtn.addEventListener("click", () => {
			fileInput.click();
		});

		const cancelBtn = actions.createEl("button", { text: "Cancel" });
		cancelBtn.addEventListener("click", () => {
			this.close();
		});

		const applyBtn = actions.createEl("button", {
			text: "Apply settings",
			cls: "mod-cta",
		});
		applyBtn.addEventListener("click", () => {
			clearError();
			let parsed: ParsedSettingsImport;
			try {
				parsed = parseSettingsImport(textarea.value, this.currentSettings);
			} catch (error: unknown) {
				showError(error instanceof Error ? error.message : "Could not parse the settings JSON.");
				return;
			}

			applyBtn.disabled = true;
			void (async () => {
				await this.onApply(parsed.settings, {
					importedToken: parsed.importedToken,
					preservedExistingToken: parsed.preservedExistingToken,
				});
				this.close();
			})().catch((error: unknown) => {
				applyBtn.disabled = false;
				showError(error instanceof Error ? error.message : "Failed to apply imported settings.");
			});
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
