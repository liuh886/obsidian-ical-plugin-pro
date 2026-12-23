import test from "node:test";
import assert from "node:assert/strict";
import { TaskIndexingService } from "../src/Application/TaskIndexingService";
import { TaskIdentityService } from "../src/Application/TaskIdentityService";
import { TaskIndex } from "../src/Service/TaskIndex";
import { TaskFinder } from "../src/Service/TaskFinder";
import { DEFAULT_SETTINGS } from "../src/Model/Settings";
import { IcalService } from "../src/Service/IcalService";

const settings = { ...DEFAULT_SETTINGS, sourceRules: [{ path: "", category: "" }] };
function fixture(initial = "- [ ] Original") {
	const files = [{ path: "one.md", vault: { getName: () => "Test" } }, { path: "two.md", vault: { getName: () => "Test" } }];
	let content = initial;
	let read: (file: { path: string }) => Promise<string> = async () => content;
	const vault = { getMarkdownFiles: () => files, read: (file: { path: string }) => read(file), cachedRead: async () => { throw new Error("must not mix cached content with fresh read"); } };
	const index = new TaskIndex();
	const identities = new TaskIdentityService();
	const service = new TaskIndexingService(vault as never, index, new TaskFinder(vault as never), identities);
	return { files, index, identities, service, content: (value: string) => { content = value; }, read: (value: typeof read) => { read = value; } };
}

test("invalid emoji and plain dates cannot poison identity assignment or calendar export", async () => {
	const f = fixture(["- [ ] Bad 📅 2026-13-01 15:00", "- [ ] Bad ⏳ 2026-02-30 15:00", "- [ ] Bad 2026-00-01 15:00", "- [ ] Good 📅 2026-10-14 15:00"].join("\n"));
	await f.service.indexFile(f.files[0] as never, settings);
	assert.equal(f.index.getAllTasks().length, 4);
	for (const task of f.index.getAllTasks().slice(0, 3)) assert.equal(task.hasAnyDate(), false);
	const calendar = new IcalService().getCalendar(f.index.getAllTasks(), settings);
	assert.equal((calendar.match(/BEGIN:VEVENT/g) ?? []).length, 1);
	assert.equal((calendar.match(/BEGIN:VTODO/g) ?? []).length, 3);
	assert.doesNotMatch(calendar, /NaN|Invalid Date/);
	assert.doesNotThrow(() => JSON.stringify(f.identities.getState()));
});

test("failed full rebuild retains complete previous index, stats and identities", async () => {
	const f = fixture();
	await f.service.rebuild(settings);
	const before = JSON.stringify({ tasks: f.index.getAllTasks(), stats: f.service.getIndexStats(), ids: f.identities.getState() });
	f.read(async file => { if (file.path === "two.md") throw new Error("temporary read failure"); return "- [ ] Changed"; });
	await assert.rejects(f.service.rebuild(settings), /temporary read failure/);
	assert.equal(JSON.stringify({ tasks: f.index.getAllTasks(), stats: f.service.getIndexStats(), ids: f.identities.getState() }), before);
	f.read(async () => "- [ ] Recovered");
	await f.service.rebuild(settings);
	assert.ok(f.index.getAllTasks().every(task => task.summary === "Recovered"));
});

test("delete and rename during a read cannot resurrect old path, stats or identities", async () => {
	for (const mode of ["delete", "rename"]) {
		const f = fixture();
		await f.service.indexFile(f.files[0] as never, settings);
		let release!: (value: string) => void;
		f.read(() => new Promise(resolve => { release = resolve; }));
		const pending = f.service.indexFile(f.files[0] as never, settings);
		if (mode === "delete") f.service.removeFile("one.md");
		else {
			f.files[0].path = "renamed.md";
			f.read(async () => "- [ ] Fresh renamed");
			await f.service.renameFile(f.files[0] as never, "one.md", settings);
		}
		release("- [ ] Stale resurrected");
		await pending;
		assert.equal(f.index.getAllTasks().some(task => task.summary.includes("Stale")), false);
		assert.equal(f.identities.getState()["one.md"], undefined);
		assert.equal(f.service.getIndexStats().discoveredTaskCount, mode === "delete" ? 0 : 1);
	}
});

test("fresh single snapshot ignores stale positions while preserving DayPlanner and quoted tasks", async () => {
	const f = fixture(["---", "description: |", "  - [ ] YAML example", "---", "```md", "- [ ] Fence example", "```", "> ~~~md", "> - [ ] Quoted fence example", "> ~~~", "# 2026-10-14", "> - [ ] 15:00 Real quoted task", "- [ ] Fresh final task"].join("\n"));
	let reads = 0;
	const content = ["---", "description: |", "  - [ ] YAML example", "---", "```md", "- [ ] Fence example", "```", "> ~~~md", "> - [ ] Quoted fence example", "> ~~~", "# 2026-10-14", "> - [ ] 15:00 Real quoted task", "- [ ] Fresh final task"].join("\n");
	f.read(async () => { reads++; return content; });
	await f.service.indexFile(f.files[0] as never, { ...settings, isDayPlannerPluginFormatEnabled: true });
	assert.equal(reads, 1);
	assert.deepEqual(f.index.getAllTasks().map(task => task.summary), ["Real quoted task", "Fresh final task"]);
	assert.equal(f.index.getAllTasks()[0].getDate("Due", "YYYYMMDD"), "20261014");
	assert.equal(f.index.getAllTasks()[0].getRawDate("Due")?.getHours(), 15);
});

test("CRLF Markdown file with YAML frontmatter discovers all tasks cleanly", async () => {
	const crlf = [
		"---",
		"title: Todo 2026",
		"---",
		"# 2026-10-14",
		"- [ ] First CRLF task [created:: 2026-10-09T12:00+08:00]",
		"- [ ] Second CRLF task [start:: 2026-10-14T15:00:00+08:00] [end:: 2026-10-14T16:00:00+08:00]",
	].join("\r\n");
	const f = fixture(crlf);
	await f.service.indexFile(f.files[0] as never, settings);
	const tasks = f.index.getAllTasks();
	assert.equal(tasks.length, 2);
	assert.equal(tasks[0].summary, "First CRLF task");
	assert.equal(tasks[1].summary, "Second CRLF task");
	assert.equal(tasks[1].durationMinutes, 60);
});
