"use client";

import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Plus, RefreshCw, Rss, Trash2 } from "lucide-react";
import * as React from "react";
import { Skeleton } from "skullet/react";
import { toast } from "sonner";
import { Button, Field, Input } from "~/components/kit";
import { StretchSwitch } from "~/components/ui/StretchSwitch";
import { GOOGLE_SCOPES } from "~/lib/google-scopes";
import { motionTransitions } from "~/lib/motion-tokens";
import { cn } from "~/lib/utils";
import { authClient } from "~/server/auth/client";
import { api, type RouterOutputs } from "~/trpc/react";

type Data = RouterOutputs["owner"]["calendars"];

const SAMPLE: Data = {
  accounts: [
    {
      id: "a",
      email: "you@gmail.com",
      lastSyncedAt: null,
      lastError: null,
      hasCalendarScope: true,
      calendars: ["Personal", "Work", "Birthdays"].map((name, i) => ({
        id: name,
        userId: "",
        accountId: "a",
        externalId: name,
        name,
        color: "#999",
        isPrimary: i === 0,
        canWrite: true,
        isConflict: i === 0,
        isDestination: i === 0,
      })),
    },
  ],
  feeds: [],
};

export function CalendarsPage() {
  const q = api.owner.calendars.useQuery();
  const utils = api.useUtils();
  const [linking, setLinking] = React.useState(false);
  const sync = api.owner.syncCalendars.useMutation({
    onSuccess: async (r) => {
      if (r.errors.length) toast.error(r.errors[0]);
      else toast.success("Calendars refreshed");
      await utils.owner.calendars.invalidate();
    },
  });

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Calendars</h1>
          <p className="mt-1 max-w-xl text-sm text-neutral-500">
            <b className="font-medium text-neutral-700 dark:text-neutral-300">Blocks time</b>: events there make you
            busy, so nobody can book over them.{" "}
            <b className="font-medium text-neutral-700 dark:text-neutral-300">Default for bookings</b>: where new
            bookings are added. A link can pick its own calendar in its settings.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" loading={sync.isPending} onClick={() => sync.mutate({})}>
            {!sync.isPending ? <RefreshCw className="size-4" /> : null} Refresh
          </Button>
          <Button
            loading={linking}
            onClick={async () => {
              setLinking(true);
              await authClient.linkSocial({
                provider: "google",
                callbackURL: "/dashboard/calendars",
                scopes: GOOGLE_SCOPES,
              });
            }}
          >
            {!linking ? <Plus className="size-4" /> : null} Connect Google account
          </Button>
        </div>
      </div>

      <div className="mt-8 space-y-6">
        <Skeleton data={q.data} sample={SAMPLE} id="calendars" label="Loading calendars">
          {(data) => (
            <div className="space-y-6">
              {data.accounts.map((a) => (
                <Account key={a.id} a={a} />
              ))}
              <Feeds feeds={data.feeds} />
            </div>
          )}
        </Skeleton>
      </div>
    </div>
  );
}

function Account({ a }: { a: Data["accounts"][number] }) {
  const utils = api.useUtils();
  const links = api.owner.eventTypes.useQuery();
  const usedBy = (calId: string) => (links.data ?? []).filter((l) => l.destinationCalendarId === calId);
  const set = api.owner.setCalendar.useMutation({
    onMutate: ({ id, isConflict, isDestination }) => {
      utils.owner.calendars.setData(undefined, (d) =>
        d
          ? {
              ...d,
              accounts: d.accounts.map((acc) => ({
                ...acc,
                calendars: acc.calendars.map((c) => ({
                  ...c,
                  isConflict: c.id === id && isConflict !== undefined ? isConflict : c.isConflict,
                  isDestination: isDestination
                    ? c.id === id
                    : c.id === id && isDestination === false
                      ? false
                      : c.isDestination,
                })),
              })),
            }
          : d,
      );
    },
    onError: (e) => {
      toast.error(e.message);
      void utils.owner.calendars.invalidate();
    },
  });
  const unlink = api.owner.unlinkAccount.useMutation({
    onSuccess: () => utils.owner.calendars.invalidate(),
    onError: (e) => toast.error(e.message),
  });

  return (
    <section className="surface overflow-hidden">
      <div className="flex items-center gap-3 border-neutral-100 border-b px-5 py-4 sm:px-6 dark:border-neutral-800">
        <GoogleMark />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{a.email ?? "Google account"}</p>
          {a.lastError ? (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-red-600">
              <AlertTriangle className="size-3" />{" "}
              {a.lastError.includes("401") || a.lastError.includes("invalid_grant")
                ? "Access expired, reconnect this account"
                : "Last check failed"}
            </p>
          ) : !a.hasCalendarScope ? (
            <p className="mt-0.5 text-xs text-amber-600">
              Calendar access wasn't granted. Connect it again and tick the calendar boxes.
            </p>
          ) : null}
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Remove account"
          onClick={() => confirm(`Disconnect ${a.email ?? "this account"}?`) && unlink.mutate({ id: a.id })}
        >
          <Trash2 className="size-4" />
        </Button>
      </div>
      <div className="grid grid-cols-[1fr_auto_auto] items-end gap-x-4 px-5 pt-3 pb-1 text-[11px] font-medium uppercase leading-tight tracking-wide text-neutral-400 sm:gap-x-6 sm:px-6">
        <span>Calendar</span>
        <span className="w-20 text-center">Blocks time</span>
        <span className="w-20 text-center">Default for bookings</span>
      </div>
      <ul className="pb-2">
        {a.calendars.map((c) => (
          <li key={c.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 px-5 py-2 sm:gap-x-6 sm:px-6">
            <span className="flex min-w-0 items-center gap-2.5 text-sm">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: c.color ?? "#a1a1aa" }} />
              <span className="min-w-0">
                <span className="flex items-center gap-2">
                  <span className="truncate">{c.name}</span>
                  {c.isPrimary ? <span className="text-xs text-neutral-400">primary</span> : null}
                  {!c.canWrite ? <span className="text-xs text-neutral-400">read-only</span> : null}
                </span>
                {usedBy(c.id).length ? (
                  <span className="block truncate text-xs text-neutral-500">
                    Bookings from{" "}
                    {usedBy(c.id)
                      .map((l) => l.title)
                      .join(", ")}
                  </span>
                ) : null}
              </span>
            </span>
            <span className="flex w-20 justify-center">
              <StretchSwitch checked={c.isConflict} onChange={(isConflict) => set.mutate({ id: c.id, isConflict })} />
            </span>
            <span className="flex w-20 justify-center">
              {c.canWrite ? (
                // biome-ignore lint/a11y/useSemanticElements: styled radio button, keeps radio semantics
                <button
                  type="button"
                  role="radio"
                  aria-checked={c.isDestination}
                  aria-label={`Add new bookings to ${c.name} by default`}
                  title={c.canWrite ? undefined : "You can't add events to this calendar"}
                  disabled={!c.canWrite}
                  onClick={() => set.mutate({ id: c.id, isDestination: true })}
                  className={cn(
                    "focus-ring grid size-5 place-items-center rounded-full border transition-colors disabled:opacity-25",
                    c.isDestination
                      ? "border-neutral-900 dark:border-white"
                      : "border-neutral-300 enabled:hover:border-neutral-500 dark:border-neutral-700",
                  )}
                >
                  <AnimatePresence>
                    {c.isDestination ? (
                      <motion.span
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        exit={{ scale: 0 }}
                        transition={motionTransitions.springSnappy}
                        className="size-2.5 rounded-full bg-neutral-900 dark:bg-white"
                      />
                    ) : null}
                  </AnimatePresence>
                </button>
              ) : (
                <span
                  className="text-sm text-neutral-300 dark:text-neutral-700"
                  title="You can't add events to this calendar"
                >
                  –
                </span>
              )}
            </span>
          </li>
        ))}
        {a.calendars.length === 0 ? (
          <li className="px-6 py-3 text-sm text-neutral-500">No calendars found. Try Refresh.</li>
        ) : null}
      </ul>
    </section>
  );
}

function Feeds({ feeds }: { feeds: Data["feeds"] }) {
  const utils = api.useUtils();
  const [name, setName] = React.useState("");
  const [url, setUrl] = React.useState("");
  const add = api.owner.addFeed.useMutation({
    onSuccess: async () => {
      setName("");
      setUrl("");
      await utils.owner.calendars.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const remove = api.owner.removeFeed.useMutation({ onSuccess: () => utils.owner.calendars.invalidate() });
  return (
    <section className="surface p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <Rss className="size-4 text-neutral-400" />
        <h2 className="font-semibold tracking-tight">Calendar feeds</h2>
      </div>
      <p className="mt-1 text-sm text-neutral-500">
        Any iCal/ICS link (iCloud, Outlook, a work calendar that blocks apps). Its events count as busy. Checked every
        few minutes.
      </p>
      <ul className="mt-4 space-y-2">
        {feeds.map((f) => (
          <li
            key={f.id}
            className="flex items-center gap-3 rounded-xl border border-neutral-200 px-3 py-2.5 text-sm dark:border-neutral-800"
          >
            <span className="font-medium">{f.name}</span>
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-neutral-400">{f.url}</span>
            {f.lastError ? <span className="text-xs text-red-600">{f.lastError}</span> : null}
            <Button variant="ghost" size="icon" aria-label="Remove feed" onClick={() => remove.mutate({ id: f.id })}>
              <Trash2 className="size-4" />
            </Button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate({ name, url });
        }}
        className="mt-4 grid gap-3 sm:grid-cols-[160px_1fr_auto] sm:items-end"
      >
        <Field label="Name" htmlFor="fname">
          <Input id="fname" required value={name} onChange={(e) => setName(e.target.value)} placeholder="iCloud" />
        </Field>
        <Field label="Feed URL" htmlFor="furl">
          <Input id="furl" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="webcal://…" />
        </Field>
        <Button type="submit" variant="outline" className="h-10" loading={add.isPending}>
          Add feed
        </Button>
      </form>
    </section>
  );
}

function GoogleMark() {
  return (
    <span className="grid size-9 place-items-center rounded-xl bg-neutral-100 dark:bg-neutral-800">
      <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
        <path
          fill="#4285F4"
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z"
        />
        <path
          fill="#34A853"
          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z"
        />
        <path
          fill="#FBBC05"
          d="M5.84 14.09A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.43.34-2.09V7.07H2.18A11 11 0 0 0 1 12c0 1.78.43 3.45 1.18 4.93l3.66-2.84z"
        />
        <path
          fill="#EA4335"
          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z"
        />
      </svg>
    </span>
  );
}
