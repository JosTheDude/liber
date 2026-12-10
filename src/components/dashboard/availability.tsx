"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CalendarOff, CopyCheck, Plus, Trash2, X } from "lucide-react";
import * as React from "react";
import { Skeleton } from "skullet/react";
import { toast } from "sonner";
import { Button, Field, Input, Segmented, Select } from "~/components/kit";
import { TimezoneSelect } from "~/components/timezone-select";
import { Calendar } from "~/components/ui/calendar";
import { type ButtonStatusState, MorphingButton } from "~/components/ui/MorphingButton";
import { SettleModal } from "~/components/ui/SettleModal";
import { StretchSwitch } from "~/components/ui/StretchSwitch";
import { hhmmToMinutes, minutesToHHMM } from "~/lib/format";
import { motionTransitions } from "~/lib/motion-tokens";
import { cn } from "~/lib/utils";
import { api, type RouterOutputs } from "~/trpc/react";

type Schedule = RouterOutputs["owner"]["schedules"][number];
type Range = { startMin: number; endMin: number };
type Draft = {
  id: string | null;
  name: string;
  timezone: string;
  isDefault: boolean;
  holidayCountry: string | null;
  week: Range[][]; // index = weekday (0 Sunday)
  overrides: { date: string; ranges: Range[] }[]; // empty ranges = unavailable
};

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

function toDraft(s: Schedule): Draft {
  const week: Range[][] = Array.from({ length: 7 }, () => []);
  for (const r of [...s.rules].sort((a, b) => a.startMin - b.startMin))
    week[r.weekday]!.push({ startMin: r.startMin, endMin: r.endMin });
  const byDate = new Map<string, Range[]>();
  for (const o of s.overrides) {
    const list = byDate.get(o.date) ?? [];
    if (o.startMin != null && o.endMin != null) list.push({ startMin: o.startMin, endMin: o.endMin });
    byDate.set(o.date, list);
  }
  return {
    id: s.id,
    name: s.name,
    timezone: s.timezone,
    isDefault: s.isDefault,
    holidayCountry: s.holidayCountry,
    week,
    overrides: [...byDate.entries()]
      .map(([date, ranges]) => ({ date, ranges }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

const SAMPLE: Draft = {
  id: "x",
  name: "Working hours",
  timezone: "Europe/Berlin",
  isDefault: true,
  holidayCountry: null,
  week: Array.from({ length: 7 }, (_, i) => (i > 0 && i < 6 ? [{ startMin: 540, endMin: 1020 }] : [])),
  overrides: [],
};

export function AvailabilityPage() {
  const q = api.owner.schedules.useQuery();
  const [selected, setSelected] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<Draft | null>(null);

  React.useEffect(() => {
    if (!q.data?.length) return;
    // A new, unsaved schedule has no row yet; don't snap back to an existing one.
    if (selected === "new") return;
    const pick = q.data.find((s) => s.id === selected) ?? q.data.find((s) => s.isDefault) ?? q.data[0]!;
    if (!draft || draft.id !== pick.id) {
      setSelected(pick.id);
      setDraft(toDraft(pick));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data, selected]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Availability</h1>
          <p className="mt-1 text-sm text-neutral-500">
            The hours people can book. Busy time on your calendars is removed automatically.
          </p>
        </div>
      </div>

      {q.data && q.data.length > 0 ? (
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Segmented
            value={selected ?? ""}
            onChange={(id) => {
              const s = q.data.find((x) => x.id === id);
              if (s) {
                setSelected(id);
                setDraft(toDraft(s));
              }
            }}
            options={q.data.map((s) => ({ value: s.id, label: s.name }))}
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSelected("new");
              setDraft({
                ...SAMPLE,
                id: null,
                name: "New schedule",
                isDefault: false,
                timezone: draft?.timezone ?? SAMPLE.timezone,
              });
            }}
          >
            <Plus className="size-3.5" /> New schedule
          </Button>
        </div>
      ) : null}

      <div className="mt-6">
        <Skeleton data={draft} sample={SAMPLE} label="Loading schedule">
          {(d) => (
            <Editor
              key={d.id ?? "new"}
              initial={d}
              onSaved={(id) => setSelected(id)}
              canDelete={(q.data?.length ?? 0) > 1 && !!d.id}
            />
          )}
        </Skeleton>
      </div>
    </div>
  );
}

function Editor({
  initial,
  onSaved,
  canDelete,
}: {
  initial: Draft;
  onSaved: (id: string) => void;
  canDelete: boolean;
}) {
  const [d, setD] = React.useState(initial);
  // What's saved right now; the save bar shows only when the draft differs from it.
  const [baseline, setBaseline] = React.useState(initial);
  const [status, setStatus] = React.useState<ButtonStatusState>("idle");
  const [overrideOpen, setOverrideOpen] = React.useState(false);
  const utils = api.useUtils();
  const save = api.owner.saveSchedule.useMutation();
  const del = api.owner.deleteSchedule.useMutation({
    onSuccess: async () => {
      toast.success("Schedule deleted");
      await utils.owner.schedules.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const dirty = JSON.stringify(d) !== JSON.stringify(baseline);

  const setDay = (wd: number, ranges: Range[]) => setD({ ...d, week: d.week.map((r, i) => (i === wd ? ranges : r)) });

  const onSave = async () => {
    for (const day of [...d.week, ...d.overrides.map((o) => o.ranges)])
      if (day.some((r) => r.endMin <= r.startMin)) return toast.error("Each end time must be after its start");
    setStatus("loading");
    try {
      const r = await save.mutateAsync({
        id: d.id,
        name: d.name,
        timezone: d.timezone,
        isDefault: d.isDefault,
        holidayCountry: d.holidayCountry,
        rules: d.week.flatMap((ranges, weekday) => ranges.map((x) => ({ weekday, ...x }))),
        overrides: d.overrides.flatMap((o): { date: string; startMin: number | null; endMin: number | null }[] =>
          o.ranges.length
            ? o.ranges.map((x) => ({ date: o.date, ...x }))
            : [{ date: o.date, startMin: null, endMin: null }],
        ),
      });
      setStatus("success");
      setBaseline(d);
      await utils.owner.schedules.invalidate();
      onSaved(r.id);
      setTimeout(() => setStatus("idle"), 1200);
    } catch (e) {
      setStatus("error");
      toast.error(e instanceof Error ? e.message : "Couldn't save");
      setTimeout(() => setStatus("idle"), 1500);
    }
  };

  return (
    <div className="space-y-6">
      <section className="surface p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Name" htmlFor="sname">
            <Input id="sname" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
          </Field>
          <Field label="Time zone">
            <TimezoneSelect value={d.timezone} onChange={(timezone) => setD({ ...d, timezone })} className="w-full" />
          </Field>
          <StretchSwitch
            checked={d.isDefault}
            onChange={(isDefault) => setD({ ...d, isDefault })}
            label={<span className="text-sm">Default</span>}
            className="h-10"
          />
        </div>
        {canDelete ? (
          <div className="mt-4 flex justify-end border-neutral-100 border-t pt-3 dark:border-neutral-800">
            <Button
              variant="ghost"
              size="sm"
              className="text-red-600 hover:text-red-700 dark:text-red-400"
              onClick={() => d.id && confirm(`Delete “${d.name}”?`) && del.mutate({ id: d.id })}
            >
              <Trash2 className="size-3.5" /> Delete schedule
            </Button>
          </div>
        ) : null}
      </section>

      <section className="surface divide-y divide-neutral-100 dark:divide-neutral-800">
        <div className="flex items-center justify-between px-5 py-4 sm:px-6">
          <h2 className="font-semibold tracking-tight">Weekly hours</h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const mon = d.week[1] ?? [];
              setD({ ...d, week: d.week.map((r, i) => (i >= 1 && i <= 5 ? mon.map((x) => ({ ...x })) : r)) });
              toast.success("Monday's hours copied to weekdays");
            }}
          >
            <CopyCheck className="size-3.5" /> Copy Monday to weekdays
          </Button>
        </div>
        {ORDER.map((wd) => (
          <DayRow key={wd} label={DAYS[wd]!} ranges={d.week[wd]!} onChange={(r) => setDay(wd, r)} />
        ))}
      </section>

      <Holidays
        country={d.holidayCountry}
        timezone={d.timezone}
        onCountry={(holidayCountry) => setD({ ...d, holidayCountry })}
        overrides={d.overrides}
        onWork={(date) => {
          const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
          const ranges = (d.week[weekday] ?? []).map((r) => ({ ...r }));
          if (!ranges.length) return toast.message("You don't work that weekday anyway");
          setD({
            ...d,
            overrides: [...d.overrides.filter((x) => x.date !== date), { date, ranges }].sort((a, b) =>
              a.date.localeCompare(b.date),
            ),
          });
        }}
      />

      <section className="surface p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold tracking-tight">Date overrides</h2>
            <p className="mt-0.5 text-sm text-neutral-500">Days off, or different hours on a specific date.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setOverrideOpen(true)}>
            <Plus className="size-3.5" /> Add date
          </Button>
        </div>
        <ul className="mt-4 space-y-2">
          <AnimatePresence initial={false}>
            {d.overrides.map((o) => (
              <motion.li
                key={o.date}
                layout
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={motionTransitions.springGentle}
                className="overflow-hidden"
              >
                <div className="flex items-center gap-3 rounded-xl border border-neutral-200 px-3 py-2.5 text-sm dark:border-neutral-800">
                  <span className="w-40 font-medium">
                    {new Intl.DateTimeFormat("en", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                      timeZone: "UTC",
                    }).format(new Date(`${o.date}T00:00:00Z`))}
                  </span>
                  <span className="flex-1 text-neutral-500">
                    {o.ranges.length
                      ? o.ranges.map((r) => `${minutesToHHMM(r.startMin)}–${minutesToHHMM(r.endMin)}`).join(", ")
                      : "Unavailable"}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Remove override"
                    onClick={() => setD({ ...d, overrides: d.overrides.filter((x) => x.date !== o.date) })}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
          {d.overrides.length === 0 ? <li className="text-sm text-neutral-400">None yet.</li> : null}
        </ul>
      </section>

      <AnimatePresence initial={false}>
        {dirty || !d.id || status !== "idle" ? (
          <motion.div
            key="savebar"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={motionTransitions.springGentle}
            className="sticky bottom-4 z-10 flex items-center justify-between gap-2 rounded-2xl border border-neutral-200 bg-white/90 p-2 pl-4 shadow-lg backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-900/90"
          >
            <span className="text-sm text-neutral-600 dark:text-neutral-300">
              {d.id ? "Unsaved changes" : "New schedule, not saved yet"}
            </span>
            <div className="flex gap-2">
              {dirty && d.id ? (
                <Button variant="ghost" onClick={() => setD(baseline)}>
                  Discard
                </Button>
              ) : null}
              <MorphingButton
                status={status}
                onClick={onSave}
                idleText={d.id ? "Save" : "Create"}
                loadingText="Saving"
                successText="Saved"
                errorText="Error"
                className="h-9 min-w-24 rounded-[10px]"
              />
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <OverrideModal
        open={overrideOpen}
        onClose={() => setOverrideOpen(false)}
        taken={new Set(d.overrides.map((o) => o.date))}
        onAdd={(o) => {
          setD({
            ...d,
            overrides: [...d.overrides.filter((x) => x.date !== o.date), o].sort((a, b) =>
              a.date.localeCompare(b.date),
            ),
          });
          setOverrideOpen(false);
        }}
      />
    </div>
  );
}

/** Guess a holiday country from the browser locale ("en-US" → US). */
function guessCountry() {
  try {
    const region = new Intl.Locale(navigator.language).maximize().region;
    return region && /^[A-Z]{2}$/.test(region) ? region : "US";
  } catch {
    return "US";
  }
}

function Holidays({
  country,
  timezone,
  onCountry,
  overrides,
  onWork,
}: {
  country: string | null;
  timezone: string;
  onCountry: (c: string | null) => void;
  overrides: { date: string; ranges: Range[] }[];
  onWork: (date: string) => void;
}) {
  const countries = api.owner.holidayCountries.useQuery(undefined, { enabled: !!country, staleTime: Infinity });
  const list = api.owner.holidays.useQuery(
    { country: country ?? "US", timezone },
    { enabled: !!country, staleTime: 60 * 60_000 },
  );
  const [showAll, setShowAll] = React.useState(false);
  const byDate = new Map(overrides.map((o) => [o.date, o]));
  const items = list.data ?? [];
  const shown = showAll ? items : items.slice(0, 5);
  return (
    <section className="surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold tracking-tight">Public holidays</h2>
          <p className="mt-0.5 text-sm text-neutral-500">
            Take national holidays off. Federal holidays only for the US, no state ones.
          </p>
        </div>
        <StretchSwitch
          checked={!!country}
          onChange={(on) => onCountry(on ? guessCountry() : null)}
          label={<span className="sr-only">Take public holidays off</span>}
        />
      </div>
      <AnimatePresence initial={false}>
        {country ? (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={motionTransitions.springGentle}
            className="overflow-hidden"
          >
            <div className="pt-4">
              <Field label="Country" htmlFor="hcountry" className="max-w-xs">
                <Select id="hcountry" value={country} onChange={(e) => onCountry(e.target.value)}>
                  {(countries.data?.length ? countries.data : [{ code: country, name: country }]).map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <ul className="mt-4 divide-y divide-neutral-100 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                {list.isLoading ? <li className="px-3 py-2.5 text-sm text-neutral-400">Loading holidays…</li> : null}
                {!list.isLoading && items.length === 0 ? (
                  <li className="px-3 py-2.5 text-sm text-neutral-400">No holidays found for this country.</li>
                ) : null}
                {shown.map((h) => {
                  const ov = byDate.get(h.date);
                  return (
                    <li key={h.date} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <span className="w-28 shrink-0 tabular-nums text-neutral-500">
                        {new Intl.DateTimeFormat("en", {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                          timeZone: "UTC",
                        }).format(new Date(`${h.date}T00:00:00Z`))}
                      </span>
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate",
                          ov && ov.ranges.length && "text-neutral-400 line-through",
                        )}
                      >
                        {h.name}
                      </span>
                      {ov ? (
                        <span className="text-xs text-neutral-500">
                          {ov.ranges.length ? "Working (override)" : "Off (override)"}
                        </span>
                      ) : (
                        <Button variant="ghost" size="sm" onClick={() => onWork(h.date)}>
                          Work this day
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {items.length > 5 ? (
                <Button variant="ghost" size="sm" className="-ml-2 mt-2" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? "Show fewer" : `Show all ${items.length}`}
                </Button>
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

function DayRow({ label, ranges, onChange }: { label: string; ranges: Range[]; onChange: (r: Range[]) => void }) {
  const on = ranges.length > 0;
  return (
    <div className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-start sm:px-6">
      <div className="flex w-40 shrink-0 items-center gap-3 sm:h-9">
        <StretchSwitch checked={on} onChange={(v) => onChange(v ? [{ startMin: 540, endMin: 1020 }] : [])} />
        <span className={cn("text-sm font-medium", !on && "text-neutral-400")}>{label}</span>
      </div>
      <div className="flex-1 space-y-2">
        <AnimatePresence initial={false}>
          {on ? (
            ranges.map((r, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={motionTransitions.springSnappy}
                className="flex items-center gap-2 overflow-hidden"
              >
                <TimeInput
                  value={r.startMin}
                  onChange={(v) => onChange(ranges.map((x, j) => (j === i ? { ...x, startMin: v } : x)))}
                />
                <span className="text-neutral-400">–</span>
                <TimeInput
                  value={r.endMin}
                  onChange={(v) => onChange(ranges.map((x, j) => (j === i ? { ...x, endMin: v } : x)))}
                />
                {i === 0 ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Add hours"
                    onClick={() => {
                      const last = ranges[ranges.length - 1]!;
                      const s = Math.min(last.endMin + 60, 1380);
                      onChange([...ranges, { startMin: s, endMin: Math.min(s + 120, 1440) }]);
                    }}
                  >
                    <Plus className="size-4" />
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Remove hours"
                    onClick={() => onChange(ranges.filter((_, j) => j !== i))}
                  >
                    <X className="size-4" />
                  </Button>
                )}
                {r.endMin <= r.startMin ? <span className="text-xs text-red-500">End before start</span> : null}
              </motion.div>
            ))
          ) : (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-sm text-neutral-400 sm:leading-9"
            >
              Unavailable
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function TimeInput({ value, onChange }: { value: number; onChange: (m: number) => void }) {
  return (
    <Input
      type="time"
      step={900}
      className="h-9 w-[7.5rem] tabular-nums"
      value={minutesToHHMM(value % 1440)}
      onChange={(e) => {
        const m = hhmmToMinutes(e.target.value);
        // 00:00 as an end time means midnight at the end of the day.
        onChange(m === 0 && value >= 720 ? 1440 : m);
      }}
    />
  );
}

function OverrideModal({
  open,
  onClose,
  onAdd,
  taken,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (o: { date: string; ranges: Range[] }) => void;
  taken: Set<string>;
}) {
  const [date, setDate] = React.useState<Date | null>(null);
  const [mode, setMode] = React.useState<"off" | "hours">("off");
  const me = api.owner.me.useQuery(undefined, { staleTime: 60_000 });
  const [range, setRange] = React.useState<Range>({ startMin: 600, endMin: 960 });
  const ymd = date
    ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
    : null;
  return (
    <SettleModal
      open={open}
      onClose={onClose}
      title="Date override"
      description="Pick a date, then mark it off or set its hours."
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!ymd || range.endMin <= range.startMin}
            onClick={() => ymd && onAdd({ date: ymd, ranges: mode === "off" ? [] : [range] })}
          >
            {ymd && taken.has(ymd) ? "Replace" : "Add"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col items-center gap-4">
        <Calendar
          value={date}
          onChange={setDate}
          minDate={new Date()}
          weekStartsOn={me.data?.weekStart === "sunday" ? 0 : 1}
          className="p-0"
        />
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            {
              value: "off",
              label: (
                <span className="inline-flex items-center gap-1">
                  <CalendarOff className="size-3.5" /> Day off
                </span>
              ),
            },
            { value: "hours", label: "Different hours" },
          ]}
        />
        <AnimatePresence initial={false}>
          {mode === "hours" ? (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="flex items-center gap-2 overflow-hidden"
            >
              <TimeInput value={range.startMin} onChange={(startMin) => setRange({ ...range, startMin })} />
              <span className="text-neutral-400">–</span>
              <TimeInput value={range.endMin} onChange={(endMin) => setRange({ ...range, endMin })} />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </SettleModal>
  );
}
