import { Task } from "../Model/Task";
import { stableHash } from "../Service/ICalBuilder";

type IdentityRecord = {
	id: string;
	line: number;
	summary: string;
	datesKey: string;
	sourceHash?: string;
	bodyHash?: string;
	// Legacy fields accepted on read for backward-compatible migration; never written back.
	sourceKey?: string;
	body?: string;
};

export type TaskIdentityState = Record<string, IdentityRecord[]>;

const MAX_SUMMARY_LENGTH = 120;

export class TaskIdentityService {
	private dirty = false;

	constructor(private readonly state: TaskIdentityState = {}) {}

	public isDirty(): boolean {
		return this.dirty;
	}

	public markClean(): void {
		this.dirty = false;
	}

	public assign(filePath: string, tasks: Task[]): void {
		const previousRecords = this.state[filePath] ?? [];
		const consumedRecords = new Set<number>();
		const nextRecords: IdentityRecord[] = [];

		for (const task of tasks) {
			const recordIndex = this.findBestMatch(task, previousRecords, consumedRecords);
			const stableId = recordIndex === -1 ? this.createId() : previousRecords[recordIndex].id;
			task.setStableId(stableId);

			if (recordIndex !== -1) {
				consumedRecords.add(recordIndex);
			}

			nextRecords.push(this.toRecord(task));
		}

		if (this.hasChanged(previousRecords, nextRecords)) {
			this.dirty = true;
		}
		this.state[filePath] = nextRecords;
	}

	public removeFile(filePath: string): void {
		if (Object.prototype.hasOwnProperty.call(this.state, filePath)) {
			delete this.state[filePath];
			this.dirty = true;
		}
	}

	public renameFile(oldPath: string, newPath: string): void {
		if (!this.state[oldPath]) {
			return;
		}

		this.state[newPath] = this.state[oldPath];
		delete this.state[oldPath];
		this.dirty = true;
	}

	public getState(): TaskIdentityState {
		return this.state;
	}

	private hasChanged(previous: IdentityRecord[], next: IdentityRecord[]): boolean {
		if (previous.length !== next.length) return true;
		for (let i = 0; i < previous.length; i++) {
			const a = previous[i];
			const b = next[i];
			if (
				a.id !== b.id
				|| a.line !== b.line
				|| a.summary !== b.summary
				|| a.datesKey !== b.datesKey
				|| a.sourceHash !== b.sourceHash
				|| a.bodyHash !== b.bodyHash
				|| a.sourceKey !== undefined
				|| a.body !== undefined
			) {
				return true;
			}
		}
		return false;
	}

	private findBestMatch(task: Task, records: IdentityRecord[], consumedRecords: Set<number>): number {
		let bestIndex = -1;
		let bestScore = -1;

		records.forEach((record, index) => {
			if (consumedRecords.has(index)) {
				return;
			}

			const score = this.score(task, record);
			if (score > bestScore) {
				bestScore = score;
				bestIndex = index;
			}
		});

		return bestScore >= 50 ? bestIndex : -1;
	}

	private score(task: Task, record: IdentityRecord): number {
		const taskSourceHash = stableHash(task.sourceKey);
		if (record.sourceHash && taskSourceHash === record.sourceHash) {
			return 100;
		}
		if (record.sourceKey && task.sourceKey === record.sourceKey) {
			return 100;
		}

		const taskLine = this.extractLineNumber(task.sourceKey);
		const trimmedSummary = this.trimSummary(task.summary);
		const taskBodyHash = stableHash(task.body);
		let score = 0;

		if (taskLine !== null && taskLine === record.line) {
			score += 70;
		}

		if (trimmedSummary === record.summary || task.summary === record.summary) {
			score += 20;
		}

		if ((record.bodyHash && taskBodyHash === record.bodyHash) || (record.body !== undefined && task.body === record.body)) {
			score += 10;
		}

		if (this.getDatesKey(task) === record.datesKey) {
			score += 20;
		}

		return score;
	}

	private toRecord(task: Task): IdentityRecord {
		return {
			id: task.getId(),
			line: this.extractLineNumber(task.sourceKey) ?? -1,
			summary: this.trimSummary(task.summary),
			datesKey: this.getDatesKey(task),
			sourceHash: stableHash(task.sourceKey),
			bodyHash: stableHash(task.body),
		};
	}

	private trimSummary(summary: string): string {
		return summary.length > MAX_SUMMARY_LENGTH ? summary.slice(0, MAX_SUMMARY_LENGTH) : summary;
	}

	private getDatesKey(task: Task): string {
		return task.dates.map((date) => `${date.name}:${date.date.toISOString()}`).join("|");
	}

	private extractLineNumber(sourceKey: string): number | null {
		const match = sourceKey.match(/:(\d+):/);
		return match ? Number(match[1]) : null;
	}

	private createId(): string {
		return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
			? crypto.randomUUID()
			: `obsidian-ical-${Date.now()}-${Math.random().toString(16).slice(2)}`;
	}
}
