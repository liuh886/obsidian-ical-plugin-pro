/** Reject rollover dates instead of letting JavaScript silently normalize them. */
export function localCalendarDate(value: string): Date | null {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
	const date = new Date(`${value}T00:00:00`);
	const actual = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
	return Number.isFinite(date.getTime()) && actual === value ? date : null;
}
