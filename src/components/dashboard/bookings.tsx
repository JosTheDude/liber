"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CalendarClock, CalendarX2, Check, ChevronDown, Copy, Mail, MapPin, Phone, Video, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import * as React from "react";
import { Skeleton } from "skullet/react";
import { toast } from "sonner";
import { BookingCalendar, ymOf } from "~/components/booking/booking-calendar";
import { Button, Empty, Segmented, Textarea } from "~/components/kit";
import { SlackIcon } from "~/components/socials";
import { fmtDay, fmtTime, guessTimeZone } from "~/lib/format";
import { motionTransitions } from "~/lib/motion-tokens";
import { addDays, localDate, wallToUtc } from "~/lib/time";
import { cn } from "~/lib/utils";
import { api, type RouterOutputs } from "~/trpc/react";

type View = "upcoming" | "pending" | "past" | "cancelled";
type Booking = RouterOutputs["owner"]["bookings"][number];

const SAMPLE: Booking[] = Array.from({ length: 4 }, (_, i) => ({
  id: `s${i}`,
  uid: `s${i}`,
  userId: "",
  eventTypeId: null,
  title: "Chat about the project",
  startAt: Date.UTC(2026, 0, 5 + Math.floor(i / 2), 10 + i),
  endAt: Date.UTC(2026, 0, 5 + Math.floor(i / 2), 10 + i, 30),
  blockStart: 0,
  blockEnd: 0,
  status: "confirmed",
  bookerName: "Someone Example",
  bookerEmail: "someone@example.com",
  bookerTz: "UTC",
  notes: null,
  answers: null,
  location: { kind: "google_meet" },
  calendarId: null,
  googleEventId: null,
  singleUseLinkId: null,
  cancelReason: null,
  cancelledBy: null,
  rescheduleCount: 0,
  reminder24SentAt: null,
  reminder1SentAt: null,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  eventType: { title: "Chat", color: "#999", slug: "chat", questions: [] },
}));

export function BookingsPage({ timeFormat }: { timeFormat: "12h" | "24h" }) {
  const params = useSearchParams();
  const [view, setView] = React.useState<View>(params.get("view") === "pending" ? "pending" : "upcoming");
  const [open, setOpen] = React.useState<string | null>(params.get("b"));
  const counts = api.owner.counts.useQuery();
  const q = api.owner.bookings.useQuery({ view });
  const tz = React.useMemo(() => guessTimeZone(), []);
  const h12 = timeFormat === "12h";

  // Deep link from an email: open the right tab.
  React.useEffect(() => {
    const uid = params.get("b");
    if (uid && q.data && !q.data.some((b) => b.uid === uid) && view === "upcoming" && (counts.data?.pending ?? 0) > 0)
      setView("pending");
  }, [params, q.data, view, counts.data]);

  const groups = React.useMemo(() => {
    const m = new Map<string, Booking[]>();
    for (const b of q.data ?? []) {
      const k = localDate(b.startAt, tz);
      m.set(k, [...(m.get(k) ?? []), b]);
    }
    return [...m.entries()];
  }, [q.data, tz]);

  const todayKey = localDate(Date.now(), tz);
  const tomorrowKey = localDate(Date.now() + 86400000, tz);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Bookings</h1>
          <p className="mt-1 text-sm text-neutral-500">Everything people have booked with you.</p>
        </div>
        <Segmented
          value={view}
          onChange={(v) => {
            setView(v);
            setOpen(null);
          }}
          options={[
            {
              value: "upcoming",
              label: (
                <>
                  Upcoming
                  {counts.data?.upcoming ? <span className="ml-1 text-neutral-400">{counts.data.upcoming}</span> : null}
                </>
              ),
            },
            {
              value: "pending",
              label: (
                <>
                  Requests
                  {counts.data?.pending ? <span className="ml-1 text-amber-600">{counts.data.pending}</span> : null}
                </>
              ),
            },
            { value: "past", label: "Past" },
            { value: "cancelled", label: "Cancelled" },
          ]}
        />
      </div>

      <div className="mt-8">
        <Skeleton data={q.data} sample={SAMPLE} label="Loading bookings" id={`bookings-${view}`}>
          {(list) =>
            list.length === 0 ? (
              <div className="surface">
                <Empty
                  icon={<CalendarX2 className="size-5" />}
                  title={
                    view === "pending"
                      ? "No requests waiting"
                      : view === "upcoming"
                        ? "Nothing booked yet"
                        : view === "past"
                          ? "No past meetings"
                          : "Nothing cancelled"
                  }
                  body={view === "upcoming" ? "Share one of your links and bookings will show up here." : undefined}
                />
              </div>
            ) : (
              <div className="space-y-8">
                {(q.data ? groups : [["2026-01-05", list] as [string, Booking[]]]).map(([day, items]) => (
                  <section key={day}>
                    <h2 className="mb-2.5 px-1 text-[13px] font-medium text-neutral-500">
                      {day === todayKey
                        ? "Today"
                        : day === tomorrowKey
                          ? "Tomorrow"
                          : fmtDay(Date.parse(`${day}T12:00:00Z`), "UTC", "EEEE, MMMM d")}
                    </h2>
                    <div className="surface divide-y divide-neutral-100 overflow-hidden dark:divide-neutral-800">
                      {items.map((b) => (
                        <Row
                          key={b.id}
                          b={b}
                          tz={tz}
                          h12={h12}
                          open={open === b.uid}
                          onToggle={() => setOpen(open === b.uid ? null : b.uid)}
                          view={view}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )
          }
        </Skeleton>
      </div>
    </div>
  );
}

function Row({
  b,
  tz,
  h12,
  open,
  onToggle,
  view,
}: {
  b: Booking;
  tz: string;
  h12: boolean;
  open: boolean;
  onToggle: () => void;
  view: View;
}) {
  const utils = api.useUtils();
  const refresh = () => Promise.all([utils.owner.bookings.invalidate(), utils.owner.counts.invalidate()]);
  const [mode, setMode] = React.useState<"idle" | "cancel" | "move">("idle");
  const [reason, setReason] = React.useState("");
  const cancel = api.owner.cancelBooking.useMutation({
    onSuccess: async () => {
      toast.success(b.status === "pending" ? "Declined" : "Cancelled. They've been told.");
      await refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const confirm = api.owner.confirmBooking.useMutation({
    onSuccess: async () => {
      toast.success("Confirmed and added to your calendar");
      await refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const loc = b.location;
  const meet = loc?.kind === "google_meet" ? loc.url : loc?.kind === "link" ? loc.url : undefined;
  const LocIcon =
    loc?.kind === "phone"
      ? Phone
      : loc?.kind === "in_person"
        ? MapPin
        : loc?.kind === "slack_huddle"
          ? SlackIcon
          : Video;
  const questions = b.eventType?.questions ?? [];

  return (
    <div className={cn("transition-colors", open && "bg-neutral-50/70 dark:bg-neutral-800/30")}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="focus-ring flex w-full items-center gap-4 px-4 py-3.5 text-left sm:px-5"
      >
        <div className="w-24 shrink-0 text-sm tabular-nums">
          <p className="font-medium">{fmtTime(b.startAt, tz, h12)}</p>
          <p className="text-xs text-neutral-500">{fmtTime(b.endAt, tz, h12)}</p>
        </div>
        <span className="h-9 w-[3px] shrink-0 rounded-full" style={{ background: b.eventType?.color ?? "#a1a1aa" }} />
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "truncate font-medium",
              view === "cancelled" &&
                "text-neutral-500 line-through decoration-neutral-300 dark:decoration-neutral-600",
            )}
          >
            {b.bookerName}
          </p>
          <p className="truncate text-sm text-neutral-500">{b.title}</p>
        </div>
        {b.status === "pending" ? (
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
            Request
          </span>
        ) : null}
        {b.rescheduleCount > 0 && view !== "cancelled" ? (
          <span className="hidden text-xs text-neutral-400 sm:inline">moved</span>
        ) : null}
        <LocIcon className="hidden size-4 text-neutral-400 sm:block" />
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={motionTransitions.springSnappy}
          className="text-neutral-400"
        >
          <ChevronDown className="size-4" />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={motionTransitions.springGentle}
            className="overflow-hidden"
          >
            {/* details align with the name column so the row reads as one surface */}
            <div className="space-y-4 pr-5 pb-5 pl-4 text-sm sm:pl-[152px]">
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-neutral-600 dark:text-neutral-400">
                <a
                  href={`mailto:${b.bookerEmail}`}
                  className="inline-flex items-center gap-1.5 hover:text-neutral-900 dark:hover:text-white"
                >
                  <Mail className="size-3.5" />
                  {b.bookerEmail}
                </a>
                {meet ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Video className="size-3.5" />
                    <a
                      href={meet}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-neutral-900 dark:hover:text-white"
                    >
                      {meet.replace(/^https?:\/\//, "")}
                    </a>
                    <button
                      type="button"
                      aria-label="Copy link"
                      onClick={() => {
                        void navigator.clipboard.writeText(meet);
                        toast.success("Copied");
                      }}
                      className="rounded p-0.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                    >
                      <Copy className="size-3.5" />
                    </button>
                  </span>
                ) : loc && loc.kind !== "google_meet" ? (
                  <span className="inline-flex items-center gap-1.5">
                    <LocIcon className="size-3.5" />
                    {loc.kind === "phone"
                      ? loc.number
                      : loc.kind === "in_person"
                        ? loc.address
                        : loc.kind === "slack_huddle"
                          ? `Slack Huddle · ${loc.username}${loc.workspace ? ` (${loc.workspace})` : ""}`
                          : ""}
                  </span>
                ) : null}
                <span className="text-neutral-400">
                  Their time: {fmtTime(b.startAt, b.bookerTz, true)} ({b.bookerTz.replace(/_/g, " ")})
                </span>
              </div>

              {b.notes ? (
                <p className="whitespace-pre-line rounded-xl bg-white p-3 leading-relaxed ring-1 ring-neutral-200/70 dark:bg-neutral-900 dark:ring-neutral-800">
                  {b.notes}
                </p>
              ) : null}
              {b.answers && Object.keys(b.answers).length ? (
                <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                  {Object.entries(b.answers).map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs text-neutral-500">{questions.find((q) => q.id === k)?.label ?? k}</dt>
                      <dd>{typeof v === "boolean" ? (v ? "Yes" : "No") : v}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {b.cancelReason ? (
                <p className="text-neutral-500">
                  {b.cancelledBy === "booker" ? "They said" : "You said"}: “{b.cancelReason}”
                </p>
              ) : null}

              {view === "upcoming" || view === "pending" ? (
                <AnimatePresence mode="wait" initial={false}>
                  {mode === "cancel" ? (
                    <motion.div
                      key="c"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      className="space-y-2"
                    >
                      <Textarea
                        autoFocus
                        rows={2}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="A note for them (optional)"
                      />
                      <div className="flex gap-2">
                        <Button
                          variant="danger"
                          size="sm"
                          loading={cancel.isPending}
                          onClick={() => cancel.mutate({ id: b.id, reason: reason || undefined })}
                        >
                          {b.status === "pending" ? "Decline request" : "Cancel meeting"}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setMode("idle")}>
                          Never mind
                        </Button>
                      </div>
                    </motion.div>
                  ) : mode === "move" ? (
                    <motion.div
                      key="m"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                    >
                      <Reschedule
                        b={b}
                        tz={tz}
                        h12={h12}
                        onClose={() => setMode("idle")}
                        onDone={async () => {
                          setMode("idle");
                          await refresh();
                        }}
                      />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="a"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="flex gap-2"
                    >
                      {b.status === "pending" ? (
                        <Button size="sm" loading={confirm.isPending} onClick={() => confirm.mutate({ id: b.id })}>
                          <Check className="size-3.5" /> Accept
                        </Button>
                      ) : null}
                      {b.eventTypeId && b.startAt > Date.now() ? (
                        <Button variant="outline" size="sm" onClick={() => setMode("move")}>
                          <CalendarClock className="size-3.5" /> Reschedule
                        </Button>
                      ) : null}
                      <Button variant="outline" size="sm" onClick={() => setMode("cancel")}>
                        <X className="size-3.5" /> {b.status === "pending" ? "Decline" : "Cancel"}
                      </Button>
                    </motion.div>
                  )}
                </AnimatePresence>
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

const STEP_MIN = 15;

/**
 * Move a booking to any future time, in the owner's own time zone. The link's rules don't apply to the
 * owner; times that clash with something on their calendar are marked, not hidden.
 */
function Reschedule({
  b,
  tz,
  h12,
  onClose,
  onDone,
}: {
  b: Booking;
  tz: string;
  h12: boolean;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const now = React.useMemo(() => Date.now(), []);
  const today = localDate(now, tz);
  const [month, setMonth] = React.useState(() => ymOf(localDate(Math.max(b.startAt, now), tz)));
  const [date, setDate] = React.useState<string | null>(() => localDate(Math.max(b.startAt, now), tz));
  const [slot, setSlot] = React.useState<number | null>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const duration = b.endAt - b.startAt;

  const days = React.useMemo(() => {
    const set = new Set<string>();
    for (let d = `${month}-01`; d.startsWith(month); d = addDays(d, 1)) if (d >= today) set.add(d);
    return set;
  }, [month, today]);
  const daySlots = React.useMemo(() => {
    if (!date) return [];
    const times = new Set<number>();
    for (let m = 0; m < 24 * 60; m += STEP_MIN) times.add(wallToUtc(date, m, tz));
    return [...times].filter((t) => t > now && localDate(t, tz) === date).sort((x, y) => x - y);
  }, [date, tz, now]);

  const q = api.owner.rescheduleBusy.useQuery(
    { id: b.id, from: daySlots[0] ?? 0, to: (daySlots.at(-1) ?? 0) + duration },
    { enabled: daySlots.length > 0, staleTime: 30_000 },
  );
  const clashes = (s: number) => (q.data?.busy ?? []).some((i) => i.start < s + duration && i.end > s);
  const move = api.owner.rescheduleBooking.useMutation({
    onSuccess: async () => {
      toast.success(`Moved. ${b.bookerName.split(" ")[0] || "They"}'ve been told.`);
      await onDone();
    },
    onError: (e) => toast.error(e.message),
  });

  // Open each day near its current time, or at 9am, instead of at midnight.
  React.useEffect(() => {
    const list = listRef.current;
    if (!list || !date) return;
    const anchor = localDate(b.startAt, tz) === date ? b.startAt : wallToUtc(date, 9 * 60, tz);
    const el = list.querySelector<HTMLElement>(`[data-at="${daySlots.find((t) => t >= anchor) ?? daySlots[0]}"]`);
    list.scrollTop = el ? el.offsetTop - list.offsetTop : 0;
  }, [date, daySlots, b.startAt, tz]);

  return (
    <div className="space-y-3">
      <p className="text-neutral-500">
        Pick any new time. Times marked busy clash with something else on your calendar.
      </p>
      <div className="grid gap-5 sm:grid-cols-[minmax(0,280px)_1fr]">
        <BookingCalendar
          month={month}
          onMonthChange={(m) => {
            setMonth(m);
            setSlot(null);
          }}
          selected={date}
          onSelect={(d) => {
            setDate(d);
            setSlot(null);
          }}
          available={days}
          today={today}
          minMonth={ymOf(today)}
        />
        <div className="min-w-0">
          {!date ? (
            <p className="pt-12 text-neutral-500">Choose a day.</p>
          ) : (
            <>
              <p className="mb-2 font-medium">{fmtDay(Date.parse(`${date}T12:00:00Z`), "UTC", "EEEE, MMMM d")}</p>
              {q.data?.error ? <p className="mb-2 text-red-600 dark:text-red-400">{q.data.error}</p> : null}
              <div ref={listRef} className="grid max-h-64 grid-cols-3 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-4">
                {daySlots.map((s) => {
                  const busy = clashes(s);
                  return (
                    <button
                      key={s}
                      type="button"
                      data-at={s}
                      onClick={() => setSlot(s)}
                      aria-pressed={slot === s}
                      title={busy ? "Busy on your calendar" : undefined}
                      className={cn(
                        "focus-ring rounded-lg px-2 py-1.5 text-center tabular-nums ring-1 transition-colors",
                        slot === s
                          ? "bg-[var(--accent)] text-white ring-[var(--accent)]"
                          : s === b.startAt || busy
                            ? "text-neutral-400 ring-neutral-200 dark:ring-neutral-800"
                            : "ring-neutral-200 hover:ring-neutral-400 dark:ring-neutral-800 dark:hover:ring-neutral-600",
                        busy && slot !== s && "line-through decoration-neutral-400/60",
                      )}
                    >
                      {fmtTime(s, tz, h12)}
                    </button>
                  );
                })}
              </div>
              {slot != null && clashes(slot) ? (
                <p className="mt-2 text-amber-600 dark:text-amber-400">
                  You're busy then. Move it anyway if you're sure.
                </p>
              ) : null}
            </>
          )}
        </div>
      </div>
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={slot == null || slot === b.startAt}
          loading={move.isPending}
          onClick={() => slot != null && move.mutate({ id: b.id, start: slot })}
        >
          {slot != null && slot !== b.startAt
            ? `Move to ${fmtDay(slot, tz, "EEE, MMM d")} at ${fmtTime(slot, tz, h12)}`
            : "Move meeting"}
        </Button>
        <Button variant="ghost" size="sm" onClick={onClose}>
          Never mind
        </Button>
      </div>
    </div>
  );
}
