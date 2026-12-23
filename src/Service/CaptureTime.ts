import { parseLegacyBeijingCapture } from "./LegacyCaptureAdapter";

export type CaptureTimeResult = {
	summary: string;
	start: Date | null;
	end: Date | null;
	timed: boolean;
	unresolved: boolean;
};

/**
 * Parses generic structured inline capture metadata (`[created::]`, `[start::]`,
 * `[end::]`, `[calendar:: unresolved]`) so recorded time is never confused with
 * the event's actual instant. Falls back to the legacy Beijing prose adapter when
 * no structured `[start::]` field is present.
 */
export function captureTime(summary: string): CaptureTimeResult {
	const unresolved = /\[calendar::\s*unresolved\s*\]/.test(summary);
	summary = summary.replace(/\[calendar::\s*unresolved\s*\]/g, "");
	const values = new Map<string, string[]>();
	const cleaned = summary.replace(/\[(created|start|end)::\s*([^\]]*)\]/g, (_token, key: string, value: string) => {
		values.set(key, [...(values.get(key) ?? []), value.trim()]);
		return "";
	});
	const parse = (key: string): Date | null => {
		const entries = values.get(key);
		if (!entries || entries.length !== 1 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})$/.test(entries[0])) return null;
		const date = new Date(entries[0]);
		if (!Number.isFinite(date.getTime())) return null;
		const offset = entries[0].match(/([+-])(\d{2}):(\d{2})$/);
		const offsetMinutes = offset ? (Number(offset[2]) * 60 + Number(offset[3])) * (offset[1] === "+" ? 1 : -1) : 0;
		const wall = new Date(date.getTime() + offsetMinutes * 60000).toISOString();
		const inputWall = entries[0].replace(/(?:Z|[+-]\d{2}:\d{2})$/, "");
		return wall.startsWith(inputWall.length === 16 ? `${inputWall}:00` : inputWall) ? date : null;
	};
	if (unresolved) return { summary: cleaned.trim(), start: null, end: null, timed: false, unresolved: true };
	if (values.has("start")) {
		const entries = values.get(keyOrStart(values))!;
		const dateOnly = entries.length === 1 && /^\d{4}-\d{2}-\d{2}$/.test(entries[0]);
		const candidate = dateOnly ? new Date(`${entries[0]}T00:00:00`) : parse("start");
		const validDay = !dateOnly || (candidate && `${candidate.getFullYear()}-${String(candidate.getMonth() + 1).padStart(2, "0")}-${String(candidate.getDate()).padStart(2, "0")}` === entries[0]);
		const start = candidate && Number.isFinite(candidate.getTime()) && validDay ? candidate : null;
		const end = parse("end");
		const validEnd = start && end && end > start ? end : null;
		return { summary: cleaned.trim(), start, end: validEnd, timed: !dateOnly && start !== null, unresolved: !start || (values.has("end") && !validEnd) };
	}

	return parseLegacyBeijingCapture(cleaned);
}

function keyOrStart(_values: Map<string, string[]>): string {
	return "start";
}
