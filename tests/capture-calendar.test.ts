import test from "node:test";
import assert from "node:assert/strict";
import { createTaskFromLine } from "../src/Service/TaskFactory";
import { IcalService } from "../src/Service/IcalService";
import { DEFAULT_SETTINGS, Settings } from "../src/Model/Settings";
import { TaskIdentityService } from "../src/Application/TaskIdentityService";
import { readFileSync } from "node:fs";

const settings: Settings = { ...DEFAULT_SETTINGS, includeEventsOrTodos: "EventsAndTodos", howToProcessMultipleDates: "PreferDueDate" };
function task(line: string) {
	const result = createTaskFromLine(line, "obsidian://capture", `todo.md:221:${line}`, null, "", settings);
	assert.ok(result);
	return result;
}
function calendar(line: string) { return new IcalService().getCalendar([task(line)], settings); }
const legacy = "- [ ] ⏳ 2026-10-07 23:32 2026年10月14日，北京时间下午15：00 跟客户线上会议 #meeting #todo/inbox";

test("legacy capture chooses actual Beijing meeting instant, not capture date", () => {
	const parsed = task(legacy);
	assert.equal(parsed.getRawDate("Start")?.toISOString(), "2026-10-14T07:00:00.000Z");
	assert.equal(parsed.hasA("Scheduled"), false);
	assert.equal(parsed.durationMinutes, null);
	const output = new IcalService().getCalendar([parsed], settings);
	assert.equal((output.match(/BEGIN:VEVENT/g) ?? []).length, 1);
	assert.match(output, /DTSTART:20261014T070000Z/);
	assert.match(output, /DTEND:20261014T074500Z/);
	assert.doesNotMatch(output, /23:32|2026年10月14日|15：00/);
});

test("metadata start/end preserve offsets and override original prose", () => {
	const parsed = task("- [ ] Client sync [created:: 2026-10-07T23:32+08:00] [start:: 2026-10-14T15:00:00+08:00] [end:: 2026-10-14T15:45:00+08:00]");
	assert.equal(parsed.getRawDate("Start")?.toISOString(), "2026-10-14T07:00:00.000Z");
	assert.equal(parsed.durationMinutes, 45);
	assert.equal(parsed.summary, "Client sync");
});

test("recorded time alone never becomes a calendar date", () => {
	const parsed = task("- [ ] Call client [created:: 2026-10-07T23:32+08:00]");
	assert.equal(parsed.hasAnyDate(), false);
	assert.match(calendar("- [ ] Call client [created:: 2026-10-07T23:32+08:00]"), /BEGIN:VTODO/);
});

test("unresolved marker suppresses date, time and emoji inference", () => {
	const output = calendar("- [ ] ⏳ 2026-10-07 23:32 tomorrow 15:00 [created:: 2026-10-07T23:32+08:00] [calendar:: unresolved]");
	assert.match(output, /BEGIN:VTODO/);
	assert.doesNotMatch(output, /BEGIN:VEVENT|DTSTART|DUE:/);
});

test("date-only metadata creates an all-day event without inventing clock time", () => {
	const output = calendar("- [ ] Conference [created:: 2026-10-07T23:32+08:00] [start:: 2026-10-14]");
	assert.match(output, /DTSTART;VALUE=DATE:20261014/);
	assert.match(output, /DTEND;VALUE=DATE:20261015/);
	assert.doesNotMatch(output, /DTSTART;TZID|BEGIN:VTODO/);
});

test("explicit midnight is timed and default end rolls into next year", () => {
	const parsed = task("- [ ] Midnight [start:: 2027-01-01T00:00:00+08:00]");
	assert.equal(parsed.hasTimedDate(), true);
	assert.match(new IcalService().getCalendar([parsed], settings), /DTSTART:20261231T160000Z/);
	const rollover = task("- [ ] Year end [start:: 2026-12-31T23:30:00+08:00]");
	const expected = new Date(rollover.getRawDate("Start")!.getTime() + 45 * 60000);
	assert.equal(expected.toISOString(), "2026-12-31T16:15:00.000Z");
	assert.match(new IcalService().getCalendar([rollover], settings), /DTEND:20261231T161500Z/);
});

test("ISO dates are never parsed as time ranges; Scheduled tasks are exported", () => {
	const parsed = task("- [ ] ⏳ 2026-10-07 23:32 Meeting");
	assert.equal(parsed.getRawDate("Scheduled")?.getHours(), 23);
	assert.equal(parsed.getRawDate("Scheduled")?.getMinutes(), 32);
	assert.equal(parsed.durationMinutes, null);
	assert.match(new IcalService().getCalendar([parsed], settings), /BEGIN:VEVENT/);
	const dateOnly = task("- [ ] ⏳ 2026-10-07 Report");
	assert.equal(dateOnly.hasTimedDate(), false);
});

test("explicit clock range end takes precedence over default 45 minutes", () => {
	const parsed = task("- [ ] ⏳ 2026-10-14 15:00-16:30 Meeting");
	assert.equal(parsed.durationMinutes, 90);
});

test("invalid explicit end produces unresolved todo, no invented duration", () => {
	const output = calendar("- [ ] Meeting [start:: 2026-10-14T15:00:00+08:00] [end:: invalid]");
	assert.match(output, /BEGIN:VTODO/);
	assert.doesNotMatch(output, /BEGIN:VEVENT/);
});

test("projection matches actual component counts including multiple-date mode", () => {
	const parsed = task("- [ ] 15:00 Meeting ⏳ 2026-10-07 📅 2026-10-14 🛫 2026-10-13");
	const service = new IcalService();
	for (const mode of ["PreferDueDate", "PreferStartDate", "CreateMultipleEvents"] as const) {
		const configured = { ...settings, howToProcessMultipleDates: mode };
		const output = service.getCalendar([parsed], configured);
		assert.equal(service.getProjection([parsed], configured).eventCount, (output.match(/BEGIN:VEVENT/g) ?? []).length);
	}
});

test("same source line retains stable UID after parser repair", () => {
	const identity = new TaskIdentityService();
	const first = task(legacy);
	identity.assign("todo.md", [first]);
	const second = task(legacy);
	identity.assign("todo.md", [second]);
	assert.equal(second.getId(), first.getId());
});

const fixtures = JSON.parse(readFileSync("tests/fixtures/capture-lines.json", "utf8")) as Array<{ name: string; entry: string; start: string | null; end: string | null }>;
for (const fixture of fixtures) {
	test(`capture fixture: ${fixture.name}`, () => {
		const parsed = task(fixture.entry);
		const output = new IcalService().getCalendar([parsed], settings);
		if (!fixture.start) {
			assert.match(output, /BEGIN:VTODO/);
			assert.doesNotMatch(output, /BEGIN:VEVENT|DTSTART/);
		} else if (fixture.start.length === 10) {
			assert.match(output, /DTSTART;VALUE=DATE:20261014/);
		} else {
			assert.equal(parsed.getRawDate("Start")?.toISOString(), new Date(fixture.start).toISOString());
			assert.equal(parsed.durationMinutes, (new Date(fixture.end!).getTime() - new Date(fixture.start).getTime()) / 60000);
			assert.equal((output.match(/BEGIN:VEVENT/g) ?? []).length, 1);
		}
	});
}

test("invalid explicit dates cannot normalize into other event dates", () => {
	for (const start of ["2026-02-30", "2026-02-30T15:00:00+08:00"]) {
		assert.doesNotMatch(calendar(`- [ ] Meeting [start:: ${start}]`), /BEGIN:VEVENT/);
	}
});

test("legacy explicit range retains provided end instead of defaulting", () => {
	const parsed = task("- [ ] ⏳ 2026-10-07 23:32 2026年10月14日北京时间15:00-16:30 客户会议");
	assert.equal(parsed.durationMinutes, 90);
});

test("legacy unsupported explicit duration remains unresolved", () => {
	assert.doesNotMatch(calendar("- [ ] ⏳ 2026-10-07 23:32 2026年10月14日北京时间15:00 客户会议持续60分钟"), /BEGIN:VEVENT/);
});

test("multiple events for one task have distinct stable UIDs", () => {
	const parsed = task("- [ ] 15:00 Meeting 🛫 2026-10-14 📅 2026-10-15");
	const output = new IcalService().getCalendar([parsed], { ...settings, howToProcessMultipleDates: "CreateMultipleEvents" });
	const ids = [...output.matchAll(/^UID:(.*)$/gm)].map((match) => match[1]);
	assert.equal(ids.length, 2);
	assert.equal(new Set(ids).size, 2);
});

test("legacy range inherits afternoon, recognizes overnight and rejects conflicting ends", () => {
	assert.equal(task("- [ ] 2026年10月14日北京时间下午3:00-4:30 客户会议").durationMinutes, 90);
	assert.equal(task("- [ ] 2026年10月14日北京时间23:30-00:15 客户会议").durationMinutes, 45);
	for (const expression of ["15:00-14:00", "15:00-16:30 会议持续2小时", "15:00-16:30 或17:00结束"]) {
		assert.doesNotMatch(calendar(`- [ ] 2026年10月14日北京时间${expression}`), /BEGIN:VEVENT/);
	}
});
