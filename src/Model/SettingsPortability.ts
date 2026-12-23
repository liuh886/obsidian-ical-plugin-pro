import { DEFAULT_SETTINGS, Settings, migrateSettings, prepareSettingsForSave } from "./Settings";

export interface ParsedGistReference {
	gistId: string;
	username?: string;
	filename?: string;
}

export interface SettingsBackupPayload {
	format: "ical-pro-settings";
	schemaVersion: 1;
	exportedAt: string;
	includesToken: false;
	settings: Omit<Settings, "githubPersonalAccessToken">;
}

export interface ParsedSettingsImport {
	settings: Settings;
	importedToken: boolean;
	preservedExistingToken: boolean;
}

const GIST_ID_PATTERN = /^[a-f0-9]{10,64}$/i;
const COMMIT_SHA_PATTERN = /^[a-f0-9]{40}$/i;
const GITHUB_USERNAME_PATTERN = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38})$/;
const RESERVED_GIST_SEGMENTS = new Set(["discover", "starred", "forked", "gists", "raw"]);
const LEGACY_KEYS = ["isIncludeLinkInDescription", "saveFileName", "saveFileExtension"] as const;
const ALLOWED_SETTING_KEYS = new Set<string>([...Object.keys(DEFAULT_SETTINGS), ...LEGACY_KEYS]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidUsername(segment: string): boolean {
	return GITHUB_USERNAME_PATTERN.test(segment) && !RESERVED_GIST_SEGMENTS.has(segment.toLowerCase());
}

function safeDecodeURIComponent(value: string): string | undefined {
	try {
		const decoded = decodeURIComponent(value).trim();
		return decoded.length > 0 ? decoded : undefined;
	} catch {
		return undefined;
	}
}

export function parseGistUrlInput(input: string): ParsedGistReference | null {
	const trimmed = input.trim();
	if (!trimmed) return null;

	const hasScheme = /^https?:\/\//i.test(trimmed);
	const isSchemelessGist = /^(?:gist\.github\.com|gist\.githubusercontent\.com|api\.github\.com\/gists)\//i.test(trimmed);
	if (!hasScheme && !isSchemelessGist) {
		return null;
	}

	let url: URL;
	try {
		url = new URL(hasScheme ? trimmed : `https://${trimmed}`);
	} catch {
		return null;
	}

	const host = url.hostname.toLowerCase();
	const segments = url.pathname.split("/").filter((segment) => segment.length > 0);
	if (segments.length === 0) return null;

	if (host === "gist.github.com") {
		if (segments.length >= 2 && isValidUsername(segments[0]) && GIST_ID_PATTERN.test(segments[1])) {
			return {
				username: segments[0],
				gistId: segments[1],
			};
		}
		if (GIST_ID_PATTERN.test(segments[0])) {
			return {
				gistId: segments[0],
			};
		}
		return null;
	}

	if (host === "gist.githubusercontent.com") {
		if (segments.length < 2 || !isValidUsername(segments[0]) || !GIST_ID_PATTERN.test(segments[1])) {
			return null;
		}
		const reference: ParsedGistReference = {
			username: segments[0],
			gistId: segments[1],
		};
		if (segments[2]?.toLowerCase() === "raw") {
			if (segments.length >= 5 && COMMIT_SHA_PATTERN.test(segments[3])) {
				const filename = safeDecodeURIComponent(segments[4]);
				if (filename) reference.filename = filename;
			} else if (segments.length >= 4 && !COMMIT_SHA_PATTERN.test(segments[3])) {
				const filename = safeDecodeURIComponent(segments[3]);
				if (filename) reference.filename = filename;
			}
		}
		return reference;
	}

	if (host === "api.github.com") {
		if (segments.length >= 2 && segments[0].toLowerCase() === "gists" && GIST_ID_PATTERN.test(segments[1])) {
			return {
				gistId: segments[1],
			};
		}
		return null;
	}

	return null;
}

export function exportSettingsJson(settings: Settings, now: Date = new Date()): string {
	const canonical = prepareSettingsForSave(settings);
	const { githubPersonalAccessToken: _redacted, ...redactedSettings } = canonical;

	const payload: SettingsBackupPayload = {
		format: "ical-pro-settings",
		schemaVersion: 1,
		exportedAt: now.toISOString(),
		includesToken: false,
		settings: redactedSettings,
	};

	return JSON.stringify(payload, null, 2);
}

export function parseSettingsImport(rawJson: string, currentSettings: Settings): ParsedSettingsImport {
	let parsed: unknown;
	try {
		parsed = JSON.parse(rawJson);
	} catch {
		throw new Error("Invalid JSON syntax.");
	}

	if (!isPlainObject(parsed)) {
		throw new Error("Expected a JSON object containing iCal Pro settings.");
	}

	const candidate = parsed.format === "ical-pro-settings" && isPlainObject(parsed.settings)
		? parsed.settings
		: parsed;

	const filtered: Record<string, unknown> = {};
	let recognizedCount = 0;

	for (const [key, value] of Object.entries(candidate)) {
		if (key === "_taskIdentityState" || key === "_syncHistory") {
			continue;
		}
		if (ALLOWED_SETTING_KEYS.has(key)) {
			filtered[key] = value;
			recognizedCount++;
		}
	}

	if (recognizedCount === 0) {
		throw new Error("No recognized iCal Pro settings found in the JSON.");
	}

	const rawToken = typeof filtered.githubPersonalAccessToken === "string"
		? filtered.githubPersonalAccessToken.trim()
		: "";

	let importedToken = false;
	let preservedExistingToken = false;

	if (rawToken.length > 0) {
		filtered.githubPersonalAccessToken = rawToken;
		importedToken = true;
	} else {
		delete filtered.githubPersonalAccessToken;
		filtered.githubPersonalAccessToken = currentSettings.githubPersonalAccessToken;
		preservedExistingToken = currentSettings.githubPersonalAccessToken.trim().length > 0;
	}

	const migrated = migrateSettings(filtered as Partial<Settings>);

	return {
		settings: migrated,
		importedToken,
		preservedExistingToken,
	};
}
