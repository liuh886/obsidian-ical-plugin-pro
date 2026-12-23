import type { SettingDefinitionItem } from "obsidian";
import {
	HOW_TO_PARSE_INTERNAL_LINKS,
	HOW_TO_PROCESS_MULTIPLE_DATES,
	INCLUDE_EVENTS_OR_TODOS,
	LINK_PLACEMENT,
	type Settings,
} from "../../Model/Settings";
import { parseGistUrlInput } from "../../Model/SettingsPortability";
import { attachSettingsBackupButtons } from "./AdvancedSection";
import { Notice, createDescriptionWithLink, type SectionContext } from "./SectionContext";
import { renderExcludedPathsContent, renderSourceRulesContent } from "./SourceRulesSection";

export interface BuildSettingDefinitionsOptions {
	ctx: SectionContext;
	mountOverview: (containerEl: HTMLElement) => () => void;
	onGistUrlFilled: () => void;
}

export function buildSettingDefinitions(options: BuildSettingDefinitionsOptions): SettingDefinitionItem<keyof Settings>[] {
	const { ctx, mountOverview, onGistUrlFilled } = options;
	const { plugin, scheduleUpdate, runAsync, refreshOverview } = ctx;

	return [
		{
			type: "group",
			cls: "ical-pro-declarative-overview",
			items: [
				{
					name: "Sync overview",
					searchable: false,
					render: (setting) => {
						setting.settingEl.empty();
						setting.settingEl.addClass("ical-pro-render-slot");
						return mountOverview(setting.settingEl);
					},
				},
			],
		},
		{
			type: "group",
			heading: "Destinations",
			items: [
				{
					name: "Calendar filename",
					desc: "Shared filename used for both local export and hosted gist sync.",
					control: {
						type: "text",
						key: "filename",
						placeholder: "Calendar.ics",
					},
				},
				{
					name: "Local file",
					desc: "Save the generated .ics file inside your Obsidian vault.",
					control: {
						type: "toggle",
						key: "isSaveToFileEnabled",
					},
				},
				{
					name: "Vault folder",
					desc: "Relative folder inside the vault where the .ics file is saved.",
					visible: () => plugin.settings.isSaveToFileEnabled,
					control: {
						type: "folder",
						key: "savePath",
						placeholder: "/",
						includeRoot: true,
					},
				},
				{
					name: "Hosted gist",
					desc: "Publish to a private GitHub gist for cross-device subscriptions.",
					control: {
						type: "toggle",
						key: "isSaveToGistEnabled",
					},
				},
				{
					name: "GitHub username",
					desc: "Used to construct the raw subscription link.",
					visible: () => plugin.settings.isSaveToGistEnabled,
					control: {
						type: "text",
						key: "githubUsername",
					},
				},
				{
					name: "Gist ID",
					desc: createDescriptionWithLink(
						"Identifier or full gist URL (auto-fills username and filename). ",
						"Open gist",
						"https://gist.github.com/",
					),
					visible: () => plugin.settings.isSaveToGistEnabled,
					render: (setting) => {
						setting.addText((text) => {
							text
								.setPlaceholder("Paste gist ID or full gist URL")
								.setValue(plugin.settings.githubGistId)
								.onChange((value) => {
									scheduleUpdate("githubGistId", async () => {
										const parsed = parseGistUrlInput(value);
										if (parsed) {
											const patch: Partial<Settings> = { githubGistId: parsed.gistId };
											text.setValue(parsed.gistId);
											if (parsed.username) patch.githubUsername = parsed.username;
											if (parsed.filename) patch.filename = parsed.filename;
											await plugin.updateSettings(patch);
											refreshOverview();
											onGistUrlFilled();
											new Notice("Filled gist details from URL.");
											return;
										}
										await plugin.updateSettings({ githubGistId: value.trim() });
										refreshOverview();
									});
								});
						});
					},
				},
				{
					name: "Personal access token",
					desc: createDescriptionWithLink(
						"Stored locally in plaintext plugin data. Only the gist scope is needed. ",
						"Create token",
						"https://docs.github.com/en/github/authenticating-to-github/keeping-your-account-and-data-secure/creating-a-personal-access-token",
					),
					visible: () => plugin.settings.isSaveToGistEnabled,
					render: (setting) => {
						setting.addText((text) => {
							text
								.setPlaceholder("Paste access token")
								.setValue(plugin.settings.githubPersonalAccessToken)
								.onChange((value) => {
									scheduleUpdate("githubPersonalAccessToken", async () => {
										await plugin.updateSettings({ githubPersonalAccessToken: value.trim() });
										refreshOverview();
									});
								}).inputEl.setAttribute("type", "password");
						});
					},
				},
				{
					name: "Validate gist access",
					desc: "Verify the token and gist identifier are reachable.",
					visible: () => plugin.settings.isSaveToGistEnabled,
					render: (setting) => {
						setting.addButton((button) => {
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
							});
						});
					},
				},
			],
		},
		{
			type: "group",
			heading: "Scope and discovery",
			items: [
				{
					name: "Source rules",
					desc: "Folders to scan and optional calendar categories.",
					render: (setting) => {
						setting.settingEl.empty();
						setting.settingEl.addClass("ical-pro-render-slot");
						renderSourceRulesContent(ctx, setting.settingEl);
					},
				},
				{
					name: "Excluded paths",
					desc: "Folders or files ignored during indexing.",
					render: (setting) => {
						setting.settingEl.empty();
						setting.settingEl.addClass("ical-pro-render-slot");
						renderExcludedPathsContent(ctx, setting.settingEl);
					},
				},
			],
		},
		{
			type: "group",
			heading: "Scheduling and alarms",
			items: [
				{
					name: "Time-block logic (day planner)",
					desc: "Treat daily note headings as dates and task times as event start times.",
					control: {
						type: "toggle",
						key: "isDayPlannerPluginFormatEnabled",
					},
				},
				{
					name: "Sync strategy",
					desc: "Choose whether tasks become events, to-dos, or both.",
					control: {
						type: "dropdown",
						key: "includeEventsOrTodos",
						options: INCLUDE_EVENTS_OR_TODOS,
					},
				},
				{
					name: "Show dated tasks as all-day events",
					desc: "Export date-only tasks as all-day events instead of to-dos. Helpful when subscribing from calendars that hide to-do items.",
					control: {
						type: "toggle",
						key: "datedTasksAsAllDayEvents",
					},
				},
				{
					name: "Multiple date handling",
					desc: "How to handle tasks that contain multiple start, scheduled, or due dates.",
					control: {
						type: "dropdown",
						key: "howToProcessMultipleDates",
						options: HOW_TO_PROCESS_MULTIPLE_DATES,
					},
				},
				{
					name: "Default event duration",
					desc: "Length used for timed events without an explicit end time.",
					control: {
						type: "slider",
						key: "defaultEventDurationMinutes",
						min: 5,
						max: 240,
						step: 5,
						displayFormat: (value) => `${value} min`,
					},
				},
				{
					name: "Enable native notifications",
					desc: "Include display reminders in your calendar app using the default offset below.",
					control: {
						type: "toggle",
						key: "enableAlarms",
					},
				},
				{
					name: "Default alarm offset",
					desc: "Minutes before a task or event to trigger the reminder.",
					visible: () => plugin.settings.enableAlarms,
					control: {
						type: "slider",
						key: "defaultAlarmOffset",
						min: 5,
						max: 180,
						step: 5,
						displayFormat: (value) => `${value} min`,
					},
				},
			],
		},
		{
			type: "group",
			heading: "Content and filters",
			items: [
				{
					name: "Respect tasks global filter",
					desc: "Only treat checkboxes as tasks if they contain one of these tags. Matches the Obsidian tasks plugin global filter.",
					control: {
						type: "toggle",
						key: "respectGlobalTaskFilter",
					},
				},
				{
					name: "Global filter tags",
					desc: "Required tags when the global filter is enabled.",
					visible: () => plugin.settings.respectGlobalTaskFilter,
					control: {
						type: "text",
						key: "globalTaskFilterTags",
						placeholder: "Example: #task",
					},
				},
				{
					name: "Category inclusion filter",
					desc: "Only export tasks in these categories.",
					control: {
						type: "toggle",
						key: "isIncludeCategoriesEnabled",
					},
				},
				{
					name: "Included categories",
					desc: "Separate multiple values with spaces (e.g. Work travel/asia).",
					visible: () => plugin.settings.isIncludeCategoriesEnabled,
					control: {
						type: "text",
						key: "includeCategories",
						placeholder: "Work travel/asia",
					},
				},
				{
					name: "Category exclusion filter",
					desc: "Hide tasks whose derived categories match these values.",
					control: {
						type: "toggle",
						key: "isExcludeCategoriesEnabled",
					},
				},
				{
					name: "Excluded categories",
					desc: "Separate multiple values with spaces (e.g. Personal archive).",
					visible: () => plugin.settings.isExcludeCategoriesEnabled,
					control: {
						type: "text",
						key: "excludeCategories",
						placeholder: "Personal archive",
					},
				},
				{
					name: "Tag inclusion filter",
					desc: "Only sync tasks with one of these tags.",
					control: {
						type: "toggle",
						key: "isIncludeTasksWithTags",
					},
				},
				{
					name: "Included tags",
					desc: "Use # prefixes separated by spaces, such as #work #sync.",
					visible: () => plugin.settings.isIncludeTasksWithTags,
					control: {
						type: "text",
						key: "includeTasksWithTags",
						placeholder: "Example: #work #sync",
					},
				},
				{
					name: "Tag exclusion filter",
					desc: "Skip tasks with any of these tags.",
					control: {
						type: "toggle",
						key: "isExcludeTasksWithTags",
					},
				},
				{
					name: "Excluded tags",
					desc: "Use # prefixes separated by spaces, such as #private #draft.",
					visible: () => plugin.settings.isExcludeTasksWithTags,
					control: {
						type: "text",
						key: "excludeTasksWithTags",
						placeholder: "Example: #private",
					},
				},
				{
					name: "Ignore completed",
					desc: "Do not sync tasks that are already marked as done.",
					control: {
						type: "toggle",
						key: "ignoreCompletedTasks",
					},
				},
			],
		},
		{
			type: "group",
			heading: "Advanced and diagnostics",
			items: [
				{
					name: "Summary formatting",
					desc: "How [[wikilinks]] in task text appear in the calendar summary. Keep: use explicit display name if set. Prefer: always use note title. Remove: strip links, keep text only.",
					control: {
						type: "dropdown",
						key: "howToParseInternalLinks",
						options: HOW_TO_PARSE_INTERNAL_LINKS,
					},
				},
				{
					name: "Obsidian link placement",
					desc: "Where to place the app callback link in calendar entries.",
					control: {
						type: "dropdown",
						key: "linkPlacement",
						options: LINK_PLACEMENT,
					},
				},
				{
					name: "Auto-sync",
					desc: "Automatically regenerate and sync the calendar on a schedule.",
					control: {
						type: "toggle",
						key: "isPeriodicSaveEnabled",
					},
				},
				{
					name: "Auto-sync interval",
					desc: "Frequency at which the calendar is regenerated and synced automatically.",
					visible: () => plugin.settings.isPeriodicSaveEnabled,
					control: {
						type: "slider",
						key: "periodicSaveInterval",
						min: 5,
						max: 120,
						step: 5,
						displayFormat: (value) => `${value} min`,
					},
				},
				{
					name: "Dateless tasks as todos",
					desc: "In todo-only mode, export only dateless tasks as to-do items. Turn off to include dated tasks too. Ignored in events-and-todos mode.",
					control: {
						type: "toggle",
						key: "isOnlyTasksWithoutDatesAreTodos",
					},
				},
				{
					name: "Ignore old tasks",
					desc: "Skip tasks whose dates are older than the threshold below.",
					control: {
						type: "toggle",
						key: "ignoreOldTasks",
					},
				},
				{
					name: "Old task threshold",
					desc: "Skip tasks older than this many days.",
					visible: () => plugin.settings.ignoreOldTasks,
					control: {
						type: "slider",
						key: "oldTaskInDays",
						min: 7,
						max: 730,
						step: 1,
						displayFormat: (value) => `${value} days`,
					},
				},
				{
					name: "Debug mode",
					desc: "Enable verbose logging in the developer console.",
					control: {
						type: "toggle",
						key: "isDebug",
					},
				},
				{
					name: "Settings backup",
					desc: "Normal plugin updates preserve settings; uninstalling removes plugin data. Exports exclude your personal access token.",
					render: (setting) => {
						attachSettingsBackupButtons(ctx, setting);
					},
				},
			],
		},
		{
			type: "group",
			heading: "Support the project",
			items: [
				{
					name: "Support development",
					searchable: false,
					render: (setting) => {
						setting.settingEl.empty();
						setting.settingEl.addClass("ical-pro-render-slot");
						const supportDiv = setting.settingEl.createDiv({ cls: "ical-pro-support" });
						supportDiv.createEl("p", {
							text: "If this plugin helps you stay organized, consider supporting its development.",
							cls: "setting-item-description",
						});
						const kofiLink = supportDiv.createEl("a", { href: "https://ko-fi.com/F1F7WYJ6B" });
						kofiLink.createEl("img", {
							attr: {
								src: "https://ko-fi.com/img/githubbutton_sm.svg",
								alt: "ko-fi",
							},
							cls: "ical-pro-kofi-img",
						});
					},
				},
			],
		},
	];
}
