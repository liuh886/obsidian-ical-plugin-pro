import type { SectionContext } from "./SectionContext";
import { Setting } from "./SectionContext";

export function renderFilteringSettings(ctx: SectionContext, containerEl: HTMLElement): void {
	const { plugin, scheduleUpdate, runAsync, addSection, refreshOverview } = ctx;
	const activeFilters = [
		plugin.settings.respectGlobalTaskFilter,
		plugin.settings.isIncludeCategoriesEnabled,
		plugin.settings.isExcludeCategoriesEnabled,
		plugin.settings.isIncludeTasksWithTags,
		plugin.settings.isExcludeTasksWithTags,
		plugin.settings.ignoreCompletedTasks,
	].filter(Boolean).length;
	const badge = activeFilters > 0 ? `${activeFilters} active` : "Off";
	const sectionEl = addSection(containerEl, "filtering", "filter", "Content and filters", false, badge);

	const body = sectionEl.createDiv({ cls: "ical-pro-section-body" });

	const globalFilter = new Setting(body)
		.setName("Respect tasks global filter")
		.setDesc("Only treat checkboxes as tasks if they contain one of these tags. Matches the Obsidian tasks plugin global filter.")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.respectGlobalTaskFilter).onChange((value) => {
				runAsync(async () => {
					await plugin.updateSettings({ respectGlobalTaskFilter: value }, { rebuildIndex: true });
					refreshOverview();
				});
				globalFilter.settingEl.classList.toggle("is-off", !value);
			}),
		)
		.addText((text) =>
			text.setPlaceholder("Example: #task").setValue(plugin.settings.globalTaskFilterTags).onChange((value) => {
				scheduleUpdate("globalTaskFilterTags", async () => {
					await plugin.updateSettings(
						{ globalTaskFilterTags: value || "#task" },
						{ rebuildIndex: true },
					);
					refreshOverview();
				});
			}),
		);
	if (!plugin.settings.respectGlobalTaskFilter) globalFilter.settingEl.classList.add("is-off");
	globalFilter.settingEl.classList.add("ical-filter-row");

	const catInclude = new Setting(body)
		.setName("Category inclusion filter")
		.setDesc("Only export tasks in these categories. Separate multiple values with spaces (e.g. Work travel/asia).")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.isIncludeCategoriesEnabled).onChange((value) => {
				runAsync(async () => {
					await plugin.updateSettings({ isIncludeCategoriesEnabled: value }, { rebuildIndex: true });
					refreshOverview();
				});
				catInclude.settingEl.classList.toggle("is-off", !value);
			}),
		)
		.addText((text) =>
			text.setPlaceholder("Work travel/asia").setValue(plugin.settings.includeCategories).onChange((value) => {
				scheduleUpdate("includeCategories", async () => {
					await plugin.updateSettings(
						{ includeCategories: value },
						{ rebuildIndex: true },
					);
					refreshOverview();
				});
			}),
		);
	if (!plugin.settings.isIncludeCategoriesEnabled) catInclude.settingEl.classList.add("is-off");
	catInclude.settingEl.classList.add("ical-filter-row");

	const catExclude = new Setting(body)
		.setName("Category exclusion filter")
		.setDesc("Hide tasks whose derived categories match these values. Separate with spaces (e.g. Personal archive).")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.isExcludeCategoriesEnabled).onChange((value) => {
				runAsync(async () => {
					await plugin.updateSettings({ isExcludeCategoriesEnabled: value }, { rebuildIndex: true });
					refreshOverview();
				});
				catExclude.settingEl.classList.toggle("is-off", !value);
			}),
		)
		.addText((text) =>
			text.setPlaceholder("Personal archive").setValue(plugin.settings.excludeCategories).onChange((value) => {
				scheduleUpdate("excludeCategories", async () => {
					await plugin.updateSettings(
						{ excludeCategories: value },
						{ rebuildIndex: true },
					);
					refreshOverview();
				});
			}),
		);
	if (!plugin.settings.isExcludeCategoriesEnabled) catExclude.settingEl.classList.add("is-off");
	catExclude.settingEl.classList.add("ical-filter-row");

	const tagInclude = new Setting(body)
		.setName("Tag inclusion filter")
		.setDesc("Only sync tasks with one of these tags. Use # prefixes separated by spaces, such as #work #sync.")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.isIncludeTasksWithTags).onChange((value) => {
				runAsync(async () => {
					await plugin.updateSettings(
						{ isIncludeTasksWithTags: value },
						{ rebuildIndex: true },
					);
					refreshOverview();
				});
				tagInclude.settingEl.classList.toggle("is-off", !value);
			}),
		)
		.addText((text) =>
			text.setPlaceholder("Example: #work #sync").setValue(plugin.settings.includeTasksWithTags).onChange((value) => {
				scheduleUpdate("includeTasksWithTags", async () => {
					await plugin.updateSettings(
						{ includeTasksWithTags: value },
						{ rebuildIndex: true },
					);
					refreshOverview();
				});
			}),
		);
	if (!plugin.settings.isIncludeTasksWithTags) tagInclude.settingEl.classList.add("is-off");
	tagInclude.settingEl.classList.add("ical-filter-row");

	const tagExclude = new Setting(body)
		.setName("Tag exclusion filter")
		.setDesc("Skip tasks with any of these tags. Use # prefixes separated by spaces, such as #private #draft.")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.isExcludeTasksWithTags).onChange((value) => {
				runAsync(async () => {
					await plugin.updateSettings(
						{ isExcludeTasksWithTags: value },
						{ rebuildIndex: true },
					);
					refreshOverview();
				});
				tagExclude.settingEl.classList.toggle("is-off", !value);
			}),
		)
		.addText((text) =>
			text.setPlaceholder("Example: #private").setValue(plugin.settings.excludeTasksWithTags).onChange((value) => {
				scheduleUpdate("excludeTasksWithTags", async () => {
					await plugin.updateSettings(
						{ excludeTasksWithTags: value },
						{ rebuildIndex: true },
					);
					refreshOverview();
				});
			}),
		);
	if (!plugin.settings.isExcludeTasksWithTags) tagExclude.settingEl.classList.add("is-off");
	tagExclude.settingEl.classList.add("ical-filter-row");

	new Setting(body)
		.setName("Ignore completed")
		.setDesc("Do not sync tasks that are already marked as done.")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.ignoreCompletedTasks).onChange((value) => {
				runAsync(async () => {
					await plugin.updateSettings({ ignoreCompletedTasks: value }, { rebuildIndex: true });
					refreshOverview();
				});
			}),
		);
}
