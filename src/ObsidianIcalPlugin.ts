import { Notice, Plugin, TAbstractFile, TFile, requestUrl } from "obsidian";
import { CalendarSyncService } from "./Application/CalendarSyncService";
import { ConnectionValidationService } from "./Application/ConnectionValidationService";
import { DiagnosticsService } from "./Application/DiagnosticsService";
import { DestinationHealthService } from "./Application/DestinationHealthService";
import { PluginSettingsStore, SyncHistoryEntry } from "./Application/PluginSettingsStore";
import { SyncExecutionError } from "./Application/SyncExecutionError";
import { SyncAutomationService } from "./Application/SyncAutomationService";
import { SyncPreviewService } from "./Application/SyncPreviewService";
import { SyncReadinessService } from "./Application/SyncReadinessService";
import { TaskIdentityService } from "./Application/TaskIdentityService";
import { TaskIndexingService } from "./Application/TaskIndexingService";
import { FileClient } from "./Infrastructure/FileClient";
import { GistClient } from "./Infrastructure/GistClient";
import { logger } from "./Service/Logger";
import { DEFAULT_SETTINGS, Settings, migrateSettings, prepareSettingsForSave } from "./Model/Settings";
import { IcalService } from "./Service/IcalService";
import { TaskFinder } from "./Service/TaskFinder";
import { TaskIndex } from "./Service/TaskIndex";
import { SettingsTab } from "./UI/SettingsTab";
import { ErrorHelper } from "./Service/ErrorHelper";

type UpdateSettingsOptions = {
	rebuildIndex?: boolean;
	rescheduleSync?: boolean;
};

export default class ObsidianIcalPlugin extends Plugin {
	settings: Settings = DEFAULT_SETTINGS;
	lastSyncStatus = "Never synced";
	lastSyncTime = "-";
	lastSyncMessage = "";
	syncHistory: SyncHistoryEntry[] = [];
	private readonly pendingFileUpdates = new Map<string, TFile>();

	private readonly settingsStore = new PluginSettingsStore(this);
	private readonly syncReadinessService = new SyncReadinessService();
	private readonly destinationHealthService = new DestinationHealthService();
	private readonly connectionValidationService = new ConnectionValidationService(requestUrl);
	private readonly syncAutomationService = new SyncAutomationService(this.syncReadinessService);
	private readonly diagnosticsService = new DiagnosticsService();
	private readonly icalService = new IcalService();
	private readonly syncPreviewService = new SyncPreviewService(this.icalService);
	private readonly taskIndex = new TaskIndex();
	private taskIdentityService = new TaskIdentityService();
	private taskFinder!: TaskFinder;
	private taskIndexService!: TaskIndexingService;
	private syncService!: CalendarSyncService;
	private syncIntervalId: number | null = null;
	private fileUpdateFlushId: number | null = null;
	private settingsSaveId: number | null = null;
	private changeSyncId: number | null = null;
	private activeSync: Promise<void> | null = null;
	private syncAgain = false;
	private syncForce = false;
	private activeIndexFlush: Promise<void> | null = null;
	private fileFlushFailures = 0;
	private indexChanged = false;
	private indexReady = false;
	private activeRebuild: Promise<void> | null = null;
	private stopped = false;
	private startupRetryId: number | null = null;
	private startupFailures = 0;
	private readonly fileGenerations = new Map<string, number>();

	onunload(): void {
		this.stopped = true;
		if (this.startupRetryId !== null) window.clearTimeout(this.startupRetryId);
		if (this.changeSyncId !== null) window.clearTimeout(this.changeSyncId);
		if (this.fileUpdateFlushId !== null) window.clearTimeout(this.fileUpdateFlushId);
		if (this.settingsSaveId !== null) window.clearTimeout(this.settingsSaveId);
	}

	async onload() {
		await this.loadSettings();
		logger(this.settings.isDebug);
		logger().log("Loading iCal Pro");
		this.taskFinder = new TaskFinder(this.app.vault);
		this.taskIndexService = new TaskIndexingService(
			this.app.vault,
			this.taskIndex,
			this.taskFinder,
			this.taskIdentityService,
		);
		this.syncService = new CalendarSyncService(this.icalService, [
			new FileClient(this.app.vault),
			new GistClient(),
		]);

		this.registerVaultEvents();
		this.registerUi();
		this.registerCommands();

		// Postpone heavy operations until Obsidian is fully loaded
		this.app.workspace.onLayoutReady(() => {
			if (this.stopped) return;
			this.runAsync(async () => {
				this.syncIntervalId = this.syncAutomationService.configurePeriodicSync(
					this.settings,
					() => this.saveCalendar(),
					(intervalId) => this.registerInterval(intervalId),
					this.syncIntervalId,
				);

				await this.initializeStartup();
			});
		});
	}

	public async updateSettings(patch: Partial<Settings>, options: UpdateSettingsOptions = {}): Promise<void> {
		const previousSettings = { ...this.settings };
		Object.assign(this.settings, patch);
		await this.saveSettings();

		if (options.rebuildIndex) {
			await this.rebuildIndex();
		} else {
			await this.taskIndexService.handleSettingsChange(previousSettings, this.settings);
		}

		if (options.rescheduleSync) {
			this.syncIntervalId = this.syncAutomationService.configurePeriodicSync(
				this.settings,
				() => this.saveCalendar(),
				(intervalId) => this.registerInterval(intervalId),
				this.syncIntervalId,
			);
		}
	}

	public async replaceSettings(nextSettings: Settings): Promise<void> {
		this.settings = prepareSettingsForSave(nextSettings);
		await this.saveSettings();
		await this.rebuildIndex();
		this.syncIntervalId = this.syncAutomationService.configurePeriodicSync(
			this.settings,
			() => this.saveCalendar(),
			(intervalId) => this.registerInterval(intervalId),
			this.syncIntervalId,
		);
	}

	public async rebuildIndex(): Promise<void> {
		if (this.activeRebuild) return this.activeRebuild;
		this.indexReady = false;
		this.activeRebuild = (async () => {
			if (this.activeIndexFlush) await this.activeIndexFlush;
			if (this.stopped) return;
			await this.taskIndexService.rebuild(this.settings);
			if (this.stopped) return;
			this.indexReady = true;
			await this.saveSettings();
		})();
		try { await this.activeRebuild; } finally { this.activeRebuild = null; }
	}

	private async initializeStartup(): Promise<void> {
		try {
			await this.rebuildIndex();
			if (this.stopped) return;
			this.startupFailures = 0;
			await this.syncAutomationService.runStartupSyncIfReady(this.settings, () => this.saveCalendar());
		} catch (error) {
			this.lastSyncStatus = "Failed";
			this.lastSyncMessage = `Index rebuild failed; automatic retry pending: ${ErrorHelper.get(error)}`;
			if (!this.stopped && ++this.startupFailures <= 3) {
				this.startupRetryId = window.setTimeout(() => {
					this.startupRetryId = null;
					this.runAsync(() => this.initializeStartup());
				}, 1000 * this.startupFailures);
			}
			logger().error(this.lastSyncMessage);
		}
	}

	public updateFileInIndex(file: TAbstractFile): void {
		if (this.stopped || !(file instanceof TFile)) return;
		this.invalidatePendingFile(file.path);
		this.taskIndexService.invalidateFile(file.path);
		this.fileFlushFailures = 0;
		this.pendingFileUpdates.set(file.path, file);
		this.schedulePendingFileIndexFlush();
	}

	public removeFileFromIndex(file: TAbstractFile): void {
		if (this.stopped) return;
		if (file instanceof TFile) {
			this.invalidatePendingFile(file.path);
			const before = this.indexFingerprint();
			this.pendingFileUpdates.delete(file.path);
			this.taskIndexService.removeFile(file.path);
			this.scheduleSettingsSave();
			if (before !== this.indexFingerprint()) this.scheduleChangeSync();
		}
	}

	public async renameFileInIndex(file: TAbstractFile, oldPath: string): Promise<void> {
		if (this.stopped || !(file instanceof TFile)) return;
		this.invalidatePendingFile(oldPath);
		this.invalidatePendingFile(file.path);
		const before = this.indexFingerprint();
		this.pendingFileUpdates.delete(oldPath);
		this.pendingFileUpdates.delete(file.path);
		await this.taskIndexService.renameFile(file, oldPath, this.settings);
		this.scheduleSettingsSave();
		if (before !== this.indexFingerprint()) this.scheduleChangeSync();
	}

	public async saveCalendar(options: { force?: boolean } = {}): Promise<void> {
		if (this.stopped) return;
		if (this.changeSyncId !== null) {
			window.clearTimeout(this.changeSyncId);
			this.changeSyncId = null;
		}
		if (options.force) {
			this.syncForce = true;
		}
		if (this.activeSync) {
			this.syncAgain = true;
			return this.activeSync;
		}
		this.activeSync = (async () => {
			do {
				const force = this.syncForce;
				this.syncAgain = false;
				this.syncForce = false;
				await this.performCalendarSync(force);
			} while (this.syncAgain);
		})();
		try { await this.activeSync; } finally { this.activeSync = null; }
	}

	private async performCalendarSync(force = false): Promise<void> {
		const timestamp = new Date();
		try {
			if (!this.indexReady || this.activeRebuild) await this.rebuildIndex();
			if (this.stopped) return;
			await this.flushPendingFileUpdates();
			if (this.stopped) return;
			if (this.changeSyncId !== null) {
				window.clearTimeout(this.changeSyncId);
				this.changeSyncId = null;
			}
			const readiness = this.syncReadinessService.evaluate(this.settings);
			if (!readiness.ready) {
				throw new Error(readiness.issues.join(" "));
			}

			const result = await this.syncService.sync(
				this.taskIndexService.getAllTasks(),
				this.taskIndexService.getIndexStats(),
				this.settings,
				{ force },
			);
			const skippedCount = result.skippedDestinations?.length ?? 0;
			const allSkipped = skippedCount > 0 && skippedCount === result.destinations.length;
			this.lastSyncStatus = "Success";
			this.lastSyncTime = timestamp.toLocaleTimeString();
			this.lastSyncMessage = allSkipped
				? `No changes (${result.preview.exportedTaskCount} tasks already up to date)`
				: `Synced ${result.preview.exportedTaskCount} tasks to ${result.destinations.join(", ")}`;
			this.recordSyncHistory({
				status: "success",
				timestamp: timestamp.toISOString(),
				message: this.lastSyncMessage,
				destinationResults: result.destinationResults,
			});
		} catch (error: unknown) {
			this.lastSyncTime = timestamp.toLocaleTimeString();
			if (error instanceof SyncExecutionError) {
				const hasSuccess = error.result.destinationResults.some((entry) => entry.status === "success");
				this.lastSyncStatus = hasSuccess ? "Partial" : "Failed";
				this.lastSyncMessage = error.result.destinationResults
					.map((entry) => `${entry.name}: ${entry.status}${entry.message ? ` (${entry.message})` : ""}`)
					.join("; ");
				this.recordSyncHistory({
					status: hasSuccess ? "partial" : "failed",
					timestamp: timestamp.toISOString(),
					message: this.lastSyncMessage,
					destinationResults: error.result.destinationResults,
				});
			} else {
				this.lastSyncStatus = "Failed";
				this.lastSyncMessage = ErrorHelper.get(error);
				this.recordSyncHistory({
					status: "failed",
					timestamp: timestamp.toISOString(),
					message: this.lastSyncMessage,
					destinationResults: [],
				});
			}
			logger().error(`iCal Pro: sync error details: ${ErrorHelper.get(error)}`);
			throw error;
		} finally {
			await this.saveSettings();
		}
	}

	public async validateConnection(): Promise<{ success: boolean; message: string }> {

		return await this.connectionValidationService.validateGist(this.settings);
	}

	public getSyncReadiness() {
		return this.syncReadinessService.evaluate(this.settings);
	}

	public getRecommendedNextStep(): string {
		const report = this.destinationHealthService.evaluate(this.settings);
		return report.recommendedNextStep;
	}

	public getSyncPreview() {
		return this.syncPreviewService.build(
			this.taskIndexService.getAllTasks(),
			this.taskIndexService.getIndexStats(),
			this.settings,
		);
	}

	public getDiagnosticsBundle(): string {
		return this.diagnosticsService.build({
			settings: this.settings,
			readiness: this.getSyncReadiness(),
			preview: this.getSyncPreview(),
			recentSyncResults: this.syncHistory,
		});
	}

	private registerVaultEvents(): void {
		this.registerEvent(this.app.vault.on("modify", (file) => this.updateFileInIndex(file)));
		this.registerEvent(this.app.vault.on("delete", (file) => this.removeFileFromIndex(file)));
		this.registerEvent(this.app.vault.on("rename", (file, oldPath) => void this.renameFileInIndex(file, oldPath)));
		this.registerEvent(this.app.vault.on("create", (file) => this.updateFileInIndex(file)));
		this.registerEvent(this.app.metadataCache.on("changed", (file) => this.updateFileInIndex(file)));
	}

	private registerUi(): void {
		this.addRibbonIcon("calendar-with-checkmark", "Sync now", () => {
			this.runAsync(() => this.runSyncWithNotice("Starting sync...", "Sync completed."));
		});

		this.addSettingTab(new SettingsTab(this.app, this));
	}

	private registerCommands(): void {
		this.addCommand({
			id: "save-calendar",
			name: "Save and sync calendar",
			callback: () => {
				this.runAsync(() => this.runSyncWithNotice("iCal Pro: syncing...", "iCal Pro: sync done."));
			},
		});

		this.addCommand({
			id: "open-gist-url",
			name: "Open link in browser",
			callback: () => {
				const { githubUsername, githubGistId } = this.settings;
				if (!githubUsername || !githubGistId) {
					new Notice("GitHub sync not fully configured.");
					return;
				}

				window.open(`https://gist.github.com/${githubUsername}/${githubGistId}`, "_blank");
			},
		});
	}

	private async runSyncWithNotice(startMessage: string, successMessage: string): Promise<void> {
		new Notice(startMessage);
		try {
			await this.saveCalendar({ force: true });
			new Notice(successMessage);
		} catch {
			new Notice(`iCal Pro: sync failed. ${this.lastSyncMessage}`);
		}
	}

	private runAsync(task: () => Promise<void>): void {
		void task().catch((error) => logger().error(`iCal Pro: ${ErrorHelper.get(error)}`));
	}

	private indexFingerprint(): string {
		return JSON.stringify(this.taskIndexService.getAllTasks().map((task) => [task.sourceKey, task.body]));
	}

	private scheduleChangeSync(): void {
		if (this.stopped || !this.settings.isPeriodicSaveEnabled || !this.syncReadinessService.evaluate(this.settings).ready) return;
		if (this.changeSyncId !== null) window.clearTimeout(this.changeSyncId);
		this.changeSyncId = window.setTimeout(() => {
			this.changeSyncId = null;
			this.runAsync(() => this.saveCalendar());
		}, 1200);
	}

	private schedulePendingFileIndexFlush(delay = 250): void {
		if (this.stopped) return;
		if (this.fileUpdateFlushId !== null) {
			window.clearTimeout(this.fileUpdateFlushId);
		}

		this.fileUpdateFlushId = window.setTimeout(() => {
			this.fileUpdateFlushId = null;
			this.runAsync(() => this.flushPendingFileUpdates());
		}, delay);
	}

	private async flushPendingFileUpdates(): Promise<void> {
		if (this.fileUpdateFlushId !== null) {
			window.clearTimeout(this.fileUpdateFlushId);
			this.fileUpdateFlushId = null;
		}

		if (this.activeIndexFlush) return this.activeIndexFlush;
		if (this.activeRebuild) await this.activeRebuild;
		if (this.stopped) return;
		if (this.pendingFileUpdates.size === 0) return;
		this.activeIndexFlush = this.drainFileUpdates();
		try { await this.activeIndexFlush; } finally { this.activeIndexFlush = null; }
	}

	private async drainFileUpdates(): Promise<void> {
		while (this.pendingFileUpdates.size > 0) {
			const files = [...this.pendingFileUpdates.entries()].map(([path, file]) => ({ path, file, generation: this.fileGenerations.get(path) }));
			const before = this.indexFingerprint();
			this.pendingFileUpdates.clear();
			for (let index = 0; index < files.length; index++) {
				try {
					const current = files[index];
					if (this.stopped || current.file.path !== current.path || this.fileGenerations.get(current.path) !== current.generation) continue;
					await this.taskIndexService.indexFile(current.file, this.settings);
					if (this.stopped) return;
				} catch (error) {
					for (const current of files.slice(index)) {
						if (!this.stopped && current.file.path === current.path && this.fileGenerations.get(current.path) === current.generation && !this.pendingFileUpdates.has(current.path)) this.pendingFileUpdates.set(current.path, current.file);
					}
					this.indexChanged ||= before !== this.indexFingerprint();
					this.fileFlushFailures++;
					if (this.fileFlushFailures <= 3) this.schedulePendingFileIndexFlush(500 * this.fileFlushFailures);
					throw error;
				}
			}
			const changed = before !== this.indexFingerprint();
			this.indexChanged ||= changed;
			// New file events can arrive while identity state is persisted; drain those too.
			if (changed || this.taskIdentityService.isDirty()) {
				await this.saveSettings();
			}
		}
		this.fileFlushFailures = 0;
		if (this.indexChanged) {
			this.indexChanged = false;
			this.scheduleChangeSync();
		}
	}

	private invalidatePendingFile(path: string): void {
		this.fileGenerations.set(path, (this.fileGenerations.get(path) ?? 0) + 1);
	}

	private scheduleSettingsSave(delay = 100): void {
		if (this.stopped) return;
		if (this.settingsSaveId !== null) {
			window.clearTimeout(this.settingsSaveId);
		}

		this.settingsSaveId = window.setTimeout(() => {
			this.settingsSaveId = null;
			this.runAsync(() => this.saveSettings());
		}, delay);
	}

	private async loadSettings(): Promise<void> {
		const raw = await this.settingsStore.load();
		this.settings = migrateSettings(raw);
		this.taskIdentityService = new TaskIdentityService(this.settingsStore.loadTaskIdentityState(raw));
		this.syncHistory = this.settingsStore.loadSyncHistory(raw);
	}

	private async saveSettings(): Promise<void> {
		if (this.stopped) return;
		await this.settingsStore.save(this.settings, this.taskIndexService.getTaskIdentityState(), this.syncHistory);
		this.taskIdentityService.markClean();
		logger(this.settings.isDebug);
	}

	private recordSyncHistory(entry: SyncHistoryEntry): void {
		this.syncHistory = [entry, ...this.syncHistory].slice(0, 10);
	}
}
