// Weekly recurrence. Pure functions, no Chrome APIs.
//
// A repeating meeting is ONE record. Its joinAt/leaveAt always describe the *next* occurrence;
// when an occurrence ends, the lifecycle asks nextOccurrence() for the one after it and the same
// record goes back to Scheduled. The time of day comes from joinAt, so it never drifts, and
// occurrences are built from local calendar fields, so daylight-saving changes keep the wall-clock time.

/** Monday-first display order, with JavaScript's getDay() numbers (Sunday = 0). */
export const WEEKDAYS = Object.freeze([
  { day: 1, short: 'Mon', long: 'Monday' },
  { day: 2, short: 'Tue', long: 'Tuesday' },
  { day: 3, short: 'Wed', long: 'Wednesday' },
  { day: 4, short: 'Thu', long: 'Thursday' },
  { day: 5, short: 'Fri', long: 'Friday' },
  { day: 6, short: 'Sat', long: 'Saturday' },
  { day: 0, short: 'Sun', long: 'Sunday' },
]);

/** Clean a list of weekday numbers: integers 0-6, unique, Monday-first. */
export function normalizeDays(days) {
  const set = new Set((Array.isArray(days) ? days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
  return WEEKDAYS.map((w) => w.day).filter((d) => set.has(d));
}

/**
 * The first occurrence strictly after `after`.
 * @param rule {joinAt: epoch ms (only its time of day is used), days: number[], until: epoch ms|null, leaveOffsetMs: number|null}
 * @returns {{joinAt:number, leaveAt:number|null}|null}  null when there is none (no days, or past the end date)
 */
export function nextOccurrence(rule, after) {
  const days = normalizeDays(rule.days);
  if (!days.length || !Number.isFinite(rule.joinAt) || !Number.isFinite(after)) return null;
  const ref = new Date(rule.joinAt);
  const start = new Date(after);
  for (let i = 0; i <= 8; i += 1) {
    const cand = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, ref.getHours(), ref.getMinutes(), 0, 0);
    const t = cand.getTime();
    if (t <= after || !days.includes(cand.getDay())) continue;
    if (rule.until != null && t > rule.until) return null;
    const offset = Number.isFinite(rule.leaveOffsetMs) ? rule.leaveOffsetMs : null;
    return { joinAt: t, leaveAt: offset === null ? null : t + offset };
  }
  return null;
}

/** "Mon, Wed, Fri", "Weekdays", "Every day". */
export function describeDays(days) {
  const d = normalizeDays(days);
  if (d.length === 7) return 'Every day';
  if (d.join() === '1,2,3,4,5') return 'Weekdays';
  if (d.join() === '6,0') return 'Weekends';
  return WEEKDAYS.filter((w) => d.includes(w.day)).map((w) => w.short).join(', ');
}
