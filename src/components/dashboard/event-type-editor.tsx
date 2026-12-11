"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Clock, Copy, GripVertical, MapPin, Phone, Plus, Ticket, Trash2, Video, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { Skeleton } from "skullet/react";
import { toast } from "sonner";
import { CopyButton } from "~/components/copy-button";
import { Avatar, Button, Field, Input, Segmented, Select, Textarea } from "~/components/kit";
import { SlackIcon } from "~/components/socials";
import { type ButtonStatusState, MorphingButton } from "~/components/ui/MorphingButton";
import { StretchSwitch } from "~/components/ui/StretchSwitch";
import { DEFAULT_EVENT_TITLE, EVENT_TITLE_TOKENS, renderEventTitle } from "~/lib/event-title";
import { fmtDuration } from "~/lib/format";
import { motionTransitions } from "~/lib/motion-tokens";
import { cn } from "~/lib/utils";
import type { LocationOption, Question } from "~/server/db/schema";
import { api, type RouterInputs, type RouterOutputs } from "~/trpc/react";

type Data = RouterInputs["owner"]["saveEventType"]["data"];

const COLORS = ["#5b5bd6", "#0d9488", "#e5484d", "#f76b15", "#ffb224", "#30a46c", "#0090ff", "#d6409f", "#18181b"];
const PRESET_DURATIONS = [15, 20, 30, 45, 60, 90];

const blank: Data = {
  slug: "",
  title: "",
  description: "",
  durations: [30],
  defaultDuration: 30,
  locations: [{ kind: "google_meet" }],
  scheduleId: null,
  bufferBefore: 0,
  bufferAfter: 0,
  minNoticeMin: 240,
  windowDays: 30,
  slotIntervalMin: null,
  dailyCap: null,
  visibility: "public",
  requiresConfirmation: false,
  askNotes: true,
  eventTitle: null,
  questions: [],
  color: COLORS[0]!,
  enabled: true,
  destinationCalendarId: null,
};

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 60);

export function EventTypeEditor({ id }: { id: string | null }) {
  const router = useRouter();
  const utils = api.useUtils();
  const q = api.owner.eventType.useQuery({ id: id ?? "" }, { enabled: !!id });
  const schedules = api.owner.schedules.useQuery();
  const me = api.owner.me.useQuery();
  const calendars = api.owner.calendars.useQuery();
  const [d, setD] = React.useState<Data | null>(id ? null : blank);
  const [slugTouched, setSlugTouched] = React.useState(!!id);
  const [status, setStatus] = React.useState<ButtonStatusState>("idle");
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (q.data && !d) {
      const { singleUseLinks: _l, id: _i, userId: _u, createdAt: _c, updatedAt: _up, position: _p, ...rest } = q.data;
      setD(rest);
    }
  }, [q.data, d]);

  const save = api.owner.saveEventType.useMutation();
  const set = <K extends keyof Data>(k: K, v: Data[K]) => setD((x) => (x ? { ...x, [k]: v } : x));

  const onSave = async () => {
    if (!d) return;
    const errs: Record<string, string> = {};
    if (!d.title.trim()) errs.title = "Give it a name";
    if (!d.slug) errs.slug = "Pick a URL";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setStatus("loading");
    try {
      const r = await save.mutateAsync({ id, data: d });
      setStatus("success");
      await utils.owner.eventTypes.invalidate();
      await utils.owner.eventType.invalidate();
      setTimeout(() => setStatus("idle"), 1200);
      if (!id) router.replace(`/dashboard/links/${r.id}`);
    } catch (e) {
      setStatus("error");
      const msg = e instanceof Error ? e.message : "Couldn't save";
      if (/URL/i.test(msg)) setErrors({ slug: msg });
      toast.error(msg);
      setTimeout(() => setStatus("idle"), 1500);
    }
  };

  // ⌘S saves.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        void onSave();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div>
      <div className="sticky top-0 z-20 -mx-4 mb-6 flex items-center gap-3 bg-neutral-50/85 px-4 py-3 backdrop-blur-md sm:-mx-8 sm:px-8 lg:top-0 dark:bg-neutral-950/85">
        <Link
          href="/dashboard/links"
          className="focus-ring grid size-8 place-items-center rounded-full border border-neutral-200 text-neutral-500 transition hover:text-neutral-900 dark:border-neutral-800 dark:hover:text-white"
          aria-label="Back to links"
        >
          <ArrowLeft className="size-4" />
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold tracking-tight">
          {d?.title || (id ? "" : "New link")}
        </h1>
        {id && d ? <CopyButton text={`${window.location.origin}/${d.slug}`} label="Copy link" /> : null}
        <MorphingButton
          status={status}
          onClick={onSave}
          idleText={id ? "Save" : "Create"}
          loadingText="Saving"
          successText="Saved"
          errorText="Fix errors"
          className="h-9 min-w-24 rounded-[10px]"
        />
      </div>

      <Skeleton data={d} sample={blank} label="Loading link">
        {(data) => (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="space-y-6">
              <Section title="Basics">
                <Field label="Name" htmlFor="title" error={errors.title}>
                  <Input
                    id="title"
                    value={data.title}
                    placeholder="Coffee chat"
                    onChange={(e) => {
                      set("title", e.target.value);
                      if (!slugTouched) set("slug", slugify(e.target.value));
                    }}
                  />
                </Field>
                <Field label="URL" htmlFor="slug" error={errors.slug}>
                  <div className="flex items-center overflow-hidden rounded-[10px] border border-neutral-200 bg-white focus-within:border-neutral-400 focus-within:ring-4 focus-within:ring-neutral-900/5 dark:border-neutral-800 dark:bg-neutral-900">
                    <span className="pl-3 font-mono text-sm text-neutral-400">
                      {typeof window !== "undefined" ? window.location.host : ""}/
                    </span>
                    <input
                      id="slug"
                      value={data.slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        set("slug", slugify(e.target.value));
                      }}
                      className="h-10 min-w-0 flex-1 bg-transparent pr-3 font-mono text-sm outline-none"
                    />
                  </div>
                </Field>
                <Field
                  label="Description"
                  htmlFor="desc"
                  optional
                  hint="Shown on the booking page. Supports **bold**, *italic*, [links](https://…) and blank lines between paragraphs."
                >
                  <Textarea
                    id="desc"
                    rows={3}
                    value={data.description}
                    onChange={(e) => set("description", e.target.value)}
                    placeholder="What this meeting is for"
                  />
                </Field>
                <Field label="Color">
                  <div className="flex flex-wrap gap-2">
                    {COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={c}
                        onClick={() => set("color", c)}
                        className={cn(
                          "focus-ring relative size-7 rounded-full transition-transform hover:scale-105",
                          data.color === c && "ring-2 ring-offset-2 ring-offset-white dark:ring-offset-neutral-900",
                        )}
                        style={{ background: c, ["--tw-ring-color" as string]: c }}
                      />
                    ))}
                  </div>
                </Field>
              </Section>

              <Section title="Length" description="Offer one length, or let people choose.">
                <div className="flex flex-wrap gap-2">
                  {[...new Set([...PRESET_DURATIONS, ...data.durations])]
                    .sort((a, b) => a - b)
                    .map((m) => {
                      const on = data.durations.includes(m);
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            const next = on
                              ? data.durations.filter((x) => x !== m)
                              : [...data.durations, m].sort((a, b) => a - b);
                            if (!next.length) return;
                            setD({
                              ...data,
                              durations: next,
                              defaultDuration: next.includes(data.defaultDuration) ? data.defaultDuration : next[0]!,
                            });
                          }}
                          className={cn(
                            "focus-ring h-9 rounded-full border px-3.5 text-sm tabular-nums transition-colors",
                            on
                              ? "border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900"
                              : "border-neutral-200 text-neutral-600 hover:border-neutral-400 dark:border-neutral-800 dark:text-neutral-400",
                          )}
                        >
                          {fmtDuration(m)}
                        </button>
                      );
                    })}
                  <CustomDuration
                    onAdd={(m) =>
                      !data.durations.includes(m) &&
                      setD({ ...data, durations: [...data.durations, m].sort((a, b) => a - b) })
                    }
                  />
                </div>
                {data.durations.length > 1 ? (
                  <Field label="Selected by default">
                    <Segmented
                      value={data.defaultDuration}
                      onChange={(v) => set("defaultDuration", v)}
                      options={data.durations.map((m) => ({ value: m, label: fmtDuration(m) }))}
                    />
                  </Field>
                ) : null}
              </Section>

              <Section title="Where" description="With more than one, the guest picks.">
                <Locations value={data.locations} onChange={(v) => set("locations", v)} />
                <CalendarPicker
                  value={data.destinationCalendarId ?? null}
                  onChange={(v) => set("destinationCalendarId", v)}
                  accounts={calendars.data?.accounts ?? []}
                />
                <EventTitleField
                  value={data.eventTitle ?? ""}
                  onChange={(v) => set("eventTitle", v || null)}
                  link={data.title}
                  host={me.data?.name ?? ""}
                />
              </Section>

              <Section title="When">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Hours"
                    htmlFor="sched"
                    hint={
                      <Link href="/dashboard/availability" className="underline underline-offset-2">
                        Edit schedules
                      </Link>
                    }
                  >
                    <Select
                      id="sched"
                      value={data.scheduleId ?? ""}
                      onChange={(e) => set("scheduleId", e.target.value || null)}
                    >
                      <option value="">Default schedule</option>
                      {schedules.data?.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Start times every" htmlFor="interval">
                    <Select
                      id="interval"
                      value={data.slotIntervalMin ?? ""}
                      onChange={(e) => set("slotIntervalMin", e.target.value ? Number(e.target.value) : null)}
                    >
                      <option value="">Length of the meeting</option>
                      {[10, 15, 20, 30, 60].map((m) => (
                        <option key={m} value={m}>
                          {fmtDuration(m)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Minimum notice" htmlFor="notice">
                    <Select
                      id="notice"
                      value={data.minNoticeMin}
                      onChange={(e) => set("minNoticeMin", Number(e.target.value))}
                    >
                      {[0, 30, 60, 120, 240, 720, 1440, 2880, 10080].map((m) => (
                        <option key={m} value={m}>
                          {m === 0
                            ? "None"
                            : m < 1440
                              ? `${m / 60 >= 1 ? `${m / 60} hour${m > 60 ? "s" : ""}` : `${m} min`}`
                              : `${m / 1440} day${m > 1440 ? "s" : ""}`}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Bookable up to" htmlFor="window">
                    <Select
                      id="window"
                      value={data.windowDays}
                      onChange={(e) => set("windowDays", Number(e.target.value))}
                    >
                      {[7, 14, 30, 60, 90, 180, 365].map((n) => (
                        <option key={n} value={n}>
                          {n} days ahead
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Break before" htmlFor="bb">
                    <Select
                      id="bb"
                      value={data.bufferBefore}
                      onChange={(e) => set("bufferBefore", Number(e.target.value))}
                    >
                      {[0, 5, 10, 15, 30, 60].map((m) => (
                        <option key={m} value={m}>
                          {m ? `${m} min` : "None"}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Break after" htmlFor="ba">
                    <Select
                      id="ba"
                      value={data.bufferAfter}
                      onChange={(e) => set("bufferAfter", Number(e.target.value))}
                    >
                      {[0, 5, 10, 15, 30, 60].map((m) => (
                        <option key={m} value={m}>
                          {m ? `${m} min` : "None"}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Max per day" htmlFor="cap">
                    <Select
                      id="cap"
                      value={data.dailyCap ?? ""}
                      onChange={(e) => set("dailyCap", e.target.value ? Number(e.target.value) : null)}
                    >
                      <option value="">No limit</option>
                      {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
              </Section>

              <Section title="Questions" description="Name and email are always asked.">
                <Questions value={data.questions} onChange={(v) => set("questions", v)} />
                <StretchSwitch
                  checked={data.askNotes}
                  onChange={(v) => set("askNotes", v)}
                  label={<span className="text-sm">Ask “Anything to prepare?”</span>}
                  description="An optional box for context, links or an agenda."
                  className="mt-4 border-neutral-100 border-t pt-4 dark:border-neutral-800"
                />
              </Section>

              <Section title="Who can book">
                <Segmented
                  value={data.visibility}
                  onChange={(v) => set("visibility", v)}
                  options={[
                    { value: "public", label: "Listed" },
                    { value: "unlisted", label: "Anyone with the link" },
                    { value: "single_use", label: "Invite links" },
                  ]}
                />
                <p className="text-xs text-neutral-500">
                  {data.visibility === "public"
                    ? "Shown on your public page."
                    : data.visibility === "unlisted"
                      ? "Hidden from your page; works for anyone with the URL."
                      : "Only personal links you create below work, each for one booking."}
                </p>
                <StretchSwitch
                  checked={data.requiresConfirmation}
                  onChange={(v) => set("requiresConfirmation", v)}
                  label={<span className="text-sm">Approve each booking</span>}
                  description="Requests wait for you to accept them."
                  className="pt-2"
                />
                <StretchSwitch
                  checked={data.enabled}
                  onChange={(v) => set("enabled", v)}
                  label={<span className="text-sm">Bookable</span>}
                  description="Turn off to pause this link."
                />
                {id && data.visibility === "single_use" ? <InviteLinks eventTypeId={id} slug={data.slug} /> : null}
              </Section>
            </div>

            <Preview data={data} owner={me.data ? { name: me.data.name, avatarUrl: me.data.avatarUrl } : null} />
          </div>
        )}
      </Skeleton>
    </div>
  );
}

function CalendarPicker({
  value,
  onChange,
  accounts,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  accounts: RouterOutputs["owner"]["calendars"]["accounts"];
}) {
  const writable = accounts
    .map((a) => ({ ...a, calendars: a.calendars.filter((c) => c.canWrite) }))
    .filter((a) => a.calendars.length);
  const def = accounts.flatMap((a) => a.calendars).find((c) => c.isDestination);
  const missing = value && !writable.some((a) => a.calendars.some((c) => c.id === value));
  return (
    <Field
      label="Add bookings to"
      htmlFor="dest"
      className="mt-4"
      hint={
        writable.length ? (
          <>
            Events for this link go into this calendar.{" "}
            <Link href="/dashboard/calendars" className="underline underline-offset-2">
              Manage calendars
            </Link>
          </>
        ) : (
          <Link href="/dashboard/calendars" className="underline underline-offset-2">
            Connect a Google calendar first
          </Link>
        )
      }
    >
      <Select
        id="dest"
        value={missing ? "" : (value ?? "")}
        onChange={(e) => onChange(e.target.value || null)}
        disabled={!writable.length}
      >
        <option value="">Default{def ? ` (${def.name})` : ""}</option>
        {writable.map((a) => (
          <optgroup key={a.id} label={a.email ?? "Google account"}>
            {a.calendars.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </optgroup>
        ))}
      </Select>
    </Field>
  );
}

function EventTitleField({
  value,
  onChange,
  link,
  host,
}: {
  value: string;
  onChange: (v: string) => void;
  link: string;
  host: string;
}) {
  const ref = React.useRef<HTMLInputElement>(null);
  const insert = (token: string) => {
    const el = ref.current;
    const text = value;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? start;
    const before = text.slice(0, start);
    const pad = before && !/\s$/.test(before) ? " " : "";
    const next = `${before}${pad}${token}${text.slice(end)}`;
    onChange(next);
    const caret = start + pad.length + token.length;
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(caret, caret);
    });
  };
  const sample = renderEventTitle(value, { name: "Sam Rivera", link: link || "Your link", host: host || "You" });
  return (
    <Field
      label="Calendar event title"
      htmlFor="evtitle"
      className="mt-4"
      hint={
        <>
          Shows as <span className="font-medium text-neutral-700 dark:text-neutral-300">“{sample}”</span>. Your guest
          sees this title too.
        </>
      }
    >
      <Input
        ref={ref}
        id="evtitle"
        value={value}
        maxLength={120}
        placeholder={DEFAULT_EVENT_TITLE}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
      />
      <div className="flex flex-wrap gap-1.5 pt-0.5">
        {EVENT_TITLE_TOKENS.map((t) => (
          <button
            key={t.token}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insert(t.token)}
            className="focus-ring inline-flex h-7 items-center gap-1 rounded-full border border-neutral-200 px-2.5 text-neutral-600 text-xs transition-colors hover:border-neutral-400 hover:text-neutral-900 dark:border-neutral-800 dark:text-neutral-400 dark:hover:border-neutral-600 dark:hover:text-white"
          >
            <Plus className="size-3" />
            {t.label}
          </button>
        ))}
      </div>
    </Field>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="surface space-y-4 p-5 sm:p-6">
      <div>
        <h2 className="font-semibold tracking-tight">{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-neutral-500">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

function CustomDuration({ onAdd }: { onAdd: (m: number) => void }) {
  const [v, setV] = React.useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const n = Number(v);
        if (n >= 5 && n <= 720) {
          onAdd(Math.round(n));
          setV("");
        }
      }}
      className="flex h-9 items-center rounded-full border border-dashed border-neutral-300 pr-1 pl-3 dark:border-neutral-700"
    >
      <input
        value={v}
        onChange={(e) => setV(e.target.value.replace(/\D/g, ""))}
        placeholder="Custom"
        inputMode="numeric"
        className="w-14 bg-transparent text-sm outline-none placeholder:text-neutral-400"
      />
      <span className="mr-1 text-xs text-neutral-400">min</span>
      <button
        type="submit"
        aria-label="Add length"
        className="grid size-7 place-items-center rounded-full text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
      >
        <Plus className="size-3.5" />
      </button>
    </form>
  );
}

function Locations({ value, onChange }: { value: LocationOption[]; onChange: (v: LocationOption[]) => void }) {
  const kinds: { kind: LocationOption["kind"]; label: string; icon: React.ReactNode }[] = [
    { kind: "google_meet", label: "Google Meet", icon: <Video className="size-4" /> },
    { kind: "link", label: "Video link", icon: <Video className="size-4" /> },
    { kind: "phone", label: "Phone call", icon: <Phone className="size-4" /> },
    { kind: "in_person", label: "In person", icon: <MapPin className="size-4" /> },
    { kind: "slack_huddle", label: "Slack Huddle", icon: <SlackIcon className="size-3.5" /> },
  ];
  const update = (i: number, l: LocationOption) => onChange(value.map((x, j) => (j === i ? l : x)));
  return (
    <div className="space-y-2">
      <AnimatePresence initial={false}>
        {value.map((l, i) => (
          <motion.div
            key={`${l.kind}-${i}`}
            layout
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={motionTransitions.springGentle}
            className="overflow-hidden"
          >
            <div className="flex items-center gap-2 rounded-xl border border-neutral-200 p-2 pl-3 dark:border-neutral-800">
              <span className="text-neutral-400">{kinds.find((k) => k.kind === l.kind)?.icon}</span>
              <span className="w-28 shrink-0 text-sm">{kinds.find((k) => k.kind === l.kind)?.label}</span>
              {l.kind === "link" ? (
                <Input
                  className="h-8"
                  placeholder="https://zoom.us/j/…"
                  value={l.url}
                  onChange={(e) => update(i, { ...l, url: e.target.value })}
                />
              ) : l.kind === "in_person" ? (
                <Input
                  className="h-8"
                  placeholder="Address"
                  value={l.address}
                  onChange={(e) => update(i, { ...l, address: e.target.value })}
                />
              ) : l.kind === "slack_huddle" ? (
                <Input
                  className="h-8"
                  placeholder="Workspace, e.g. Hack Club (optional)"
                  title="Guests give their Slack username. Naming the workspace tells them which Slack you mean."
                  value={l.workspace ?? ""}
                  onChange={(e) => update(i, { ...l, workspace: e.target.value })}
                />
              ) : (
                <span className="flex-1 text-xs text-neutral-500">
                  {l.kind === "google_meet" ? "A Meet link is made for each booking" : "Guest gives their number"}
                </span>
              )}
              <Button
                variant="ghost"
                size="icon"
                aria-label="Remove"
                onClick={() => onChange(value.filter((_, j) => j !== i))}
              >
                <X className="size-4" />
              </Button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
      <div className="flex flex-wrap gap-2 pt-1">
        {kinds
          .filter((k) => k.kind === "link" || k.kind === "in_person" || !value.some((v) => v.kind === k.kind))
          .map((k) => (
            <Button
              key={k.kind}
              variant="outline"
              size="sm"
              onClick={() =>
                onChange([
                  ...value,
                  k.kind === "link"
                    ? { kind: "link", url: "" }
                    : k.kind === "in_person"
                      ? { kind: "in_person", address: "" }
                      : ({ kind: k.kind } as LocationOption),
                ])
              }
            >
              <Plus className="size-3.5" /> {k.label}
            </Button>
          ))}
      </div>
    </div>
  );
}

function Questions({ value, onChange }: { value: Question[]; onChange: (v: Question[]) => void }) {
  const update = (i: number, q: Question) => onChange(value.map((x, j) => (j === i ? q : x)));
  return (
    <div className="space-y-2">
      <AnimatePresence initial={false}>
        {value.map((q, i) => (
          <motion.div
            key={q.id}
            layout
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={motionTransitions.springGentle}
            className="overflow-hidden"
          >
            <div className="space-y-2 rounded-xl border border-neutral-200 p-3 dark:border-neutral-800">
              <div className="flex items-center gap-2">
                <GripVertical className="size-4 shrink-0 text-neutral-300" />
                <Input
                  className="h-8"
                  placeholder="Question"
                  value={q.label}
                  onChange={(e) => update(i, { ...q, label: e.target.value })}
                />
                <Select
                  className="h-8 w-36 shrink-0"
                  value={q.type}
                  onChange={(e) => update(i, { ...q, type: e.target.value as Question["type"] })}
                >
                  <option value="text">Short text</option>
                  <option value="textarea">Long text</option>
                  <option value="select">Choice</option>
                  <option value="checkbox">Checkbox</option>
                  <option value="phone">Phone</option>
                </Select>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Remove question"
                  onClick={() => onChange(value.filter((_, j) => j !== i))}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
              {q.type === "select" ? (
                <Input
                  className="h-8"
                  placeholder="Choices, separated by commas"
                  value={(q.options ?? []).join(", ")}
                  onChange={(e) =>
                    update(i, {
                      ...q,
                      options: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                />
              ) : (
                <Input
                  className="h-8"
                  placeholder={q.type === "checkbox" ? "Checkbox text" : "Placeholder (optional)"}
                  value={q.placeholder ?? ""}
                  onChange={(e) => update(i, { ...q, placeholder: e.target.value || undefined })}
                />
              )}
              <label className="flex items-center gap-2 pl-6 text-xs text-neutral-500">
                <input
                  type="checkbox"
                  className="accent-neutral-900"
                  checked={q.required}
                  onChange={(e) => update(i, { ...q, required: e.target.checked })}
                />
                Required
              </label>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          onChange([...value, { id: crypto.randomUUID().slice(0, 8), label: "", type: "text", required: false }])
        }
      >
        <Plus className="size-3.5" /> Add question
      </Button>
    </div>
  );
}

function InviteLinks({ eventTypeId, slug }: { eventTypeId: string; slug: string }) {
  const utils = api.useUtils();
  const q = api.owner.eventType.useQuery({ id: eventTypeId });
  const [note, setNote] = React.useState("");
  const create = api.owner.createSingleUseLink.useMutation({
    onSuccess: async (r) => {
      const url = `${window.location.origin}/${r.slug}/${r.token}`;
      void navigator.clipboard.writeText(url);
      toast.success("Invite link copied");
      setNote("");
      await utils.owner.eventType.invalidate({ id: eventTypeId });
    },
  });
  const revoke = api.owner.revokeSingleUseLink.useMutation({
    onSuccess: () => utils.owner.eventType.invalidate({ id: eventTypeId }),
  });
  return (
    <div className="space-y-3 border-neutral-100 border-t pt-4 dark:border-neutral-800">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate({ eventTypeId, note: note || undefined });
        }}
        className="flex gap-2"
      >
        <Input
          className="h-9"
          placeholder="Who's it for? (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <Button type="submit" loading={create.isPending}>
          <Ticket className="size-4" /> New invite
        </Button>
      </form>
      <ul className="space-y-1">
        {q.data?.singleUseLinks.map((l) => (
          <li key={l.id} className="flex items-center gap-2 text-sm">
            <span className={cn("min-w-0 flex-1 truncate", l.usedAt && "text-neutral-400 line-through")}>
              {l.note || <span className="font-mono text-xs">{l.token}</span>}
            </span>
            {l.usedAt ? (
              <span className="text-xs text-neutral-400">used</span>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  void navigator.clipboard.writeText(`${window.location.origin}/${slug}/${l.token}`);
                  toast.success("Copied");
                }}
              >
                <Copy className="size-3.5" />
              </Button>
            )}
            <Button variant="ghost" size="sm" aria-label="Delete invite" onClick={() => revoke.mutate({ id: l.id })}>
              <X className="size-3.5" />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Preview({ data, owner }: { data: Data; owner: { name: string; avatarUrl: string | null } | null }) {
  return (
    <aside className="lg:sticky lg:top-20 lg:self-start">
      <p className="mb-2 px-1 text-xs font-medium uppercase tracking-wide text-neutral-400">Preview</p>
      <motion.div layout className="surface overflow-hidden">
        <div className="h-1" style={{ background: data.color }} />
        <div className="p-5">
          {owner ? (
            <div className="flex items-center gap-2">
              <Avatar src={owner.avatarUrl} name={owner.name} size={22} />
              <span className="text-xs text-neutral-500">{owner.name}</span>
            </div>
          ) : null}
          <p className="mt-2.5 text-lg font-semibold leading-snug tracking-tight">{data.title || "Untitled"}</p>
          {data.description ? (
            <p className="mt-1.5 line-clamp-4 whitespace-pre-line text-sm text-neutral-500">{data.description}</p>
          ) : null}
          <div className="mt-4 space-y-2 text-sm text-neutral-600 dark:text-neutral-400">
            <p className="flex items-center gap-2">
              <Clock className="size-4 text-neutral-400" />
              {data.durations.map(fmtDuration).join(" / ")}
            </p>
            {data.locations[0] ? (
              <p className="flex items-center gap-2">
                <Video className="size-4 text-neutral-400" />
                {data.locations.length > 1
                  ? `${data.locations.length} options`
                  : data.locations[0].kind === "google_meet"
                    ? "Google Meet"
                    : data.locations[0].kind === "phone"
                      ? "Phone call"
                      : data.locations[0].kind === "slack_huddle"
                        ? "Slack Huddle"
                        : data.locations[0].kind === "link"
                          ? "Video call"
                          : "In person"}
              </p>
            ) : null}
          </div>
          <div className="mt-5 grid grid-cols-7 gap-1" aria-hidden>
            {Array.from({ length: 21 }, (_, i) => (
              <div
                key={i}
                className={cn(
                  "aspect-square rounded-md",
                  [8, 9, 10, 15, 16, 17].includes(i) ? "" : "bg-neutral-100 dark:bg-neutral-800/60",
                )}
                style={
                  [8, 9, 10, 15, 16, 17].includes(i)
                    ? { background: `color-mix(in oklab, ${data.color} 16%, transparent)` }
                    : undefined
                }
              />
            ))}
          </div>
        </div>
      </motion.div>
      <p className="mt-3 px-1 font-mono text-xs text-neutral-400">/{data.slug || "…"}</p>
    </aside>
  );
}
