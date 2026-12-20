import { describe, expect, it } from "vitest";
import { daysBetween, dueLabel, formatDay, isOverdue, todayISO } from "./due";

// The overdue rule is the one place this feature can be subtly wrong in a way
// nobody notices until a judge in another timezone sees the wrong colour, so
// each boundary is pinned here.
describe("isOverdue", () => {
  const today = "2026-12-11";

  it("flags an open item whose date has passed", () => {
    expect(isOverdue("2026-12-10", false, today)).toBe(true);
    expect(isOverdue("2026-01-01", false, today)).toBe(true);
  });

  it("does not flag an item due today — the day is not over", () => {
    expect(isOverdue("2026-12-11", false, today)).toBe(false);
  });

  it("does not flag a future date", () => {
    expect(isOverdue("2026-12-12", false, today)).toBe(false);
    expect(isOverdue("2027-06-01", false, today)).toBe(false);
  });

  it("never flags a done item, even long past its date", () => {
    expect(isOverdue("2020-01-01", true, today)).toBe(false);
    expect(isOverdue("2026-12-10", true, today)).toBe(false);
  });

  it("treats no date as never overdue", () => {
    expect(isOverdue(null, false, today)).toBe(false);
  });

  // A string compare must be chronological, which only holds for fixed-width
  // zero-padded ISO dates. Pin the case that would break a naive compare: a
  // single-digit month/day must still sort before a double-digit one.
  it("compares correctly across month and day boundaries", () => {
    expect(isOverdue("2026-09-30", false, "2026-10-01")).toBe(true);
    expect(isOverdue("2026-10-01", false, "2026-09-30")).toBe(false);
    expect(isOverdue("2026-12-09", false, "2026-12-10")).toBe(true);
  });
});

describe("todayISO", () => {
  it("formats the local calendar day, zero-padded", () => {
    // Constructed with LOCAL components: this must be the local day, not UTC's.
    expect(todayISO(new Date(2026, 0, 5, 23, 30))).toBe("2026-01-05");
    expect(todayISO(new Date(2026, 11, 11, 0, 5))).toBe("2026-12-11");
  });

  it("does not use the UTC date, which can be a different day", () => {
    // 23:30 local on the 5th is already the 6th in UTC for a negative offset.
    // A UTC-based helper would return "2026-01-06" and mark the user's evening
    // as tomorrow.
    const lateEvening = new Date(2026, 0, 5, 23, 30);
    expect(todayISO(lateEvening)).toBe("2026-01-05");
  });
});

describe("daysBetween", () => {
  it("counts whole days and signs them", () => {
    expect(daysBetween("2026-12-11", "2026-12-11")).toBe(0);
    expect(daysBetween("2026-12-11", "2026-12-12")).toBe(1);
    expect(daysBetween("2026-12-11", "2026-12-10")).toBe(-1);
    expect(daysBetween("2026-01-01", "2026-12-31")).toBe(364);
  });

  // A DST transition makes a real day 23 or 25 hours long. Dividing raw
  // milliseconds would yield 0.96 of a day and round to 0, so the difference
  // here is computed over UTC midnights and must stay exact.
  it("survives a daylight-saving transition without losing a day", () => {
    expect(daysBetween("2026-03-28", "2026-03-29")).toBe(1);
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
    expect(daysBetween("2026-10-24", "2026-10-25")).toBe(1);
  });
});

describe("dueLabel", () => {
  const today = "2026-12-11";

  it("says how many days late an overdue item is, in the singular and plural", () => {
    expect(dueLabel("2026-12-10", today)).toBe("1 day overdue");
    expect(dueLabel("2026-12-08", today)).toBe("3 days overdue");
  });

  it("reads naturally for today and tomorrow", () => {
    expect(dueLabel("2026-12-11", today)).toBe("Due today");
    expect(dueLabel("2026-12-12", today)).toBe("Due tomorrow");
  });

  it("names the day for anything further out", () => {
    // Locale-agnostic on purpose: formatDay follows the VIEWER's locale, so the
    // label reads "16 Dec" in en-GB and "Dec 16" in en-US. Asserting one
    // ordering would make this test a locale test rather than a logic test.
    const label = dueLabel("2026-12-16", today);
    expect(label).toMatch(/^Due /);
    expect(label).toContain("16");
    expect(label).toContain("Dec");
  });
});

describe("formatDay", () => {
  const today = "2026-12-11";

  it("omits the year within the current year", () => {
    expect(formatDay("2026-12-16", today)).not.toMatch(/2026/);
  });

  it("includes the year when the date falls outside the current year", () => {
    // A bare "16 Dec" eleven months out would read as next week.
    expect(formatDay("2027-12-16", today)).toMatch(/2027/);
  });

  it("does not shift the day backwards through a UTC parse", () => {
    // new Date("2026-12-01") parses as UTC midnight, which formats as the 30th
    // of November west of Greenwich. Building it from local components keeps
    // the day the user actually picked.
    const label = formatDay("2026-12-01", today);
    expect(label).toContain("1");
    expect(label).toContain("Dec");
    expect(label).not.toContain("30");
    expect(label).not.toContain("Nov");
  });
});
