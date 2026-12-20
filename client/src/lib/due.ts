/**
 * Due-date helpers.
 *
 * A due date is a CALENDAR DAY stored as `YYYY-MM-DD` (a Postgres `date`), never
 * an instant. That is the whole design decision behind this module: if a due
 * date is stored as a timestamp, "due today" is wrong for every user whose
 * timezone is not the server's — a task due on the 16th reads as overdue at
 * 23:00 on the 15th in Lagos and as still-future at 23:00 on the 16th in
 * Auckland. A user picked a square on a calendar, so a square is what we keep,
 * and "has it passed" is answered against the viewer's own today.
 */

/** Today as `YYYY-MM-DD` in the viewer's LOCAL timezone. */
export function todayISO(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Whole days from `from` to `to`, both `YYYY-MM-DD`. Positive means `to` is
 * later. Parsed through Date.UTC so a DST change between the two days (23- or
 * 25-hour days) cannot turn a whole day into 0.96 of one and round to 0.
 */
export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  const a = Date.UTC(fy, fm - 1, fd);
  const b = Date.UTC(ty, tm - 1, td);
  return Math.round((b - a) / 86_400_000);
}

/**
 * Is this item overdue?
 *
 * A done item is never overdue — finishing something late is finished, and
 * flagging it in red afterwards would punish the user for completing the work.
 * An item due TODAY is not overdue either; the day is not over.
 */
export function isOverdue(dueDate: string | null, done: boolean, today: string): boolean {
  if (!dueDate || done) return false;
  // ISO dates are fixed-width and zero-padded, so a plain string compare is a
  // correct chronological compare — no Date parsing needed for a yes/no.
  return dueDate < today;
}

/**
 * Human label for a due date, relative to `today`:
 * "3 days overdue" · "1 day overdue" · "Due today" · "Due tomorrow" · "Due 16 Dec".
 */
export function dueLabel(dueDate: string, today: string): string {
  const diff = daysBetween(today, dueDate);
  if (diff < 0) {
    const n = Math.abs(diff);
    return n === 1 ? "1 day overdue" : `${n} days overdue`;
  }
  if (diff === 0) return "Due today";
  if (diff === 1) return "Due tomorrow";
  return `Due ${formatDay(dueDate, today)}`;
}

/**
 * `16 Dec`, or `16 Dec 2027` when the date is not in `today`'s year — a bare
 * "16 Dec" on a date eleven months out is actively misleading.
 */
export function formatDay(dueDate: string, today: string): string {
  const [y, m, d] = dueDate.split("-").map(Number);
  // Construct in LOCAL time: `new Date("2026-12-16")` is UTC midnight, which
  // formats as the 15th for anyone west of Greenwich.
  const date = new Date(y, m - 1, d);
  const sameYear = y === Number(today.slice(0, 4));
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}
