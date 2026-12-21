"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, CalendarDays, Check, Clock, MapPin, Phone, RotateCcw, Video } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { Skeleton } from "skullet/react";
import { BookingCalendar, shiftMonth, ymOf } from "~/components/booking/booking-calendar";
import { Turnstile } from "~/components/booking/turnstile";
import { Avatar, Button, DrawnCheck, Field, Input, Segmented, Textarea } from "~/components/kit";
import { isValidPhone, PhoneInput } from "~/components/phone-input";
import { RichText } from "~/components/rich-text";
import { SlackIcon, SocialLinks } from "~/components/socials";
import { TimezoneSelect } from "~/components/timezone-select";
import { type ButtonStatusState, MorphingButton } from "~/components/ui/MorphingButton";
import {
  fmtDay,
  fmtDuration,
  fmtTime,
  fmtTimeParts,
  guessTimeZone,
  orList,
  tzCity,
  tzGap,
  tzOffsetLabel,
} from "~/lib/format";
import { motionTransitions } from "~/lib/motion-tokens";
import { isValidTimeZone, localDate, wallToUtc } from "~/lib/time";
import { cn } from "~/lib/utils";
import { api, type RouterOutputs } from "~/trpc/react";

type Data = NonNullable<RouterOutputs["public"]["eventType"]> & { demo?: boolean };
type Step = "pick" | "form" | "done";

const SAMPLE_SLOTS = [9, 9.5, 10, 10.5, 11, 13, 13.5, 14].map((h) => Date.UTC(2026, 0, 5, Math.floor(h), (h % 1) * 60));

const locIcon = (kind: string) =>
  kind === "google_meet" || kind === "link" ? (
    <Video className="size-4" />
  ) : kind === "phone" ? (
    <Phone className="size-4" />
  ) : kind === "slack_huddle" ? (
    <SlackIcon className="size-3.5" />
  ) : (
    <MapPin className="size-4" />
  );

function usePersistent<T>(key: string, initial: () => T, persist = true): [T, (v: T) => void] {
  const [v, setV] = React.useState<T>(initial);
  React.useEffect(() => {
    try {
      if (!persist) return;
      const raw = localStorage.getItem(key);
      if (raw != null) setV(JSON.parse(raw) as T);
    } catch {}
  }, [key, persist]);
  const set = React.useCallback(
    (next: T) => {
      setV(next);
      try {
        if (persist) localStorage.setItem(key, JSON.stringify(next));
      } catch {}
    },
    [key, persist],
  );
  return [v, set];
}

export function BookingFlow({
  data,
  inviteToken,
  reschedule,
  turnstileSiteKey,
  country,
}: {
  data: Data;
  turnstileSiteKey?: string;
  /** Visitor's country from the edge, to preselect the phone country code. */
  country?: string | null;
  inviteToken?: string;
  reschedule?: { uid: string; token: string; startAt: number; endAt: number; bookerName: string; bookerEmail: string };
}) {
  const { owner, eventType: et } = data;
  // Default to the visitor's own zone. Only a zone they pick by hand is remembered,
  // so someone who travels still sees their current zone next time.
  const [tz, setTzState] = React.useState("UTC");
  const [h12, setH12] = usePersistent("liber:h12", () => owner.timeFormat === "12h");
  const [tzReady, setTzReady] = React.useState(false);
  React.useEffect(() => {
    let manual: string | null = null;
    try {
      localStorage.removeItem("liber:tz");
      manual = localStorage.getItem("liber:tz-manual");
    } catch {}
    setTzState(manual && isValidTimeZone(manual) ? manual : guessTimeZone());
    setTzReady(true);
  }, []);
  const setTz = React.useCallback((next: string) => {
    setTzState(next);
    try {
      if (next === guessTimeZone()) localStorage.removeItem("liber:tz-manual");
      else localStorage.setItem("liber:tz-manual", next);
    } catch {}
  }, []);

  const now = React.useMemo(() => Date.now(), []);
  const today = localDate(now, tz);
  const [duration, setDuration] = React.useState(
    reschedule ? Math.round((reschedule.endAt - reschedule.startAt) / 60000) : et.defaultDuration,
  );
  const [month, setMonth] = React.useState(() => ymOf(today));
  const [date, setDate] = React.useState<string | null>(null);
  const [slot, setSlot] = React.useState<number | null>(null);
  const [step, setStep] = React.useState<Step>("pick");
  const [result, setResult] = React.useState<
    RouterOutputs["public"]["book"] | { start: number; end: number; status: "confirmed"; rescheduled: true } | null
  >(null);
  const autoPicked = React.useRef(false);

  React.useEffect(() => {
    if (tzReady) setMonth((m) => (m < ymOf(today) ? ymOf(today) : m));
  }, [tzReady, today]);

  const range = React.useMemo(() => {
    const from = Math.max(wallToUtc(`${month}-01`, 0, tz), now);
    const to = wallToUtc(`${shiftMonth(month, 1)}-01`, 0, tz);
    return { from, to };
  }, [month, tz, now]);

  const input = {
    slug: et.slug,
    duration,
    from: range.from,
    to: range.to,
    reschedule: reschedule ? { uid: reschedule.uid, token: reschedule.token } : undefined,
  };
  const slotsQ = api.public.slots.useQuery(input, { enabled: tzReady && range.to > range.from, staleTime: 30_000 });
  const utils = api.useUtils();

  // Warm the next month so paging feels instant.
  React.useEffect(() => {
    if (!slotsQ.data) return;
    const next = shiftMonth(month, 1);
    void utils.public.slots.prefetch({
      ...input,
      from: wallToUtc(`${next}-01`, 0, tz),
      to: wallToUtc(`${shiftMonth(next, 1)}-01`, 0, tz),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotsQ.data, month, tz, duration]);

  const byDay = React.useMemo(() => {
    const map = new Map<string, number[]>();
    for (const s of slotsQ.data?.slots ?? []) {
      const k = localDate(s, tz);
      map.set(k, [...(map.get(k) ?? []), s]);
    }
    return map;
  }, [slotsQ.data, tz]);
  const available = React.useMemo(() => new Set(byDay.keys()), [byDay]);

  // First load: jump to the first open day (and its month).
  React.useEffect(() => {
    if (autoPicked.current || !slotsQ.data) return;
    const first = slotsQ.data.slots[0];
    if (first === undefined) {
      if (month === ymOf(today) && et) setMonth(shiftMonth(month, 1));
      autoPicked.current = month !== ymOf(today);
      return;
    }
    autoPicked.current = true;
    if (window.matchMedia("(min-width: 1024px)").matches) setDate(localDate(first, tz));
  }, [slotsQ.data, tz, month, today, et]);

  const daySlots = date ? (byDay.get(date) ?? []) : null;
  const maxMonth = ymOf(localDate(now + 365 * 86400000, tz));

  const pickDate = (d: string) => {
    setDate(d);
    setSlot(null);
  };

  const accent = { "--accent": owner.accent } as React.CSSProperties;

  return (
    <div style={accent} className="mx-auto w-full max-w-[1060px] px-4 py-6 sm:py-12">
      {reschedule && step !== "done" ? (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200/70 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
          <RotateCcw className="size-4 shrink-0" />
          <span>
            Moving your booking from <b className="font-medium">{fmtDay(reschedule.startAt, tz, "EEE, MMM d")}</b> at{" "}
            <b className="font-medium">{fmtTime(reschedule.startAt, tz, h12)}</b>. Pick a new time.
          </span>
        </div>
      ) : null}

      <motion.div layout transition={motionTransitions.springMorph} className="surface overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          {step === "done" && result ? (
            <Done key="done" data={data} result={result} tz={tz} h12={h12} reschedule={!!reschedule} />
          ) : (
            <motion.div
              key="flow"
              exit={{ opacity: 0, scale: 0.99 }}
              transition={{ duration: 0.18 }}
              className={cn(
                "grid grid-cols-1",
                step === "pick" ? "lg:grid-cols-[300px_minmax(0,1fr)_268px]" : "lg:grid-cols-[300px_minmax(0,1fr)]",
              )}
            >
              <InfoPanel
                data={data}
                duration={duration}
                setDuration={
                  reschedule
                    ? undefined
                    : (d) => {
                        setDuration(d);
                        setSlot(null);
                      }
                }
                tz={tz}
                setTz={setTz}
                picked={step === "form" && slot ? slot : null}
                h12={h12}
                onBack={step === "form" ? () => setStep("pick") : undefined}
              />

              <AnimatePresence mode="popLayout" initial={false}>
                {step === "pick" ? (
                  // Two keyed motion children, not a Fragment: popLayout needs a real
                  // element to measure on exit, and a Fragment crashed it ("hasAttribute").
                  [
                    <motion.section
                      key="pick-calendar"
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -12 }}
                      transition={motionTransitions.easeSoft}
                      className="border-neutral-200/80 border-t p-5 sm:p-6 lg:border-t-0 lg:border-l dark:border-neutral-800"
                    >
                      <BookingCalendar
                        month={month}
                        onMonthChange={(m) => {
                          setMonth(m);
                          setDate(null);
                          setSlot(null);
                        }}
                        selected={date}
                        onSelect={pickDate}
                        available={available}
                        today={today}
                        minMonth={ymOf(today)}
                        maxMonth={maxMonth}
                        loading={slotsQ.isFetching && !slotsQ.data}
                        weekStartsOn={owner.weekStart === "sunday" ? 0 : 1}
                      />
                      {slotsQ.data && !slotsQ.data.error && available.size === 0 ? (
                        <p className="mt-4 text-center text-sm text-neutral-500">
                          Nothing free in this month.{" "}
                          <button
                            type="button"
                            className="font-medium text-neutral-900 underline-offset-4 hover:underline dark:text-white"
                            onClick={() => setMonth(shiftMonth(month, 1))}
                          >
                            Try next month
                          </button>
                        </p>
                      ) : null}
                    </motion.section>,
                    <motion.section
                      key="pick-slots"
                      initial={{ opacity: 0, x: 12 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 12 }}
                      transition={motionTransitions.easeSoft}
                      className="flex min-h-0 flex-col border-neutral-200/80 border-t lg:max-h-[560px] lg:border-t-0 lg:border-l dark:border-neutral-800"
                    >
                      <SlotColumn
                        date={date}
                        tz={tz}
                        h12={h12}
                        setH12={setH12}
                        slots={daySlots}
                        loading={!slotsQ.data}
                        error={slotsQ.data?.error ?? (slotsQ.error ? "Couldn't load times" : null)}
                        selected={slot}
                        onSelect={setSlot}
                        onConfirm={() => setStep("form")}
                        confirmLabel={reschedule ? "Move here" : "Next"}
                        reschedule={reschedule}
                        onRescheduled={(r) => {
                          setResult({ ...r, status: "confirmed", rescheduled: true });
                          setStep("done");
                        }}
                        slug={et.slug}
                        host={{ name: owner.name, tz: owner.timezone }}
                        tzReady={tzReady}
                      />
                    </motion.section>,
                  ]
                ) : (
                  <motion.section
                    key="form"
                    initial={{ opacity: 0, x: 16 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 16 }}
                    transition={motionTransitions.easeSoft}
                    className="border-neutral-200/80 border-t p-5 sm:p-8 lg:border-t-0 lg:border-l dark:border-neutral-800"
                  >
                    <DetailsForm
                      data={data}
                      duration={duration}
                      start={slot as number}
                      tz={tz}
                      inviteToken={inviteToken}
                      siteKey={turnstileSiteKey}
                      country={country}
                      onBack={() => setStep("pick")}
                      onBooked={(r) => {
                        setResult(r);
                        setStep("done");
                      }}
                      onTaken={() => {
                        setSlot(null);
                        setStep("pick");
                        void utils.public.slots.invalidate();
                      }}
                    />
                  </motion.section>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {!data.demo && (
        <div className="mt-8 flex justify-center">
          <Link
            href="/"
            className="focus-ring group inline-flex items-center gap-2 rounded-full border border-neutral-200/80 bg-white py-1 pr-3.5 pl-1 text-[13px] text-neutral-600 shadow-xs transition-colors duration-150 hover:border-neutral-300 hover:text-neutral-900 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:border-neutral-700 dark:hover:text-white"
          >
            <Avatar src={owner.avatarUrl} name={owner.name} size={22} />
            <ArrowLeft className="size-3.5 transition-transform duration-150 group-hover:-translate-x-0.5" />
            All of {owner.name.split(" ")[0]}'s booking links
          </Link>
        </div>
      )}
    </div>
  );
}

/* ───────────── left column ───────────── */

function InfoPanel({
  data,
  duration,
  setDuration,
  tz,
  setTz,
  picked,
  h12,
  onBack,
}: {
  data: Data;
  duration: number;
  setDuration?: (d: number) => void;
  tz: string;
  setTz: (tz: string) => void;
  picked: number | null;
  h12: boolean;
  onBack?: () => void;
}) {
  const { owner, eventType: et } = data;
  return (
    <aside className="relative p-5 sm:p-6">
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          className="focus-ring -ml-1 mb-4 inline-flex size-8 items-center justify-center rounded-full border border-neutral-200 text-neutral-500 transition hover:bg-neutral-50 hover:text-neutral-900 dark:border-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-white"
          aria-label="Back to times"
        >
          <ArrowLeft className="size-4" />
        </button>
      ) : null}
      <div className="flex items-center gap-2.5">
        <Avatar src={owner.avatarUrl} name={owner.name} size={28} />
        <span className="text-sm text-neutral-500">{owner.name}</span>
      </div>
      <h1 className="mt-3 text-[22px] font-semibold leading-tight tracking-tight text-balance">{et.title}</h1>
      {et.description ? (
        <RichText
          text={et.description}
          className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
        />
      ) : null}

      <ul className="mt-5 space-y-3 text-sm text-neutral-700 dark:text-neutral-300">
        {picked ? (
          <li className="flex items-start gap-2.5">
            <CalendarDays className="mt-0.5 size-4 shrink-0 text-neutral-400" />
            <span className="font-medium">
              {fmtDay(picked, tz, "EEEE, MMMM d")}
              <br />
              <span className="font-normal text-neutral-500">
                {fmtTime(picked, tz, h12)} – {fmtTime(picked + duration * 60000, tz, h12)}
              </span>
            </span>
          </li>
        ) : null}
        <li className="flex items-center gap-2.5">
          <Clock className="size-4 shrink-0 text-neutral-400" />
          {et.durations.length > 1 && setDuration && !picked ? (
            <Segmented
              size="sm"
              value={duration}
              onChange={setDuration}
              options={et.durations.map((d) => ({ value: d, label: fmtDuration(d) }))}
            />
          ) : (
            <span>{fmtDuration(duration)}</span>
          )}
        </li>
        {et.locations.length ? (
          <li className="flex items-start gap-2.5">
            <span className="mt-0.5 text-neutral-400">{locIcon(et.locations[0]!.kind)}</span>
            <span>{orList(et.locations.map((l) => l.label))}</span>
          </li>
        ) : null}
        {et.requiresConfirmation ? (
          <li className="flex items-center gap-2.5">
            <Check className="size-4 shrink-0 text-neutral-400" />
            <span>{owner.name.split(" ")[0]} confirms each request</span>
          </li>
        ) : null}
      </ul>

      {owner.socials?.length ? <SocialLinks urls={owner.socials} className="-ml-2 mt-4 justify-start gap-0.5" /> : null}

      {!picked ? (
        <div className="mt-6">
          <TimezoneSelect value={tz} onChange={setTz} className="w-full" />
        </div>
      ) : null}
    </aside>
  );
}

/* ───────────── right column ───────────── */

function SlotColumn({
  date,
  tz,
  h12,
  setH12,
  slots,
  loading,
  error,
  selected,
  onSelect,
  onConfirm,
  confirmLabel,
  reschedule,
  onRescheduled,
  host,
  tzReady,
}: {
  date: string | null;
  tz: string;
  h12: boolean;
  setH12: (v: boolean) => void;
  slots: number[] | null;
  loading: boolean;
  error: string | null;
  selected: number | null;
  onSelect: (s: number | null) => void;
  onConfirm: () => void;
  confirmLabel: string;
  reschedule?: { uid: string; token: string };
  onRescheduled: (r: { start: number; end: number }) => void;
  slug: string;
  host: { name: string; tz: string };
  tzReady: boolean;
}) {
  const move = api.public.reschedule.useMutation();
  const [status, setStatus] = React.useState<ButtonStatusState>("idle");
  // Compare zones on the day being viewed, so DST differences come out right.
  const at = date ? wallToUtc(date, 12 * 60, tz) : Date.now();
  const hostFirst = host.name.split(/\s+/)[0] || host.name;
  const hostGap = tzGap(host.tz, tz, at);
  const listRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [date]);

  const confirm = async () => {
    if (!reschedule || selected == null) return onConfirm();
    setStatus("loading");
    try {
      const r = await move.mutateAsync({ uid: reschedule.uid, token: reschedule.token, start: selected });
      setStatus("success");
      setTimeout(() => onRescheduled(r), 500);
    } catch (e) {
      setStatus("error");
      setTimeout(() => setStatus("idle"), 1600);
      const { toast } = await import("sonner");
      toast.error(e instanceof Error ? e.message : "Couldn't move it");
    }
  };

  const dateLabel = date ? fmtDay(Date.parse(`${date}T12:00:00Z`), "UTC", "EEE d") : null;

  return (
    <>
      <div className="flex items-center justify-between gap-2 px-5 pt-5 pb-3 sm:px-6 lg:pt-6">
        <p className="text-[15px] font-semibold tracking-tight">
          {dateLabel ? (
            <>
              {dateLabel.split(" ")[0]} <span className="text-neutral-400">{dateLabel.split(" ")[1]}</span>
            </>
          ) : (
            <span className="text-neutral-400">Pick a day</span>
          )}
        </p>
        <Segmented
          size="sm"
          value={h12 ? "12h" : "24h"}
          onChange={(v) => setH12(v === "12h")}
          options={[
            { value: "12h", label: "12h" },
            { value: "24h", label: "24h" },
          ]}
        />
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 sm:px-6 [scrollbar-width:thin]">
        {error ? (
          <p className="rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </p>
        ) : !date && !loading ? (
          <p className="pt-2 text-sm text-neutral-500">Highlighted days have open times.</p>
        ) : (
          <Skeleton data={loading ? null : (slots ?? [])} sample={SAMPLE_SLOTS} label="Loading times">
            {(list) => (
              <div className="flex flex-col gap-2">
                {list.length === 0 ? <p className="text-sm text-neutral-500">No times left this day.</p> : null}
                {list.map((s, i) => {
                  const active = s === selected;
                  const { time, suffix } = fmtTimeParts(s, loading ? "UTC" : tz, h12);
                  return (
                    <motion.div
                      key={s}
                      layout
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ ...motionTransitions.easeSoft, delay: Math.min(i, 12) * 0.018 }}
                      className="flex gap-2"
                    >
                      <motion.button
                        layout
                        type="button"
                        onClick={() => onSelect(active ? null : s)}
                        transition={motionTransitions.springSnappy}
                        className={cn(
                          "focus-ring flex h-11 min-w-0 flex-1 items-center justify-center rounded-xl border text-sm font-medium tabular-nums transition-colors duration-150",
                          active
                            ? "border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900"
                            : "border-neutral-200 hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-600",
                        )}
                      >
                        {time}
                        {suffix ? (
                          <span className={cn("ml-0.5 text-xs", active ? "opacity-70" : "text-neutral-400")}>
                            {suffix}
                          </span>
                        ) : null}
                      </motion.button>
                      <AnimatePresence initial={false}>
                        {active ? (
                          reschedule ? (
                            <motion.div
                              initial={{ opacity: 0, width: 0 }}
                              animate={{ opacity: 1, width: "auto" }}
                              exit={{ opacity: 0, width: 0 }}
                              transition={motionTransitions.springSnappy}
                              className="overflow-hidden"
                            >
                              <MorphingButton
                                status={status}
                                onClick={confirm}
                                idleText={confirmLabel}
                                loadingText="Moving"
                                successText="Moved"
                                errorText="Taken"
                                className="h-11 rounded-xl px-4"
                              />
                            </motion.div>
                          ) : (
                            <motion.button
                              type="button"
                              onClick={onConfirm}
                              initial={{ opacity: 0, width: 0 }}
                              animate={{ opacity: 1, width: "auto" }}
                              exit={{ opacity: 0, width: 0 }}
                              transition={motionTransitions.springSnappy}
                              className="focus-ring flex h-11 items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded-xl bg-[var(--accent)] px-4 text-sm font-medium text-white"
                            >
                              {confirmLabel}
                              <ArrowRight className="size-4" />
                            </motion.button>
                          )
                        ) : null}
                      </AnimatePresence>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </Skeleton>
        )}
      </div>
      <div
        className={cn(
          "border-neutral-200/80 border-t px-5 py-3 text-xs text-neutral-500 transition-opacity duration-200 sm:px-6 dark:border-neutral-800",
          tzReady ? "opacity-100" : "opacity-0",
        )}
      >
        <p>
          Times in {tzCity(tz)} ({tzOffsetLabel(tz, at)})
        </p>
        <p className="mt-0.5 text-neutral-400 dark:text-neutral-500">
          {hostGap
            ? `${hostFirst} is in ${tzCity(host.tz)} (${tzOffsetLabel(host.tz, at)}), ${hostGap}`
            : `Same time zone as ${hostFirst}`}
        </p>
      </div>
    </>
  );
}

/* ───────────── details form ───────────── */

/** Animates its height to fit its content, so fields slide open and closed. */
function AutoHeight({ children }: { children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [height, setHeight] = React.useState<number | "auto">("auto");
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <motion.div
      initial={false}
      animate={{ height }}
      transition={{ type: "spring", stiffness: 420, damping: 40, mass: 0.7 }}
      // Bleed 4px so focus rings aren't clipped while the box is overflow-hidden.
      className="-mx-1 overflow-hidden px-1"
    >
      <div ref={ref} className="relative pb-1">
        {children}
      </div>
    </motion.div>
  );
}

type Loc = Data["eventType"]["locations"][number];

/** Segmented control for "Where": one row with a sliding highlight, stacked on phones. */
function WherePicker({
  locations,
  value,
  onChange,
}: {
  locations: Loc[];
  value: number;
  onChange: (i: number) => void;
}) {
  const id = React.useId();
  return (
    <div
      className={cn(
        "flex gap-0.5 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800/70",
        // Two fit side by side even on phones; three or more stack there.
        locations.length > 2 && "flex-col sm:flex-row",
      )}
    >
      {locations.map((l, i) => {
        const on = i === value;
        return (
          <button
            key={`${l.kind}${i}`}
            type="button"
            aria-pressed={on}
            title={l.label}
            onClick={() => onChange(i)}
            className={cn(
              "focus-ring relative flex min-w-0 items-center gap-2 rounded-[9px] px-3 font-medium text-[13px] transition-colors duration-150 sm:h-9 sm:flex-1 sm:justify-center",
              locations.length > 2 ? "h-11" : "h-10 flex-1 justify-center",
              on
                ? "text-neutral-900 dark:text-white"
                : "text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200",
            )}
          >
            {on && (
              <motion.span
                layoutId={`${id}-where`}
                transition={motionTransitions.springSnappy}
                className="absolute inset-0 rounded-[9px] bg-white shadow-sm ring-1 ring-black/5 dark:bg-neutral-700 dark:ring-white/5"
              />
            )}
            <span className="relative grid size-4 shrink-0 place-items-center [&>svg]:size-3.5">{locIcon(l.kind)}</span>
            <span className="relative truncate">{l.title}</span>
          </button>
        );
      })}
    </div>
  );
}

function DetailsForm({
  data,
  duration,
  start,
  tz,
  inviteToken,
  siteKey,
  onBack,
  onBooked,
  onTaken,
  country,
}: {
  country?: string | null;
  siteKey?: string;
  data: Data;
  duration: number;
  start: number;
  tz: string;
  inviteToken?: string;
  onBack: () => void;
  onBooked: (r: RouterOutputs["public"]["book"]) => void;
  onTaken: () => void;
}) {
  const et = data.eventType;
  const [name, setName] = usePersistent<string>("liber:name", () => (data.demo ? "Sam Lee" : ""), !data.demo);
  const [email, setEmail] = usePersistent<string>(
    "liber:email",
    () => (data.demo ? "sam@example.com" : ""),
    !data.demo,
  );
  const [notes, setNotes] = React.useState("");
  const [answers, setAnswers] = React.useState<Record<string, string | boolean>>({});
  const [locationIndex, setLocationIndex] = React.useState(0);
  const [phone, setPhone] = React.useState("");
  const [slack, setSlack] = React.useState("");
  const [turnstileToken, setTurnstileToken] = React.useState<string>();
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [status, setStatus] = React.useState<ButtonStatusState>("idle");
  const book = api.public.book.useMutation();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = "Add your name";
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) errs.email = "Check your email address";
    for (const q of et.questions) {
      const v = answers[q.id];
      if (q.required && (v === undefined || v === "" || v === false)) errs[q.id] = "Required";
    }
    const where = et.locations[locationIndex]?.kind;
    if (where === "phone") {
      if (!phone.trim()) errs.phone = "Add a phone number";
      else if (!isValidPhone(phone)) errs.phone = "Check the number";
    }
    if (where === "slack_huddle" && !slack.trim().replace(/^@/, "")) errs.slack = "Add your Slack username";
    for (const q of et.questions)
      if (q.type === "phone" && answers[q.id] && !isValidPhone(String(answers[q.id]))) errs[q.id] = "Check the number";
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setStatus("loading");
    try {
      const r = await book.mutateAsync({
        slug: et.slug,
        duration,
        start,
        name,
        email,
        timeZone: tz,
        notes: notes || undefined,
        answers,
        locationIndex,
        phone: where === "phone" ? phone : undefined,
        slack: where === "slack_huddle" ? slack : undefined,
        singleUseToken: inviteToken,
        turnstileToken,
      });
      setStatus("success");
      setTimeout(() => onBooked(r), 450);
    } catch (err) {
      setStatus("error");
      const msg = err instanceof Error ? err.message : "Something went wrong";
      const { toast } = await import("sonner");
      toast.error(msg);
      setTimeout(() => setStatus("idle"), 1600);
      if (/taken|isn't available/i.test(msg)) setTimeout(onTaken, 900);
    }
  };

  return (
    <form onSubmit={submit} className="mx-auto max-w-[460px] space-y-5" noValidate>
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Your details</h2>
        <p className="mt-0.5 text-sm text-neutral-500">
          {data.demo
            ? "Sample details only. Nothing will be sent."
            : `${data.owner.name.split(" ")[0]} will get these with the invite.`}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="name" error={errors.name}>
          <Input
            id="name"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={!!errors.name}
            autoFocus
          />
        </Field>
        <Field label="Email" htmlFor="email" error={errors.email}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!!errors.email}
          />
        </Field>
      </div>

      {et.locations.length ? (
        <div>
          {et.locations.length > 1 ? (
            <Field label="Where">
              <WherePicker locations={et.locations} value={locationIndex} onChange={setLocationIndex} />
            </Field>
          ) : null}
          <AutoHeight>
            <AnimatePresence mode="popLayout" initial={false}>
              {(() => {
                const loc = et.locations[locationIndex];
                if (!loc) return null;
                const first = data.owner.name.split(" ")[0];
                // Only pad above when there's a picker to separate from.
                const gap = et.locations.length > 1 ? "pt-4" : "";
                const body =
                  loc.kind === "phone" ? (
                    <Field
                      label="Phone number"
                      htmlFor="phone"
                      error={errors.phone}
                      hint={`${first} will call you on this number.`}
                    >
                      <PhoneInput
                        id="phone"
                        value={phone}
                        onChange={setPhone}
                        defaultCountry={country}
                        invalid={!!errors.phone}
                      />
                    </Field>
                  ) : loc.kind === "slack_huddle" ? (
                    <Field
                      label="Slack username"
                      htmlFor="slack"
                      error={errors.slack}
                      hint={`${first} will start a huddle with you${loc.workspace ? ` in the ${loc.workspace} Slack` : " on Slack"}.`}
                    >
                      <div className="relative">
                        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-neutral-400">
                          @
                        </span>
                        <Input
                          id="slack"
                          autoComplete="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          className="pl-7"
                          placeholder="username"
                          value={slack}
                          onChange={(e) => setSlack(e.target.value.replace(/^@/, ""))}
                          aria-invalid={!!errors.slack}
                        />
                      </div>
                    </Field>
                  ) : et.locations.length > 1 ? (
                    <p className="flex items-start gap-2 text-neutral-500 text-xs">
                      <span className="mt-px shrink-0 text-neutral-400 [&>svg]:size-3.5">{locIcon(loc.kind)}</span>
                      {loc.kind === "in_person"
                        ? loc.detail
                        : loc.kind === "google_meet"
                          ? "A Google Meet link comes with the invite."
                          : "The call link comes with the invite."}
                    </p>
                  ) : null;
                if (!body) return null;
                return (
                  <motion.div
                    key={`${loc.kind}-${locationIndex}`}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, transition: { duration: 0.1 } }}
                    transition={motionTransitions.springSnappy}
                    className={gap}
                  >
                    {body}
                  </motion.div>
                );
              })()}
            </AnimatePresence>
          </AutoHeight>
        </div>
      ) : null}

      {et.questions.map((q) => (
        <Field
          key={q.id}
          label={q.label}
          htmlFor={`q-${q.id}`}
          error={errors[q.id]}
          optional={!q.required && q.type !== "checkbox"}
        >
          {q.type === "textarea" ? (
            <Textarea
              id={`q-${q.id}`}
              placeholder={q.placeholder}
              value={String(answers[q.id] ?? "")}
              onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
            />
          ) : q.type === "select" ? (
            <div className="flex flex-wrap gap-2">
              {(q.options ?? []).map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => setAnswers({ ...answers, [q.id]: o })}
                  className={cn(
                    "focus-ring h-8 rounded-full border px-3 text-[13px] transition-colors",
                    answers[q.id] === o
                      ? "border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900"
                      : "border-neutral-200 hover:border-neutral-400 dark:border-neutral-800",
                  )}
                >
                  {o}
                </button>
              ))}
            </div>
          ) : q.type === "checkbox" ? (
            <label className="flex cursor-pointer items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400">
              <input
                type="checkbox"
                className="size-4 accent-neutral-900"
                checked={!!answers[q.id]}
                onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.checked })}
              />
              {q.placeholder ?? "Yes"}
            </label>
          ) : q.type === "phone" ? (
            <PhoneInput
              id={`q-${q.id}`}
              value={String(answers[q.id] ?? "")}
              onChange={(v) => setAnswers({ ...answers, [q.id]: v })}
              defaultCountry={country}
              invalid={!!errors[q.id]}
            />
          ) : (
            <Input
              id={`q-${q.id}`}
              type="text"
              placeholder={q.placeholder}
              value={String(answers[q.id] ?? "")}
              onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
            />
          )}
        </Field>
      ))}

      {et.askNotes ? (
        <Field label="Anything to prepare?" htmlFor="notes" optional>
          <Textarea
            id="notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Share context, links or an agenda"
          />
        </Field>
      ) : null}

      {siteKey ? <Turnstile siteKey={siteKey} onToken={setTurnstileToken} /> : null}

      <div className="flex items-center justify-between gap-3 pt-1">
        <Button type="button" variant="ghost" onClick={onBack}>
          Back
        </Button>
        <MorphingButton
          status={status}
          idleText={et.requiresConfirmation ? "Send request" : "Confirm booking"}
          loadingText="Booking"
          successText="Booked"
          errorText="Try again"
          className="h-11 min-w-44 rounded-xl"
          onClick={(e) => {
            if (status !== "idle") e.preventDefault();
          }}
        />
      </div>
    </form>
  );
}

/* ───────────── confirmation ───────────── */

function Done({
  data,
  result,
  tz,
  h12,
  reschedule,
}: {
  data: Data;
  result: { start: number; end: number; status: string; uid?: string; token?: string; location?: unknown };
  tz: string;
  h12: boolean;
  reschedule: boolean;
}) {
  const { owner, eventType: et } = data;
  const pending = result.status === "pending";
  const loc = result.location as
    | { kind: string; url?: string; address?: string; number?: string; username?: string; workspace?: string }
    | null
    | undefined;
  const where =
    loc?.kind === "google_meet"
      ? (loc.url ?? "Google Meet")
      : loc?.kind === "link"
        ? loc.url
        : loc?.kind === "in_person"
          ? loc.address
          : loc?.kind === "phone"
            ? `Phone: ${loc.number}`
            : loc?.kind === "slack_huddle"
              ? `Slack Huddle with ${loc.username}${loc.workspace ? ` (${loc.workspace})` : ""}`
              : null;
  const manage = result.uid && result.token ? `/booking/${result.uid}?t=${result.token}` : null;
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={motionTransitions.springGentle}
      className="mx-auto flex max-w-md flex-col items-center px-6 py-12 text-center sm:py-16"
    >
      <DrawnCheck className={cn("size-14", pending ? "text-amber-500" : "text-[var(--accent)]")} />
      <h2 className="mt-5 text-2xl font-semibold tracking-tight">
        {reschedule ? "Moved" : pending ? "Request sent" : "You're booked"}
      </h2>
      <p className="mt-2 text-sm text-neutral-500 text-balance">
        {pending
          ? `${owner.name.split(" ")[0]} will confirm soon. You'll get an email either way.`
          : data.demo
            ? "Demo complete. No invite was sent."
            : "A calendar invite is on its way to your inbox."}
      </p>

      <motion.dl
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...motionTransitions.springGentle, delay: 0.25 }}
        className="mt-8 w-full divide-y divide-neutral-100 rounded-2xl border border-neutral-200 text-left text-sm dark:divide-neutral-800 dark:border-neutral-800"
      >
        <Row label="What">{reschedule ? et.title : `${et.title} with ${owner.name}`}</Row>
        <Row label="When">
          {fmtDay(result.start, tz, "EEEE, MMMM d")}
          <br />
          <span className="text-neutral-500">
            {fmtTime(result.start, tz, h12)} – {fmtTime(result.end, tz, h12)} · {tzOffsetLabel(tz, result.start)}
          </span>
        </Row>
        {where ? (
          <Row label="Where">
            {where.startsWith("http") ? (
              <a href={where} className="break-all text-[var(--accent)] underline-offset-4 hover:underline">
                {where.replace(/^https?:\/\//, "")}
              </a>
            ) : (
              where
            )}
          </Row>
        ) : null}
      </motion.dl>

      {manage ? (
        <p className="mt-6 text-xs text-neutral-500">
          Need to change something?{" "}
          <Link
            href={manage}
            className="font-medium text-neutral-900 underline-offset-4 hover:underline dark:text-white"
          >
            Reschedule or cancel
          </Link>
        </p>
      ) : null}
    </motion.div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[72px_1fr] gap-3 px-4 py-3">
      <dt className="text-neutral-500">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}
