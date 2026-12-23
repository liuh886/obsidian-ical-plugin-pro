export type LegacyCaptureResult = {
	summary: string;
	start: Date | null;
	end: Date | null;
	timed: boolean;
	unresolved: boolean;
};

/**
 * Legacy compatibility adapter for historical capture lines that prefixed
 * recorded time with `⏳` followed by a complete Chinese Beijing timestamp
 * (e.g. `2026年10月14日，北京时间下午15：00`).
 */
export function parseLegacyBeijingCapture(cleaned: string): LegacyCaptureResult {
	const legacy = cleaned.match(/(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日[，,\s]*北京时间\s*(上午|下午|中午)?\s*(\d{1,2})[:：](\d{2})(?![\d:：])/);
	if (!legacy) return { summary: cleaned.trim(), start: null, end: null, timed: false, unresolved: false };

	let hour = Number(legacy[5]);
	if ((legacy[4] === "上午" && hour > 11) || (legacy[4] === "中午" && hour !== 12)) {
		return { summary: cleaned.trim(), start: null, end: null, timed: false, unresolved: true };
	}
	if (legacy[4] === "下午" && hour > 0 && hour < 12) hour += 12;

	const [year, month, day] = legacy.slice(1, 4).map(Number);
	const minute = Number(legacy[6]);
	const local = new Date(Date.UTC(year, month - 1, day, hour, minute));
	if (
		hour > 23
		|| minute > 59
		|| local.getUTCFullYear() !== year
		|| local.getUTCMonth() !== month - 1
		|| local.getUTCDate() !== day
	) {
		return { summary: cleaned.trim(), start: null, end: null, timed: false, unresolved: true };
	}

	const start = new Date(local.getTime() - 8 * 3600000);
	const tail = cleaned.slice((legacy.index ?? 0) + legacy[0].length);
	let end: Date | null = null;
	const range = tail.match(/^\s*(?:-|–|~|～|至|到)\s*(上午|下午|中午)?\s*(\d{1,2})[:：](\d{2})(?![\d:：])/);
	if (range) {
		let endHour = Number(range[2]);
		const endMinute = Number(range[3]);
		const period = range[1] ?? legacy[4];
		if (period === "下午" && endHour > 0 && endHour < 12) endHour += 12;
		if (
			endHour > 23
			|| endMinute > 59
			|| (period === "上午" && endHour > 11)
			|| (period === "中午" && endHour !== 12)
			|| /结束|持续|时长|小时|分钟|\d{1,2}[:：]\d{2}|\d{4}[年/-]\d/.test(tail.slice(range[0].length))
		) {
			return { summary: cleaned.trim(), start: null, end: null, timed: false, unresolved: true };
		}
		end = new Date(Date.UTC(year, month - 1, day, endHour, endMinute) - 8 * 3600000);
		if (end < start) {
			if (hour < 18 || endHour > 6) {
				return { summary: cleaned.trim(), start: null, end: null, timed: false, unresolved: true };
			}
			end = new Date(end.getTime() + 86400000);
		}
		if (end.getTime() === start.getTime()) {
			return { summary: cleaned.trim(), start: null, end: null, timed: false, unresolved: true };
		}
	} else if (/结束|持续|时长|小时|分钟|\d{1,2}[:：]\d{2}|\d{4}[年/-]\d/.test(tail)) {
		return { summary: cleaned.trim(), start: null, end: null, timed: false, unresolved: true };
	}

	const withoutCapture = cleaned.replace(/^⏳\s*\d{4}-\d{2}-\d{2}\s+\d{1,2}:\d{2}\s*/, "");
	return {
		summary: withoutCapture.replace(legacy[0], "").replace(range?.[0] ?? /$^/, "").trim(),
		start,
		end,
		timed: true,
		unresolved: false,
	};
}
