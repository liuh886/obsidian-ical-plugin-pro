/**
 * Zero-dependency RFC 5545 VTIMEZONE builder powered by Intl.DateTimeFormat.
 * Works identically across desktop Electron and mobile WebView runtimes.
 */

function getOffsetMinutes(utcMs: number, timeZone: string): number {
	const dtf = new Intl.DateTimeFormat("en-US", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hour12: false,
	});
	const parts = dtf.formatToParts(new Date(utcMs));
	const map: Record<string, number> = {};
	for (const part of parts) {
		if (part.type !== "literal") {
			map[part.type] = Number(part.value);
		}
	}
	const hour = map.hour === 24 ? 0 : map.hour;
	const wallAsUtc = Date.UTC(map.year, map.month - 1, map.day, hour, map.minute, map.second);
	return Math.round((wallAsUtc - utcMs) / 60000);
}

function getTzName(utcMs: number, timeZone: string): string {
	try {
		const parts = new Intl.DateTimeFormat("en-US", {
			timeZone,
			timeZoneName: "short",
		}).formatToParts(new Date(utcMs));
		const name = parts.find((part) => part.type === "timeZoneName")?.value;
		return name || timeZone;
	} catch {
		return timeZone;
	}
}

function formatOffset(offsetMinutes: number): string {
	const sign = offsetMinutes >= 0 ? "+" : "-";
	const abs = Math.abs(offsetMinutes);
	const hours = String(Math.floor(abs / 60)).padStart(2, "0");
	const minutes = String(abs % 60).padStart(2, "0");
	return `${sign}${hours}${minutes}`;
}

function formatLocalDateTime(utcMs: number, offsetMinutes: number): string {
	const d = new Date(utcMs + offsetMinutes * 60000);
	const y = d.getUTCFullYear();
	const m = String(d.getUTCMonth() + 1).padStart(2, "0");
	const day = String(d.getUTCDate()).padStart(2, "0");
	const h = String(d.getUTCHours()).padStart(2, "0");
	const min = String(d.getUTCMinutes()).padStart(2, "0");
	const s = String(d.getUTCSeconds()).padStart(2, "0");
	return `${y}${m}${day}T${h}${min}${s}`;
}

interface Transition {
	utcMs: number;
	fromOffset: number;
	toOffset: number;
	name: string;
	isDaylight: boolean;
}

function findTransitionMinute(lo: number, hi: number, fromOffset: number, timeZone: string): number {
	let low = lo;
	let high = hi;
	while (high - low > 60000) {
		const mid = Math.floor((low + high) / 2 / 60000) * 60000;
		if (getOffsetMinutes(mid, timeZone) === fromOffset) {
			low = mid;
		} else {
			high = mid;
		}
	}
	return high;
}

export function buildVTimezoneLines(timeZone: string, referenceYear: number): string[] {
	const janOffset = getOffsetMinutes(Date.UTC(referenceYear, 0, 1, 12, 0, 0), timeZone);
	const startMs = Date.UTC(referenceYear - 1, 0, 1, 0, 0, 0);
	const endMs = Date.UTC(referenceYear + 2, 0, 1, 0, 0, 0);
	const stepMs = 15 * 24 * 3600000;

	const transitions: Transition[] = [];
	const offsets = new Set<number>([janOffset]);

	let prevMs = startMs;
	let prevOffset = getOffsetMinutes(prevMs, timeZone);
	offsets.add(prevOffset);

	for (let cursor = startMs + stepMs; cursor <= endMs; cursor += stepMs) {
		const curOffset = getOffsetMinutes(cursor, timeZone);
		if (curOffset !== prevOffset) {
			const exactMs = findTransitionMinute(prevMs, cursor, prevOffset, timeZone);
			offsets.add(curOffset);
			transitions.push({
				utcMs: exactMs,
				fromOffset: prevOffset,
				toOffset: curOffset,
				name: getTzName(exactMs + 60000, timeZone),
				isDaylight: curOffset > prevOffset,
			});
		}
		prevMs = cursor;
		prevOffset = curOffset;
	}

	const lines: string[] = [
		"BEGIN:VTIMEZONE",
		`TZID:${timeZone}`,
	];

	if (offsets.size === 1 || transitions.length === 0) {
		const formatted = formatOffset(janOffset);
		lines.push(
			"BEGIN:STANDARD",
			"DTSTART:19700101T000000",
			`TZOFFSETFROM:${formatted}`,
			`TZOFFSETTO:${formatted}`,
			`TZNAME:${getTzName(Date.UTC(referenceYear, 0, 1, 12, 0, 0), timeZone)}`,
			"END:STANDARD",
		);
	} else {
		const standardOffset = Math.min(...offsets);
		for (const tr of transitions) {
			const isDst = tr.toOffset > standardOffset;
			const kind = isDst ? "DAYLIGHT" : "STANDARD";
			lines.push(
				`BEGIN:${kind}`,
				`DTSTART:${formatLocalDateTime(tr.utcMs, tr.fromOffset)}`,
				`TZOFFSETFROM:${formatOffset(tr.fromOffset)}`,
				`TZOFFSETTO:${formatOffset(tr.toOffset)}`,
				`TZNAME:${tr.name}`,
				`END:${kind}`,
			);
		}
	}

	lines.push("END:VTIMEZONE");
	return lines;
}
