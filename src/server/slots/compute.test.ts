import { describe, expect, it } from "vitest";
import { HOUR, MIN } from "~/lib/time";
import { availability, computeSlots, type WeeklyRule } from "./compute";

const weekdays9to5: WeeklyRule[] = [1, 2, 3, 4, 5].map((weekday) => ({
  weekday,
  startMin: 9 * 60,
  endMin: 17 * 60,
}));
const iso = (ms: number) => new Date(ms).toISOString();

describe("availability", () => {
  it("expands weekly rules in the schedule timezone", () => {
    // Mon 2026-12-07 in Berlin (UTC+1): 09:00 local = 08:00Z
    const av = availability({
      timezone: "Europe/Berlin",
      rules: weekdays9to5,
      overrides: [],
      from: Date.parse("2026-12-07T00:00:00Z"),
      to: Date.parse("2026-12-08T00:00:00Z"),
    });
    expect(av.map((i) => [iso(i.start), iso(i.end)])).toContainEqual([
      "2026-12-07T08:00:00.000Z",
      "2026-12-07T16:00:00.000Z",
    ]);
  });

  it("override with null removes the day, override with hours replaces it", () => {
    const base = {
      timezone: "UTC",
      rules: weekdays9to5,
      from: Date.parse("2026-12-07T00:00:00Z"),
      to: Date.parse("2026-12-09T00:00:00Z"),
    };
    const av = availability({
      ...base,
      overrides: [
        { date: "2026-12-07", startMin: null, endMin: null },
        { date: "2026-12-08", startMin: 13 * 60, endMin: 14 * 60 },
      ],
    });
    const days = av.map((i) => iso(i.start).slice(0, 10));
    expect(days).not.toContain("2026-12-07");
    expect(av.find((i) => iso(i.start).startsWith("2026-12-08"))).toEqual({
      start: Date.parse("2026-12-08T13:00:00Z"),
      end: Date.parse("2026-12-08T14:00:00Z"),
    });
  });

  it("handles DST spring forward (US, 2026-03-08)", () => {
    const sundayRule = [{ weekday: 0, startMin: 9 * 60, endMin: 10 * 60 }];
    const av = availability({
      timezone: "America/New_York",
      rules: sundayRule,
      overrides: [],
      from: Date.parse("2026-03-01T00:00:00Z"),
      to: Date.parse("2026-03-09T00:00:00Z"),
    });
    // Before DST: 09:00 EST = 14:00Z. After: 09:00 EDT = 13:00Z
    expect(av.map((i) => iso(i.start))).toEqual(["2026-03-01T14:00:00.000Z", "2026-03-08T13:00:00.000Z"]);
  });

  it("handles DST fall back (EU, 2026-10-25)", () => {
    const av = availability({
      timezone: "Europe/London",
      rules: [{ weekday: 0, startMin: 0, endMin: 24 * 60 }],
      overrides: [],
      from: Date.parse("2026-10-25T00:00:00Z"),
      to: Date.parse("2026-10-25T12:00:00Z"),
    });
    const day = av.find((i) => i.start === Date.parse("2026-10-24T23:00:00Z"));
    // A 25-hour day: BST midnight (23:00Z prev day) to GMT midnight (00:00Z next day)
    expect(day?.end).toBe(Date.parse("2026-10-26T00:00:00Z"));
  });
});

describe("computeSlots", () => {
  const monday = "2026-12-07";
  const base = {
    timezone: "UTC",
    rules: weekdays9to5,
    overrides: [],
    busy: [],
    durationMin: 30,
    from: Date.parse(`${monday}T00:00:00Z`),
    to: Date.parse(`${monday}T23:59:00Z`),
    now: Date.parse("2026-12-01T00:00:00Z"),
  };

  it("gives 16 half-hour slots in a 9–5 day", () => {
    const s = computeSlots(base);
    expect(s).toHaveLength(16);
    expect(iso(s[0] as number)).toBe("2026-12-07T09:00:00.000Z");
    expect(iso(s.at(-1) as number)).toBe("2026-12-07T16:30:00.000Z");
  });

  it("removes slots that overlap busy time", () => {
    const s = computeSlots({
      ...base,
      busy: [{ start: Date.parse(`${monday}T10:15:00Z`), end: Date.parse(`${monday}T11:00:00Z`) }],
    });
    const times = s.map((x) => iso(x).slice(11, 16));
    expect(times).not.toContain("10:00");
    expect(times).not.toContain("10:30");
    expect(times).toContain("09:30");
    expect(times).toContain("11:00");
  });

  it("applies buffers around the new meeting", () => {
    const s = computeSlots({
      ...base,
      bufferAfterMin: 15,
      busy: [{ start: Date.parse(`${monday}T10:00:00Z`), end: Date.parse(`${monday}T10:30:00Z`) }],
    });
    const times = s.map((x) => iso(x).slice(11, 16));
    // 09:30–10:00 + 15 min after would run into the 10:00 meeting
    expect(times).not.toContain("09:30");
    expect(times).toContain("09:00");
  });

  it("respects minimum notice and booking window", () => {
    const now = Date.parse(`${monday}T09:10:00Z`);
    const s = computeSlots({ ...base, now, minNoticeMin: 60 });
    expect(iso(s[0] as number)).toBe("2026-12-07T10:30:00.000Z");
    const none = computeSlots({ ...base, now: Date.parse("2026-11-01T00:00:00Z"), windowDays: 30 });
    expect(none).toEqual([]);
  });

  it("uses a custom slot interval", () => {
    const s = computeSlots({ ...base, durationMin: 60, intervalMin: 15 });
    expect(iso(s[1] as number)).toBe("2026-12-07T09:15:00.000Z");
    expect(iso(s.at(-1) as number)).toBe("2026-12-07T16:00:00.000Z");
  });

  it("enforces a daily cap", () => {
    const s = computeSlots({
      ...base,
      dailyCap: 2,
      existingStarts: [Date.parse(`${monday}T09:00:00Z`), Date.parse(`${monday}T12:00:00Z`)],
    });
    expect(s).toEqual([]);
  });

  it("works for a booker far away (Auckland schedule, results in UTC)", () => {
    const s = computeSlots({
      ...base,
      timezone: "Pacific/Auckland",
      from: Date.parse("2026-12-06T00:00:00Z"),
      to: Date.parse("2026-12-08T00:00:00Z"),
    });
    // Mon 09:00 NZDT (UTC+13) = Sun 20:00Z
    expect(s.map(iso)).toContain("2026-12-06T20:00:00.000Z");
    expect(s.length).toBeGreaterThan(0);
  });

  it("allows availability that crosses midnight via two rules", () => {
    const s = computeSlots({
      ...base,
      rules: [
        { weekday: 1, startMin: 23 * 60, endMin: 24 * 60 },
        { weekday: 2, startMin: 0, endMin: 60 },
      ],
      durationMin: 60,
      intervalMin: 30,
      to: Date.parse("2026-12-08T02:00:00Z"),
    });
    expect(s.map(iso)).toContain("2026-12-07T23:30:00.000Z");
    expect(s[0]).toBe(Date.parse(`${monday}T23:00:00Z`));
    expect(s).toHaveLength(3);
    expect(s.every((x) => x % (30 * MIN) === 0)).toBe(true);
    expect((s.at(-1) as number) + HOUR).toBe(Date.parse("2026-12-08T01:00:00Z"));
  });
});
