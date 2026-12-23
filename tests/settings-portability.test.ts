import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_SETTINGS, type Settings } from "../src/Model/Settings";
import { exportSettingsJson, parseGistUrlInput, parseSettingsImport } from "../src/Model/SettingsPortability";
import {
	INDEX_REBUILD_KEYS,
	RESCHEDULE_SYNC_KEYS,
	normalizeControlSettingValue,
} from "../src/Model/SettingsControlRules";

const SAMPLE_GIST_ID = "0123456789abcdef0123456789abcdef";
const SAMPLE_COMMIT_SHA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

function makeSettings(overrides: Partial<Settings> = {}): Settings {
	return {
		...DEFAULT_SETTINGS,
		...overrides,
	};
}

void test("parseGistUrlInput parses standard gist URL", () => {
	assert.deepEqual(
		parseGistUrlInput(`https://gist.github.com/alice/${SAMPLE_GIST_ID}`),
		{ username: "alice", gistId: SAMPLE_GIST_ID },
	);
});

void test("parseGistUrlInput parses gist URL with trailing slash and hash fragment", () => {
	assert.deepEqual(
		parseGistUrlInput(`https://gist.github.com/alice/${SAMPLE_GIST_ID}/#file-obsidian-ics`),
		{ username: "alice", gistId: SAMPLE_GIST_ID },
	);
});

void test("parseGistUrlInput parses raw gist URL with commit SHA and encoded filename", () => {
	assert.deepEqual(
		parseGistUrlInput(
			`https://gist.githubusercontent.com/alice/${SAMPLE_GIST_ID}/raw/${SAMPLE_COMMIT_SHA}/my%20cal.ics`,
		),
		{ username: "alice", gistId: SAMPLE_GIST_ID, filename: "my cal.ics" },
	);
});

void test("parseGistUrlInput parses raw gist URL without commit SHA", () => {
	assert.deepEqual(
		parseGistUrlInput(`https://gist.githubusercontent.com/alice/${SAMPLE_GIST_ID}/raw/work.ics`),
		{ username: "alice", gistId: SAMPLE_GIST_ID, filename: "work.ics" },
	);
});

void test("parseGistUrlInput parses API gist URL", () => {
	assert.deepEqual(
		parseGistUrlInput(`https://api.github.com/gists/${SAMPLE_GIST_ID}`),
		{ gistId: SAMPLE_GIST_ID },
	);
});

void test("parseGistUrlInput parses scheme-less gist URL", () => {
	assert.deepEqual(
		parseGistUrlInput(`gist.github.com/alice/${SAMPLE_GIST_ID}`),
		{ username: "alice", gistId: SAMPLE_GIST_ID },
	);
});

void test("parseGistUrlInput returns null for plain gist ID, non-gist URL, and reserved paths", () => {
	assert.equal(parseGistUrlInput(SAMPLE_GIST_ID), null);
	assert.equal(parseGistUrlInput("https://github.com/alice/repo"), null);
	assert.equal(parseGistUrlInput("https://gist.github.com/discover/something"), null);
	assert.equal(parseGistUrlInput(""), null);
});

void test("exportSettingsJson omits personal access token and writes backup metadata", () => {
	const secretToken = "ghp_superSecretTokenValue123456";
	const settings = makeSettings({
		githubPersonalAccessToken: secretToken,
		githubUsername: "alice",
		githubGistId: SAMPLE_GIST_ID,
		isSaveToGistEnabled: true,
		sourceRules: [{ path: "Tasks", category: "Work" }],
		defaultEventDurationMinutes: 60,
	});

	const exported = exportSettingsJson(settings, new Date("2026-12-23T05:00:00.000Z"));
	assert.equal(exported.includes(secretToken), false);
	assert.equal(exported.includes("githubPersonalAccessToken"), false);

	const payload = JSON.parse(exported) as Record<string, unknown>;
	assert.equal(payload.format, "ical-pro-settings");
	assert.equal(payload.schemaVersion, 1);
	assert.equal(payload.includesToken, false);
	assert.equal(payload.exportedAt, "2026-12-23T05:00:00.000Z");
});

void test("parseSettingsImport restores redacted backup and preserves existing token", () => {
	const source = makeSettings({
		githubPersonalAccessToken: "ghp_shouldNotBeExported",
		githubUsername: "alice",
		githubGistId: SAMPLE_GIST_ID,
		isSaveToGistEnabled: true,
		filename: "team.ics",
		sourceRules: [{ path: "Work", category: "Ops" }],
		defaultEventDurationMinutes: 30,
	});
	const backup = exportSettingsJson(source);

	const current = makeSettings({
		githubPersonalAccessToken: "ghp_existingLocalToken",
	});
	const result = parseSettingsImport(backup, current);

	assert.equal(result.importedToken, false);
	assert.equal(result.preservedExistingToken, true);
	assert.equal(result.settings.githubPersonalAccessToken, "ghp_existingLocalToken");
	assert.equal(result.settings.githubUsername, "alice");
	assert.equal(result.settings.githubGistId, SAMPLE_GIST_ID);
	assert.equal(result.settings.filename, "team.ics");
	assert.deepEqual(result.settings.sourceRules, [{ path: "Work", category: "Ops" }]);
	assert.equal(result.settings.defaultEventDurationMinutes, 30);
});

void test("parseSettingsImport keeps empty token when importing redacted backup into fresh settings", () => {
	const backup = exportSettingsJson(makeSettings({ githubUsername: "bob", githubGistId: SAMPLE_GIST_ID }));
	const result = parseSettingsImport(backup, makeSettings({ githubPersonalAccessToken: "" }));

	assert.equal(result.importedToken, false);
	assert.equal(result.preservedExistingToken, false);
	assert.equal(result.settings.githubPersonalAccessToken, "");
	assert.equal(result.settings.githubUsername, "bob");
});

void test("parseSettingsImport supports raw data.json with internal keys, PAT, and legacy fields", () => {
	const rawDataJson = JSON.stringify({
		githubPersonalAccessToken: "ghp_importedFromRawData",
		githubUsername: "carol",
		githubGistId: SAMPLE_GIST_ID,
		saveFileName: "legacy-cal",
		saveFileExtension: ".ics",
		isIncludeLinkInDescription: true,
		defaultEventDurationMinutes: 90,
		_taskIdentityState: { some: "state" },
		_syncHistory: [{ status: "success" }],
	});

	const result = parseSettingsImport(rawDataJson, makeSettings({ githubPersonalAccessToken: "ghp_old" }));

	assert.equal(result.importedToken, true);
	assert.equal(result.preservedExistingToken, false);
	assert.equal(result.settings.githubPersonalAccessToken, "ghp_importedFromRawData");
	assert.equal(result.settings.filename, "legacy-cal.ics");
	assert.equal(result.settings.linkPlacement, "Both");
	assert.equal(result.settings.defaultEventDurationMinutes, 90);
	assert.equal("_taskIdentityState" in result.settings, false);
	assert.equal("_syncHistory" in result.settings, false);
});

void test("parseSettingsImport throws descriptive errors for invalid or unrelated JSON", () => {
	const current = makeSettings();
	assert.throws(() => parseSettingsImport("{not json", current), /Invalid JSON syntax\./);
	assert.throws(
		() => parseSettingsImport('{"hello": "world"}', current),
		/No recognized iCal Pro settings found in the JSON\./,
	);
});

void test("normalizeControlSettingValue normalizes string fields and keeps key sets accurate", () => {
	assert.deepEqual(normalizeControlSettingValue("filename", "   "), { filename: "obsidian.ics" });
	assert.deepEqual(normalizeControlSettingValue("filename", " work.ics "), { filename: "work.ics" });
	assert.deepEqual(normalizeControlSettingValue("savePath", " \\Calendars//Work/ "), { savePath: "Calendars/Work" });
	assert.deepEqual(normalizeControlSettingValue("savePath", "///"), { savePath: "/" });
	assert.deepEqual(normalizeControlSettingValue("githubUsername", "  alice  "), { githubUsername: "alice" });
	assert.deepEqual(normalizeControlSettingValue("globalTaskFilterTags", ""), { globalTaskFilterTags: "#task" });
	assert.deepEqual(normalizeControlSettingValue("defaultEventDurationMinutes", 60), { defaultEventDurationMinutes: 60 });

	assert.equal(INDEX_REBUILD_KEYS.has("isDayPlannerPluginFormatEnabled"), true);
	assert.equal(INDEX_REBUILD_KEYS.has("ignoreCompletedTasks"), true);
	assert.equal(INDEX_REBUILD_KEYS.has("githubUsername"), false);
	assert.equal(RESCHEDULE_SYNC_KEYS.has("isPeriodicSaveEnabled"), true);
	assert.equal(RESCHEDULE_SYNC_KEYS.has("periodicSaveInterval"), true);
	assert.equal(RESCHEDULE_SYNC_KEYS.has("filename"), false);
});
