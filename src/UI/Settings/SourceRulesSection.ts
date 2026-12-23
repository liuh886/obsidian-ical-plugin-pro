import { normalizePath } from "obsidian";
import type { SectionContext } from "./SectionContext";
import { Setting, setIcon } from "./SectionContext";
import { FolderSuggest, CategorySuggest } from "../FolderSuggest";
import type { TaskSourceRule } from "../../Model/Settings";

export function renderSourceRulesContent(ctx: SectionContext, body: HTMLElement): void {
	const { plugin, runAsync, rerender } = ctx;
	body.createEl("p", {
		text: "Choose which folders to scan. Each rule can also attach a calendar category.",
		cls: "setting-item-description ical-pro-lead",
	});

	const rulesContainer = body.createDiv({ cls: "ical-pro-source-rules" });
	plugin.settings.sourceRules.forEach((rule, index) => {
		renderSourceRuleSetting(ctx, rulesContainer, rule, index);
	});

	const isScanningWholeVault =
		plugin.settings.sourceRules.length === 1
		&& (plugin.settings.sourceRules[0].path === "/" || plugin.settings.sourceRules[0].path === "")
		&& !plugin.settings.sourceRules[0].category;
	if (isScanningWholeVault) {
		body.createEl("p", {
			text: "Currently scanning the entire vault with no category. Narrow this path if you only want specific folders exported.",
			cls: "setting-item-description ical-pro-hint",
		});
	}

	new Setting(body)
		.setName("Add source path")
		.setDesc("Add another folder and optional category rule.")
		.addButton((button) =>
			button.setIcon("plus").setButtonText("Add path").onClick(() => {
				runAsync(async () => {
					await plugin.updateSettings(
						{ sourceRules: [...plugin.settings.sourceRules, { path: "/", category: "" }] },
						{ rebuildIndex: true },
					);
					rerender();
				});
			}),
		);
}

export function renderExcludedPathsContent(ctx: SectionContext, body: HTMLElement): void {
	const { plugin, runAsync, rerender } = ctx;
	body.createEl("p", {
		text: "Folders or files listed here are never indexed.",
		cls: "setting-item-description ical-pro-lead",
	});

	const excludedContainer = body.createDiv({ cls: "ical-pro-excluded-paths" });
	if (plugin.settings.excludedPaths.length === 0) {
		excludedContainer.createEl("p", {
			text: "No excluded paths configured.",
			cls: "setting-item-description ical-pro-empty",
		});
	} else {
		plugin.settings.excludedPaths.forEach((path, index) => {
			renderExcludedPathSetting(ctx, excludedContainer, path, index);
		});
	}

	new Setting(body)
		.setName("Add excluded path")
		.setDesc("Ignore a folder or file inside your source rules.")
		.addButton((button) =>
			button.setIcon("plus").setButtonText("Add exclusion").onClick(() => {
				runAsync(async () => {
					await plugin.updateSettings(
						{ excludedPaths: [...plugin.settings.excludedPaths, "/"] },
						{ rebuildIndex: true },
					);
					rerender();
				});
			}),
		);
}

export function renderTaskSourceSettings(ctx: SectionContext, containerEl: HTMLElement): void {
	const { plugin, addSection } = ctx;
	const ruleCount = plugin.settings.sourceRules.length;
	const badge = ruleCount === 1 ? "1 rule" : `${ruleCount} rules`;
	const sectionEl = addSection(containerEl, "scope", "folder-search", "Scope and discovery", false, badge);

	const body = sectionEl.createDiv({ cls: "ical-pro-section-body" });
	renderSourceRulesContent(ctx, body);

	body.createDiv({ cls: "ical-pro-subsection-title", text: "Excluded paths" });
	renderExcludedPathsContent(ctx, body);
}

function renderSourceRuleSetting(ctx: SectionContext, containerEl: HTMLElement, rule: TaskSourceRule, index: number): void {
	const { plugin, runAsync, rerender } = ctx;
	const card = containerEl.createDiv({ cls: "ical-pro-rule-card" });

	const header = card.createDiv({ cls: "ical-pro-rule-header" });
	const titleEl = header.createSpan({
		text: rule.category ? `${rule.path} → ${rule.category}` : rule.path || `Source path ${index + 1}`,
		cls: "ical-pro-rule-title",
	});

	const removeBtn = header.createEl("button", {
		cls: "clickable-icon ical-pro-rule-remove",
		attr: { "aria-label": "Remove path rule" },
	});
	removeBtn.title = "Remove path rule";
	const trashIcon = removeBtn.createSpan();
	setIcon(trashIcon, "trash");
	removeBtn.onClickEvent(() => {
		runAsync(async () => {
			const sourceRules = plugin.settings.sourceRules.filter((_, ruleIndex) => ruleIndex !== index);
			await plugin.updateSettings(
				{ sourceRules: sourceRules.length > 0 ? sourceRules : [{ path: "/", category: "" }] },
				{ rebuildIndex: true },
			);
			rerender();
		});
	});

	const fields = card.createDiv({ cls: "ical-pro-rule-fields" });

	const pathField = fields.createDiv({ cls: "ical-pro-field" });
	pathField.createEl("label", { text: "Folder path", cls: "ical-pro-field-label" });
	const pathInput = pathField.createEl("input", {
		type: "text",
		value: rule.path,
		placeholder: "/",
		cls: "ical-pro-field-input",
	});
	new FolderSuggest(plugin.app, pathInput);

	const catField = fields.createDiv({ cls: "ical-pro-field" });
	catField.createEl("label", { text: "Category (optional)", cls: "ical-pro-field-label" });
	const catInput = catField.createEl("input", {
		type: "text",
		value: rule.category,
		placeholder: "Work",
		cls: "ical-pro-field-input",
	});
	new CategorySuggest(plugin.app, catInput, plugin.settings.sourceRules.map((r) => r.category));

	const updateTitle = () => {
		const path = pathInput.value.trim();
		const category = catInput.value.trim();
		titleEl.textContent = category ? `${path || "/"} → ${category}` : path || `Source path ${index + 1}`;
	};

	pathInput.addEventListener("input", () => {
		updateTitle();
		scheduleSourceRuleUpdate(ctx, index, { path: normalizePath(pathInput.value) || "/" });
	});
	catInput.addEventListener("input", () => {
		updateTitle();
		scheduleSourceRuleUpdate(ctx, index, { category: catInput.value.trim() });
	});
}

function renderExcludedPathSetting(ctx: SectionContext, containerEl: HTMLElement, path: string, index: number): void {
	const { plugin, runAsync, rerender } = ctx;
	new Setting(containerEl)
		.setName(path || `Excluded path ${index + 1}`)
		.addText((text) => {
			new FolderSuggest(plugin.app, text.inputEl);
			text
				.setPlaceholder("/")
				.setValue(path)
				.onChange((value) => {
					scheduleExcludedPathUpdate(ctx, index, normalizePath(value) || "/");
				});
		})
		.addExtraButton((button) =>
			button
				.setIcon("trash")
				.setTooltip("Remove exclusion")
				.onClick(() => {
					runAsync(async () => {
						const excludedPaths = plugin.settings.excludedPaths.filter((_, pathIndex) => pathIndex !== index);
						await plugin.updateSettings({ excludedPaths }, { rebuildIndex: true });
						rerender();
					});
				}),
		);
}

function scheduleExcludedPathUpdate(ctx: SectionContext, index: number, path: string): void {
	ctx.scheduleUpdate(`excluded-path-${index}`, async () => {
		const excludedPaths = ctx.plugin.settings.excludedPaths.map((p, pIndex) =>
			pIndex === index ? path : p,
		);
		await ctx.plugin.updateSettings({ excludedPaths }, { rebuildIndex: true });
		ctx.refreshOverview();
	});
}

function scheduleSourceRuleUpdate(ctx: SectionContext, index: number, patch: Partial<TaskSourceRule>): void {
	ctx.scheduleUpdate(`source-rule-${index}`, async () => {
		const sourceRules = ctx.plugin.settings.sourceRules.map((rule, ruleIndex) =>
			ruleIndex === index
				? {
					path: patch.path !== undefined ? patch.path : rule.path,
					category: patch.category !== undefined ? patch.category : rule.category,
				}
				: rule,
		);
		await ctx.plugin.updateSettings({ sourceRules }, { rebuildIndex: true });
		ctx.refreshOverview();
	});
}
