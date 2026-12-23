import { PLUGIN_VERSION } from "../version";

export class ICalBuilder {
	private headerLines: string[] = [];
	private timezoneLines: string[] = [];
	private lines: string[] = [];
	private readonly encoder = new TextEncoder();

	constructor() {
		this.headerLines.push("BEGIN:VCALENDAR");
		this.headerLines.push("VERSION:2.0");
		this.headerLines.push(`PRODID:-//liuh886//obsidian-ical-plugin-pro v${PLUGIN_VERSION}//EN`);
		this.headerLines.push("CALSCALE:GREGORIAN");
	}

	public setCalendarName(name: string): this {
		this.headerLines.push(`X-WR-CALNAME:${this.escapeText(name)}`);
		this.headerLines.push(`NAME:${this.escapeText(name)}`);
		return this;
	}

	public setTimezone(tz: string): this {
		this.headerLines.push(`X-WR-TIMEZONE:${tz}`);
		return this;
	}

	public setLastUpdated(date: Date): this {
		const formattedDate = date.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
		this.headerLines.push(`X-WR-DATE:${formattedDate}`);
		this.headerLines.push(`X-WR-CALDESC:${this.escapeText(`Last updated at ${date.toLocaleString()}`)}`);
		return this;
	}

	public setRefreshInterval(minutes: number): this {
		this.headerLines.push(`X-PUBLISHED-TTL:PT${minutes}M`);
		this.headerLines.push(`REFRESH-INTERVAL;VALUE=DURATION:PT${minutes}M`);
		return this;
	}

	public setVTimezone(lines: string[]): this {
		this.timezoneLines = [...lines];
		return this;
	}

	public addProperty(key: string, value: string): this {
		this.lines.push(`${key}:${this.escapeText(value)}`);
		return this;
	}

	public beginEvent(): this {
		this.lines.push("BEGIN:VEVENT");
		return this;
	}

	public endEvent(): this {
		this.lines.push("END:VEVENT");
		return this;
	}

	public beginToDo(): this {
		this.lines.push("BEGIN:VTODO");
		return this;
	}

	public endToDo(): this {
		this.lines.push("END:VTODO");
		return this;
	}

	public addAlarm(minutesBefore: number, summary: string): this {
		this.lines.push("BEGIN:VALARM");
		this.lines.push("ACTION:DISPLAY");
		this.lines.push(`DESCRIPTION:${this.escapeText(summary)}`);
		this.lines.push(`TRIGGER:-PT${minutesBefore}M`);
		this.lines.push("END:VALARM");
		return this;
	}

	public addCategories(categories: string[]): this {
		if (categories.length === 0) return this;
		const escaped = categories.map((category) => this.escapeText(category)).join(",");
		this.lines.push(`CATEGORIES:${escaped}`);
		return this;
	}

	public addEventProperty(key: string, value: string, escape = true): this {
		const escapedValue = escape ? this.escapeText(value) : value;
		this.lines.push(`${key}:${escapedValue}`);
		return this;
	}

	public build(): string {
		const allLines = [...this.headerLines, ...this.timezoneLines, ...this.lines, "END:VCALENDAR"];
		return allLines.map((line) => this.foldLine(line)).join("\r\n") + "\r\n";
	}

	private escapeText(text: string): string {
		if (!text) return "";
		return text
			.replace(/\\/g, "\\\\")
			.replace(/;/g, "\\;")
			.replace(/,/g, "\\,")
			.replace(/\n/g, "\\n")
			.replace(/\r/g, "");
	}

	private foldLine(line: string): string {
		if (this.encoder.encode(line).length <= 75) {
			return line;
		}

		const segments: string[] = [];
		let currentSegment = "";

		for (const character of line) {
			const nextSegment = currentSegment + character;
			const prefixBytes = segments.length === 0 ? 0 : 1;
			if (this.encoder.encode(nextSegment).length + prefixBytes > 75) {
				segments.push(currentSegment);
				currentSegment = character;
				continue;
			}

			currentSegment = nextSegment;
		}

		if (currentSegment.length > 0) {
			segments.push(currentSegment);
		}

		return segments
			.map((segment, index) => (index === 0 ? segment : ` ${segment}`))
			.join("\r\n");
	}
}

/**
 * Deterministic 64-bit FNV-1a-pair hex digest that works identically in Node,
 * Electron, and mobile WebView without Node crypto imports.
 */
export function stableHash(input: string): string {
	let h1 = 0x811c9dc5;
	let h2 = 0x01000193;
	for (let i = 0; i < input.length; i++) {
		const c = input.charCodeAt(i);
		h1 ^= c;
		h1 = Math.imul(h1, 0x01000193);
		h2 ^= c ^ (i & 0xff);
		h2 = Math.imul(h2, 0x85ebca6b);
	}
	return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

/**
 * Computes a semantic fingerprint of an ICS payload by unfolding lines and
 * stripping volatile timestamp headers so unchanged calendars can skip writes.
 */
export function computeSemanticFingerprint(ics: string): string {
	const unfolded = ics.replace(/\r?\n[ \t]/g, "");
	const stableLines = unfolded
		.split(/\r?\n/)
		.filter((line) => line.length > 0)
		.filter((line) => !/^(DTSTAMP|X-WR-DATE|X-WR-CALDESC):/.test(line));
	return stableHash(stableLines.join("\n"));
}
