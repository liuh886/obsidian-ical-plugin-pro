import { Task } from "../Model/Task";
import { Settings } from "../Model/Settings";
import { TaskStatus } from "../Model/TaskStatus";
import { ICalBuilder } from "./ICalBuilder";
import { buildVTimezoneLines } from "./VTimezoneBuilder";

export interface CalendarProjection {
	exportedTaskCount: number;
	eventCount: number;
	todoCount: number;
	todoReasons: Array<{ reason: string; count: number }>;
}

export class IcalService {
	public getCalendar(tasks: Task[], settings: Settings): string {
		const builder = new ICalBuilder();
		const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		let timezoneYear: number | null = null;

		builder
			.setCalendarName("Obsidian Calendar")
			.setTimezone(timezone)
			.setLastUpdated(new Date())
			.setRefreshInterval(settings.periodicSaveInterval || 15);

		const includeEvents = settings.includeEventsOrTodos === "EventsAndTodos" || settings.includeEventsOrTodos === "EventsOnly";
		const includeTodos = settings.includeEventsOrTodos === "EventsAndTodos" || settings.includeEventsOrTodos === "TodosOnly";
		const projection = this.getTaskBuckets(tasks, settings);
		const {
			exportableTasks,
			datedTasks,
			timedTasks,
			untimedTasks,
			floatingTasks,
		} = projection;

		const promoteUntimed = settings.datedTasksAsAllDayEvents && settings.includeEventsOrTodos === "EventsAndTodos";

		if (includeEvents) {
			const eventTasks = settings.includeEventsOrTodos === "EventsAndTodos"
				? (promoteUntimed ? [...timedTasks, ...untimedTasks] : timedTasks)
				: datedTasks;
			timezoneYear = this.addEventsToBuilder(eventTasks, settings, builder, timezone);
		}

		if (includeTodos) {
			const todoTasks = settings.includeEventsOrTodos === "EventsAndTodos"
				? (promoteUntimed ? floatingTasks : [...untimedTasks, ...floatingTasks])
				: (settings.isOnlyTasksWithoutDatesAreTodos ? floatingTasks : exportableTasks);
			this.addToDosToBuilder(todoTasks, settings, builder);
		}

		if (timezoneYear !== null) {
			builder.setVTimezone(buildVTimezoneLines(timezone, timezoneYear));
		}

		return builder.build();
	}

	public getProjection(tasks: Task[], settings: Settings): CalendarProjection {
		const projection = this.getTaskBuckets(tasks, settings);
		return {
			exportedTaskCount: projection.exportableTasks.length,
			eventCount: projection.eventCount,
			todoCount: projection.todoCount,
			todoReasons: projection.todoReasons,
		};
	}

	private addEventsToBuilder(tasks: Task[], settings: Settings, builder: ICalBuilder, timezone: string): number | null {
		let timezoneYear: number | null = null;
		tasks.forEach((task) => {
			const usedYear = this.addEventToBuilder(task, null, "", settings, builder, timezone);
			if (usedYear !== null && (timezoneYear === null || usedYear < timezoneYear)) {
				timezoneYear = usedYear;
			}
		});
		return timezoneYear;
	}

	private addEventToBuilder(task: Task, dateStr: string | null, prependSummary: string, settings: Settings, builder: ICalBuilder, timezone: string): number | null {
		let timezoneYear: number | null = null;
		if (dateStr === null) {
			for (const name of this.getEventDateNames(task, settings)) {
				const multiple = settings.howToProcessMultipleDates === "CreateMultipleEvents";
				const prefix = multiple ? ({ Start: "🛫 ", Scheduled: "⏳ ", Due: "📅 " }[name] ?? "") : prependSummary;
				const usedYear = this.processSingleEvent(task, name, prefix, settings, builder, timezone);
				if (usedYear !== null && (timezoneYear === null || usedYear < timezoneYear)) {
					timezoneYear = usedYear;
				}
			}
		} else {
			timezoneYear = this.renderEvent(task, dateStr, true, prependSummary, settings, builder, timezone);
		}
		return timezoneYear;
	}

	private getEventDateNames(task: Task, settings: Settings): string[] {
		const names = settings.howToProcessMultipleDates === "PreferStartDate"
			? ["Start", "Due", "Scheduled"] : ["Due", "Start", "Scheduled"];
		const available = names.filter((name) => task.hasA(name));
		return settings.howToProcessMultipleDates === "CreateMultipleEvents" ? available : available.slice(0, 1);
	}

	private processSingleEvent(task: Task, dateName: string, prepend: string, settings: Settings, builder: ICalBuilder, timezone: string): number | null {
		const rawDate = task.getRawDate(dateName);
		if (!rawDate) return null;

		const hasTime = task.explicitTime || rawDate.getHours() !== 0 || rawDate.getMinutes() !== 0;
		const format = hasTime ? "YYYYMMDD[T]HHmmss" : "YYYYMMDD";
		const dateStr = task.getDate(dateName, format);

		return this.renderEvent(task, dateStr, hasTime, prepend, settings, builder, timezone, dateName);
	}

	private renderEvent(task: Task, dateValue: string, hasTime: boolean, prepend: string, settings: Settings, builder: ICalBuilder, timezone: string, dateName = "Due"): number | null {
		builder.beginEvent();
		const multiple = settings.howToProcessMultipleDates === "CreateMultipleEvents" && this.getEventDateNames(task, settings).length > 1;
		builder.addEventProperty("UID", multiple ? `${task.getId()}:${dateName}` : task.getId(), false);
		builder.addEventProperty("DTSTAMP", this.getUtcTimestamp(), false);

		const rawDate = task.getRawDate(dateName);
		const rrule = task.getRecurrenceRule();
		const useTzid = hasTime && Boolean(rrule) && rawDate !== null;
		let timezoneYear: number | null = null;

		if (!hasTime) {
			builder.addEventProperty("DTSTART;VALUE=DATE", dateValue, false);
		} else if (useTzid && rawDate) {
			builder.addEventProperty(`DTSTART;TZID=${timezone}`, dateValue, false);
			timezoneYear = rawDate.getFullYear();
		} else if (rawDate) {
			builder.addEventProperty("DTSTART", this.formatUtcDateTime(rawDate), false);
		} else {
			builder.addEventProperty(`DTSTART;TZID=${timezone}`, dateValue, false);
		}

		builder.addEventProperty("SUMMARY", this.getSummary(task, prepend));
		if (task.getPriority() !== null) builder.addEventProperty("PRIORITY", String(task.getPriority()), false);
		if (rrule) builder.addEventProperty("RRULE", rrule, false);
		builder.addCategories(task.getCategories());
		if (task.status === TaskStatus.Cancelled) builder.addEventProperty("STATUS", "CANCELLED", false);
		const description = this.getDescription(task, settings);
		if (description) builder.addEventProperty("DESCRIPTION", description);
		if (this.shouldIncludeLocation(settings)) builder.addEventProperty("LOCATION", task.getLocation());

		const duration = task.getDurationMinutes() ?? settings.defaultEventDurationMinutes;
		if (hasTime && duration) {
			const endDate = this.addMinutes(rawDate, duration);
			if (endDate) {
				if (useTzid) {
					builder.addEventProperty(`DTEND;TZID=${timezone}`, this.formatDateTime(endDate), false);
				} else {
					builder.addEventProperty("DTEND", this.formatUtcDateTime(endDate), false);
				}
			}
		}
		if (!hasTime && rawDate) {
			const nextDay = new Date(rawDate);
			nextDay.setDate(nextDay.getDate() + 1);
			builder.addEventProperty("DTEND;VALUE=DATE", this.formatDateTime(nextDay).slice(0, 8), false);
		}

		if (settings.enableAlarms && task.alarmOffset !== null) {
			builder.addAlarm(task.alarmOffset, this.getSummary(task));
		}
		builder.endEvent();
		return timezoneYear;
	}

	private addToDosToBuilder(tasks: Task[], settings: Settings, builder: ICalBuilder): void {
		tasks.forEach((task) => {
			builder.beginToDo();
			builder.addEventProperty("UID", task.getId(), false);
			builder.addEventProperty("SUMMARY", this.getSummary(task));
			if (task.getPriority() !== null) builder.addEventProperty("PRIORITY", String(task.getPriority()), false);
			const rrule = task.getRecurrenceRule();
			if (rrule) builder.addEventProperty("RRULE", rrule, false);
			builder.addCategories(task.getCategories());
			const status = this.getTodoStatus(task);
			if (status) builder.addEventProperty("STATUS", status, false);
			const percentComplete = this.getPercentComplete(task);
			if (percentComplete !== null) builder.addEventProperty("PERCENT-COMPLETE", String(percentComplete), false);

			if (task.hasAnyDate()) {
				builder.addEventProperty("DTSTAMP", this.getUtcTimestamp(), false);
				if (task.hasA("Due")) {
					const hasTime = task.hasTimedDate();
					const rawDue = task.getRawDate("Due");
					if (hasTime && rawDue) {
						builder.addEventProperty("DUE", this.formatUtcDateTime(rawDue), false);
					} else {
						const dateValue = task.getDate("Due", "YYYYMMDD");
						builder.addEventProperty("DUE;VALUE=DATE", dateValue, false);
					}
				}
			}
			const completedAt = task.getCompletedAt();
			if (task.status === TaskStatus.Done && completedAt) {
				builder.addEventProperty("COMPLETED", this.formatUtcDateTime(completedAt), false);
			}

			const description = this.getDescription(task, settings);
			if (description) builder.addEventProperty("DESCRIPTION", description);
			if (this.shouldIncludeLocation(settings)) builder.addEventProperty("LOCATION", task.getLocation());

			if (settings.enableAlarms && task.alarmOffset !== null) {
				builder.addAlarm(task.alarmOffset, this.getSummary(task));
			}
			builder.endToDo();
		});
	}

	private getSummary(task: Task, prepend = ""): string {
		return this.cleanSummary(`${prepend}${task.getSummary()}`);
	}

	private getDescription(task: Task, settings: Settings): string {
		const parts: string[] = [];
		const body = this.cleanDescription(task.getBody());
		if (body) {
			parts.push(body);
		}

		if (settings.linkPlacement === "Description" || settings.linkPlacement === "Both") {
			parts.push(task.getLocation());
		}

		return parts.join("\n");
	}

	private shouldIncludeLocation(settings: Settings): boolean {
		return settings.linkPlacement === "Location" || settings.linkPlacement === "Both";
	}

	private cleanSummary(value: string): string {
		if (!value) return "";

		return this.cleanInlineText(value)
			.replace(/\([^()]*\b[a-zA-Z][\w-]*::[^()]*\)/g, "")
			.replace(/(^|\s)#[^\s#]+/g, "$1")
			.replace(/\s+/g, " ")
			.trim();
	}

	private cleanDescription(value: string): string {
		if (!value) return "";

		return value
			.replace(/\r/g, "")
			.split("\n")
			.map((line) => this.cleanDescriptionLine(line))
			.filter((line) => line.length > 0)
			.join("\n")
			.trim();
	}

	private cleanDescriptionLine(line: string): string {
		const trimmed = line.trim();
		if (!trimmed) {
			return "";
		}

		const withoutBullet = trimmed.replace(/^[-*+]\s+/, "");
		if (/^\[?[a-zA-Z][\w-]*::.*\]?$/.test(withoutBullet)) {
			return "";
		}

		return this.cleanInlineText(trimmed)
			.replace(/\([^()]*\b[a-zA-Z][\w-]*::[^()]*\)/g, "")
			.replace(/(^|\s)#[^\s#]+/g, "$1")
			.replace(/\s+/g, " ")
			.trim();
	}

	private cleanInlineText(value: string): string {
		return value
			.replace(/<!--[\s\S]*?-->/g, "")
			.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
			.replace(/\[\[([^\]]+)\]\]/g, "$1")
			.replace(/\*\*([^*]+)\*\*/g, "$1")
			.replace(/__([^_]+)__/g, "$1")
			.replace(/`([^`]+)`/g, "$1");
	}

	private hasExportableSummary(task: Task): boolean {
		return this.stripHiddenOnly(task.getSummary()).trim().length > 0;
	}

	private getTaskBuckets(tasks: Task[], settings: Settings) {
		const exportableTasks = tasks.filter((task) => this.hasExportableSummary(task));
		const datedTasks = exportableTasks.filter((task) => this.getEventDateNames(task, settings).length > 0);
		const timedTasks = datedTasks.filter((task) => task.hasTimedDate() || task.calendarDateOnly);
		const untimedTasks = datedTasks.filter((task) => !task.hasTimedDate() && !task.calendarDateOnly);
		const floatingTasks = exportableTasks.filter((task) => !datedTasks.includes(task));
		const includeEvents = settings.includeEventsOrTodos === "EventsAndTodos" || settings.includeEventsOrTodos === "EventsOnly";
		const includeTodos = settings.includeEventsOrTodos === "EventsAndTodos" || settings.includeEventsOrTodos === "TodosOnly";
		const promoteUntimed = settings.datedTasksAsAllDayEvents && settings.includeEventsOrTodos === "EventsAndTodos";
		const eventCount = includeEvents
			? (settings.includeEventsOrTodos === "EventsAndTodos"
				? [...timedTasks, ...(promoteUntimed ? untimedTasks : [])].reduce((count, task) => count + this.getEventDateNames(task, settings).length, 0)
				: datedTasks.reduce((count, task) => count + this.getEventDateNames(task, settings).length, 0))
			: 0;
		const todoCount = includeTodos
			? (settings.includeEventsOrTodos === "EventsAndTodos"
				? (promoteUntimed ? floatingTasks.length : untimedTasks.length + floatingTasks.length)
				: (settings.isOnlyTasksWithoutDatesAreTodos ? floatingTasks.length : exportableTasks.length))
			: 0;
		const todoReasons: Array<{ reason: string; count: number }> = [];
		if (includeTodos) {
			if (settings.includeEventsOrTodos === "EventsAndTodos") {
				if (!promoteUntimed && untimedTasks.length > 0) {
					todoReasons.push({
						reason: "Task has a date but no time, so it is exported as VTODO",
						count: untimedTasks.length,
					});
				}
				if (floatingTasks.length > 0) {
					todoReasons.push({
						reason: "Task has no date, so it stays as floating VTODO",
						count: floatingTasks.length,
					});
				}
			} else if (settings.isOnlyTasksWithoutDatesAreTodos && floatingTasks.length > 0) {
				todoReasons.push({
					reason: "Task has no date, so it stays as floating VTODO",
					count: floatingTasks.length,
				});
			}
		}

		return {
			exportableTasks,
			datedTasks,
			timedTasks,
			untimedTasks,
			floatingTasks,
			eventCount,
			todoCount,
			todoReasons,
		};
	}

	private getUtcTimestamp(): string {
		return new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
	}

	private stripHiddenOnly(value: string): string {
		return value.replace(/<!--[\s\S]*?-->/g, "");
	}

	private getTodoStatus(task: Task): string | null {
		switch (task.status) {
			case TaskStatus.InProgress:
				return "IN-PROCESS";
			case TaskStatus.Cancelled:
				return "CANCELLED";
			case TaskStatus.Done:
				return "COMPLETED";
			case TaskStatus.Todo:
			case TaskStatus.Important:
				return "NEEDS-ACTION";
			default:
				return null;
		}
	}

	private getPercentComplete(task: Task): number | null {
		switch (task.status) {
			case TaskStatus.Done:
				return 100;
			case TaskStatus.InProgress:
				return 50;
			case TaskStatus.Todo:
			case TaskStatus.Important:
				return 0;
			case TaskStatus.Cancelled:
			default:
				return null;
		}
	}

	private addMinutes(date: Date | null, minutes: number): Date | null {
		if (!date || !minutes) {
			return null;
		}

		return new Date(date.getTime() + minutes * 60000);
	}

	private formatDateTime(date: Date): string {
		const year = date.getFullYear();
		const month = `${date.getMonth() + 1}`.padStart(2, "0");
		const day = `${date.getDate()}`.padStart(2, "0");
		const hours = `${date.getHours()}`.padStart(2, "0");
		const minutes = `${date.getMinutes()}`.padStart(2, "0");
		const seconds = `${date.getSeconds()}`.padStart(2, "0");
		return `${year}${month}${day}T${hours}${minutes}${seconds}`;
	}

	private formatUtcDateTime(date: Date): string {
		return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
	}
}
