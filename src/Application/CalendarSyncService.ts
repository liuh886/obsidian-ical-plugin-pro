import { Settings } from "../Model/Settings";
import { Task } from "../Model/Task";
import { computeSemanticFingerprint } from "../Service/ICalBuilder";
import { IcalService } from "../Service/IcalService";
import { CalendarDestination } from "../Infrastructure/CalendarDestination";
import { SyncExecutionError } from "./SyncExecutionError";
import { SyncPreview, SyncPreviewService } from "./SyncPreviewService";
import { TaskIndexStats } from "./TaskIndexingService";
import { ErrorHelper } from "../Service/ErrorHelper";

export interface DestinationSyncResult {
	name: string;
	status: "success" | "failed";
	message: string;
}

export interface SyncResult {
	taskCount: number;
	destinations: string[];
	skippedDestinations: string[];
	destinationResults: DestinationSyncResult[];
	preview: SyncPreview;
	calendarSize: number;
	eventCount: number;
	todoCount: number;
}

export interface SyncOptions {
	force?: boolean;
}

export class CalendarSyncService {
	private readonly previewService: SyncPreviewService;
	private readonly lastFingerprints = new Map<string, string>();

	constructor(
		private readonly icalService: IcalService,
		private readonly destinations: CalendarDestination[],
	) {
		this.previewService = new SyncPreviewService(icalService);
	}

	public async sync(
		tasks: Task[],
		indexStats: TaskIndexStats,
		settings: Settings,
		options: SyncOptions = {},
	): Promise<SyncResult> {
		const enabledDestinations = this.destinations.filter((destination) => destination.isEnabled(settings));
		if (enabledDestinations.length === 0) {
			throw new Error("No save destination enabled. Configure local save or GitHub Gist sync first.");
		}

		const calendar = this.icalService.getCalendar(tasks, settings);
		const fingerprint = computeSemanticFingerprint(calendar);
		const preview = this.previewService.build(tasks, indexStats, settings);
		const destinationResults: DestinationSyncResult[] = [];
		const skippedDestinations: string[] = [];

		for (const destination of enabledDestinations) {
			const targetKey = destination.getTargetKey ? destination.getTargetKey(settings) : "default";
			const fingerprintKey = `${destination.name}:${targetKey}`;
			if (!options.force && this.lastFingerprints.get(fingerprintKey) === fingerprint) {
				skippedDestinations.push(destination.name);
				destinationResults.push({
					name: destination.name,
					status: "success",
					message: "No changes (skipped)",
				});
				continue;
			}

			try {
				await destination.save(calendar, settings);
				this.lastFingerprints.set(fingerprintKey, fingerprint);
				destinationResults.push({
					name: destination.name,
					status: "success",
					message: "Saved successfully",
				});
			} catch (error) {
				destinationResults.push({
					name: destination.name,
					status: "failed",
					message: ErrorHelper.get(error),
				});
			}
		}

		const result: SyncResult = {
			taskCount: tasks.length,
			destinations: enabledDestinations.map((destination) => destination.name),
			skippedDestinations,
			destinationResults,
			preview,
			calendarSize: calendar.length,
			eventCount: preview.eventCount,
			todoCount: preview.todoCount,
		};

		if (destinationResults.some((entry) => entry.status === "failed")) {
			throw new SyncExecutionError("One or more destinations failed during sync.", result);
		}

		return result;
	}
}
