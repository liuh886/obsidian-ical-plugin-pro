import { TFile, Vault } from "obsidian";
import { Settings, TaskSourceRule } from "../Model/Settings";
import { HeadingsHelper } from "../Service/HeadingsHelper";
import { TaskFinder } from "../Service/TaskFinder";
import { TaskIndex } from "../Service/TaskIndex";
import { logger } from "../Service/Logger";
import { TaskIdentityService, TaskIdentityState } from "./TaskIdentityService";
import { ReasonCount, TaskFilterPolicy } from "./TaskFilterPolicy";
import { Task } from "../Model/Task";

export interface TaskIndexStats {
	discoveredTaskCount: number;
	filteredTaskCount: number;
	exportedTaskCount: number;
	filteredReasons: ReasonCount[];
}

const INDEX_REBUILD_SETTINGS: Array<keyof Settings> = [
	"sourceRules",
	"excludedPaths",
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
	"ignoreOldTasks",
	"oldTaskInDays",
	"howToParseInternalLinks",
];

export class TaskIndexingService {
	private readonly fileStats = new Map<string, TaskIndexStats>();
	private readonly generations = new Map<string, number>();
	private revision = 0;

	constructor(
		private readonly vault: Vault,
		private readonly taskIndex: TaskIndex,
		private readonly taskFinder: TaskFinder,
		private readonly taskIdentityService: TaskIdentityService,
		private readonly taskFilterPolicy = new TaskFilterPolicy(),
	) {}

	public async rebuild(settings: Settings): Promise<void> {
		logger().log("Rebuilding task index...");
		const revision = this.revision;
		const matchingFiles = this.vault
			.getMarkdownFiles()
			.filter((file) => this.getSourceRuleForFile(file.path, settings) !== null);
		const staged = new Map<string, { tasks: Task[]; stats: TaskIndexStats }>();
		const concurrency = 8;
		for (let i = 0; i < matchingFiles.length; i += concurrency) {
			const batch = matchingFiles.slice(i, i + concurrency);
			const results = await Promise.all(
				batch.map(async (file) => ({
					path: file.path,
					snapshot: await this.readSnapshot(file, file.path, settings),
				})),
			);
			for (const entry of results) {
				if (entry.snapshot) staged.set(entry.path, entry.snapshot);
			}
		}
		if (revision !== this.revision) throw new Error("Sources changed during index rebuild; retry required");
		// Publish one complete generation only after every source has been read successfully.
		for (const path of this.fileStats.keys()) if (!staged.has(path)) this.taskIdentityService.removeFile(path);
		this.taskIndex.clear();
		this.fileStats.clear();
		for (const [path, snapshot] of staged) this.commitSnapshot(path, snapshot);
	}

	public async indexFile(file: TFile, settings: Settings): Promise<void> {
		const path = file.path;
		const generation = this.invalidateFile(path);
		try {
			const snapshot = await this.readSnapshot(file, path, settings);
			if (file.path !== path || this.generations.get(path) !== generation) return;
			if (snapshot) this.commitSnapshot(path, snapshot);
			else { this.taskIndex.removeFile(path); this.fileStats.delete(path); }
		} catch (error) {
			if (file.path !== path || this.generations.get(path) !== generation) return;
			throw error;
		}
	}

	public invalidateFile(path: string): number {
		const generation = (this.generations.get(path) ?? 0) + 1;
		this.generations.set(path, generation);
		this.revision++;
		return generation;
	}

	private async readSnapshot(file: TFile, path: string, settings: Settings): Promise<{ tasks: Task[]; stats: TaskIndexStats } | null> {
		const sourceRule = this.getSourceRuleForFile(path, settings);
		if (!sourceRule) {
			return null;
		}
		const content = this.vault.read ? await this.vault.read(file) : await this.vault.cachedRead(file);
		const parsedContent = this.maskFencedBlocks(content);
		const listItems = this.buildFallbackListItems(parsedContent);
		const headings = this.buildFallbackHeadings(parsedContent);
		const snapshotFile = { path, basename: path.split("/").pop()?.replace(/\.md$/i, ""), vault: file.vault } as TFile;
		const tasks = await this.taskFinder.findTasks(snapshotFile, listItems, headings, settings, content);
		const categories = this.getCategoriesForFile(path, sourceRule);
		tasks.forEach((task) => task.setCategories([...new Set([...task.getCategories(), ...categories])]));
		const filterReport = this.taskFilterPolicy.applyWithReport(tasks, settings);
		const filteredTasks = filterReport.tasks;
		return { tasks: filteredTasks, stats: {
			discoveredTaskCount: tasks.length,
			filteredTaskCount: Math.max(tasks.length - filteredTasks.length, 0),
			exportedTaskCount: filteredTasks.length,
			filteredReasons: filterReport.reasons,
		} };
	}

	private commitSnapshot(path: string, snapshot: { tasks: Task[]; stats: TaskIndexStats }): void {
		this.taskIdentityService.assign(path, snapshot.tasks);
		this.fileStats.set(path, snapshot.stats);
		this.taskIndex.setTasks(path, snapshot.tasks);
	}

	public removeFile(path: string): void {
		this.invalidateFile(path);
		this.taskIndex.removeFile(path);
		this.fileStats.delete(path);
		this.taskIdentityService.removeFile(path);
	}

	public getAllTasks(): ReturnType<TaskIndex["getAllTasks"]> {
		return this.taskIndex.getAllTasks();
	}

	public getTaskIdentityState(): TaskIdentityState {
		return this.taskIdentityService.getState();
	}

	public getIndexStats(): TaskIndexStats {
		const reasonCounts = new Map<string, number>();
		const totals = [...this.fileStats.values()].reduce<TaskIndexStats>((acc, stats) => {
			stats.filteredReasons.forEach(({ reason, count }) => {
				reasonCounts.set(reason, (reasonCounts.get(reason) ?? 0) + count);
			});

			return {
				discoveredTaskCount: acc.discoveredTaskCount + stats.discoveredTaskCount,
				filteredTaskCount: acc.filteredTaskCount + stats.filteredTaskCount,
				exportedTaskCount: acc.exportedTaskCount + stats.exportedTaskCount,
				filteredReasons: [],
			};
		}, {
			discoveredTaskCount: 0,
			filteredTaskCount: 0,
			exportedTaskCount: 0,
			filteredReasons: [],
		});

		return {
			...totals,
			filteredReasons: [...reasonCounts.entries()].map(([reason, count]) => ({ reason, count })),
		};
	}

	public async renameFile(file: TFile, oldPath: string, settings: Settings): Promise<void> {
		this.invalidateFile(oldPath);
		this.taskIndex.removeFile(oldPath);
		this.fileStats.delete(oldPath);
		this.taskIdentityService.renameFile(oldPath, file.path);
		await this.indexFile(file, settings);
	}

	private maskFencedBlocks(content: string): string {
		let fence: string | null = null;
		let length = 0;
		let frontmatter = false;
		return content.split(/\r?\n/).map((line, index) => {
			if (index === 0 && line.replace(/^\uFEFF/, "").trim() === "---") { frontmatter = true; return ""; }
			if (frontmatter) { if (/^(?:---|\.\.\.)\s*$/.test(line)) frontmatter = false; return ""; }
			const match = line.replace(/^\s*(?:>\s*)+/, "").match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
			if (match) {
				if (!fence) { fence = match[1][0]; length = match[1].length; }
				else if (match[1][0] === fence && match[1].length >= length && !match[2].trim()) fence = null;
				return "";
			}
			return fence ? "" : line;
		}).join("\n");
	}

	public async handleSettingsChange(previous: Settings, next: Settings): Promise<void> {
		if (!INDEX_REBUILD_SETTINGS.some((key) => previous[key] !== next[key])) {
			return;
		}

		await this.rebuild(next);
	}

	private buildFallbackListItems(content: string) {
		return content
			.split(/\r?\n/)
			.map((line, index) => ({ line, index }))
			.filter(({ line }) => /^\s*(?:>\s*)*[*+-]\s*\[.?]\s*/.test(line))
			.map(({ index }) => ({ position: { start: { line: index } } }));
	}

	private buildFallbackHeadings(content: string): HeadingsHelper | null {
		const headings = content
			.split(/\r?\n/)
			.map((line, index) => ({ line, index }))
			.filter(({ line }) => /^\s{0,3}#{1,6}\s+/.test(line))
			.map(({ line, index }) => ({
				heading: line.replace(/^\s{0,3}#{1,6}\s+/, "").trim(),
				position: { start: { line: index } },
			}));

		return headings.length > 0 ? new HeadingsHelper(headings) : null;
	}

	private getSourceRuleForFile(filePath: string, settings: Settings): TaskSourceRule | null {
		if (settings.excludedPaths.some((excludedPath) => this.isFileWithinRootPath(filePath, excludedPath))) {
			return null;
		}

		const rules = settings.sourceRules;
		const matchingRules = rules.filter((rule) => this.isFileWithinRootPath(filePath, rule.path));
		if (matchingRules.length === 0) {
			return null;
		}

		return matchingRules.sort((left, right) => right.path.length - left.path.length)[0];
	}

	private isFileWithinRootPath(filePath: string, rootPath: string): boolean {
		if (rootPath === "/" || rootPath === "") {
			return true;
		}

		const normalizedRoot = rootPath.replace(/\/+$/, "");
		return filePath === normalizedRoot || filePath.startsWith(`${normalizedRoot}/`);
	}

	private getCategoriesForFile(filePath: string, sourceRule: TaskSourceRule): string[] {
		const categories = new Set<string>();
		if (sourceRule.category.trim().length > 0) {
			categories.add(sourceRule.category.trim());
		}

		const folderPath = filePath.includes("/") ? filePath.slice(0, filePath.lastIndexOf("/")) : "";
		if (folderPath) {
			categories.add(folderPath);
		}

		return [...categories];
	}
}
