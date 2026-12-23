import type { Settings } from "./Settings";

export const INDEX_REBUILD_KEYS: ReadonlySet<keyof Settings> = new Set<keyof Settings>([
	"howToParseInternalLinks",
	"ignoreOldTasks",
	"oldTaskInDays",
	"isDayPlannerPluginFormatEnabled",
	"respectGlobalTaskFilter",
	"globalTaskFilterTags",
	"isIncludeCategoriesEnabled",
	"includeCategories",
	"isExcludeCategoriesEnabled",
	"excludeCategories",
	"isIncludeTasksWithTags",
	"includeTasksWithTags",
	"isExcludeTasksWithTags",
	"excludeTasksWithTags",
	"ignoreCompletedTasks",
]);

export const RESCHEDULE_SYNC_KEYS: ReadonlySet<keyof Settings> = new Set<keyof Settings>([
	"isPeriodicSaveEnabled",
	"periodicSaveInterval",
]);

function normalizeVaultFolderPath(raw: string): string {
	const cleaned = raw.trim().replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/+|\/+$/g, "");
	return cleaned.length > 0 ? cleaned : "/";
}

export function normalizeControlSettingValue(key: keyof Settings, value: unknown): Partial<Settings> {
	if (key === "filename") {
		const trimmed = typeof value === "string" ? value.trim() : "";
		return { filename: trimmed || "obsidian.ics" };
	}

	if (key === "savePath") {
		return { savePath: normalizeVaultFolderPath(typeof value === "string" ? value : "") };
	}

	if (key === "githubUsername") {
		return { githubUsername: typeof value === "string" ? value.trim() : "" };
	}

	if (key === "githubGistId") {
		return { githubGistId: typeof value === "string" ? value.trim() : "" };
	}

	if (key === "githubPersonalAccessToken") {
		return { githubPersonalAccessToken: typeof value === "string" ? value.trim() : "" };
	}

	if (key === "globalTaskFilterTags") {
		const text = typeof value === "string" ? value : "";
		return { globalTaskFilterTags: text || "#task" };
	}

	return { [key]: value } as Partial<Settings>;
}
