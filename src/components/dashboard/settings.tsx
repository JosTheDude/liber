"use client";

import { Link2, Plus, X } from "lucide-react";
import * as React from "react";
import { Skeleton } from "skullet/react";
import { toast } from "sonner";
import { Avatar, Button, Field, Input, Segmented, Textarea } from "~/components/kit";
import { describeSocial, SocialIcon } from "~/components/socials";
import { TimezoneSelect } from "~/components/timezone-select";
import { type ButtonStatusState, MorphingButton } from "~/components/ui/MorphingButton";
import { cn } from "~/lib/utils";
import { api, type RouterOutputs } from "~/trpc/react";

const ACCENTS = ["#5b5bd6", "#0d9488", "#e5484d", "#f76b15", "#30a46c", "#0090ff", "#d6409f", "#18181b"];
type Me = RouterOutputs["owner"]["me"];

export function SettingsPage() {
  const q = api.owner.me.useQuery();
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <p className="mt-1 text-sm text-neutral-500">How you appear to people booking you.</p>
      <div className="mt-8">
        <Skeleton data={q.data} label="Loading settings">
          {(me) => <Form me={me} />}
        </Skeleton>
      </div>
    </div>
  );
}

function Form({ me }: { me: Me }) {
  const utils = api.useUtils();
  const [d, setD] = React.useState({
    name: me.name,
    bio: me.bio,
    timezone: me.timezone,
    accent: me.accent,
    timeFormat: me.timeFormat,
    avatarUrl: me.avatarUrl,
    socials: me.socials,
    weekStart: me.weekStart,
  });
  const [status, setStatus] = React.useState<ButtonStatusState>("idle");
  const save = api.owner.updateProfile.useMutation();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setStatus("loading");
        try {
          await save.mutateAsync({
            ...d,
            avatarUrl: d.avatarUrl || null,
            socials: d.socials.map((x) => x.trim()).filter(Boolean),
          });
          await utils.owner.me.invalidate();
          setStatus("success");
          setTimeout(() => setStatus("idle"), 1200);
        } catch (err) {
          setStatus("error");
          toast.error(err instanceof Error ? err.message : "Couldn't save");
          setTimeout(() => setStatus("idle"), 1500);
        }
      }}
      style={{ "--accent": d.accent } as React.CSSProperties}
      className="surface space-y-5 p-5 sm:p-6"
    >
      <div className="flex items-center gap-4">
        <Avatar src={d.avatarUrl} name={d.name || "?"} size={56} />
        <Field label="Photo URL" htmlFor="avatar" className="flex-1" optional>
          <Input
            id="avatar"
            value={d.avatarUrl ?? ""}
            onChange={(e) => setD({ ...d, avatarUrl: e.target.value })}
            placeholder="https://…"
          />
        </Field>
      </div>
      <Field label="Name" htmlFor="name">
        <Input id="name" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
      </Field>
      <Field
        label="Short bio"
        htmlFor="bio"
        optional
        hint="Shown under your name on your public page. Blank lines start a new paragraph. Supports **bold**, *italic* and [links](https://…); web addresses become links on their own."
      >
        <Textarea id="bio" rows={3} value={d.bio} onChange={(e) => setD({ ...d, bio: e.target.value })} />
      </Field>
      <Field
        label="Links"
        optional
        hint="Shown as icons on your public page and booking pages. Paste any profile link or an email address."
      >
        <SocialsEditor value={d.socials} onChange={(socials) => setD({ ...d, socials })} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Your time zone" hint="Used for emails to you and new schedules.">
          <TimezoneSelect value={d.timezone} onChange={(timezone) => setD({ ...d, timezone })} className="w-full" />
        </Field>
        <Field label="Clock">
          <Segmented
            value={d.timeFormat}
            onChange={(timeFormat) => setD({ ...d, timeFormat })}
            options={[
              { value: "12h", label: "1:30 pm" },
              { value: "24h", label: "13:30" },
            ]}
          />
        </Field>
      </div>
      <Field label="Calendar week" hint="How the month looks on your booking pages.">
        <Segmented
          value={d.weekStart}
          onChange={(weekStart) => setD({ ...d, weekStart })}
          options={[
            { value: "monday", label: <WeekOption start="monday" /> },
            { value: "sunday", label: <WeekOption start="sunday" /> },
          ]}
        />
      </Field>
      <Field label="Accent" hint="Used for highlights on your booking pages and emails.">
        <div className="flex flex-wrap gap-2">
          {ACCENTS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              onClick={() => setD({ ...d, accent: c })}
              className={cn(
                "focus-ring size-7 rounded-full transition-transform hover:scale-105",
                d.accent === c && "ring-2 ring-offset-2 ring-offset-white dark:ring-offset-neutral-900",
              )}
              style={{ background: c, ["--tw-ring-color" as string]: c }}
            />
          ))}
        </div>
      </Field>
      <div className="flex justify-end border-neutral-100 border-t pt-4 dark:border-neutral-800">
        <MorphingButton
          type="submit"
          status={status}
          idleText="Save"
          loadingText="Saving"
          successText="Saved"
          errorText="Error"
          className="h-9 min-w-24 rounded-[10px]"
        />
      </div>
    </form>
  );
}

/** "Mon first" with a tiny strip of the week, weekend days dimmed. */
function WeekOption({ start }: { start: "monday" | "sunday" }) {
  const days = start === "monday" ? ["M", "T", "W", "T", "F", "S", "S"] : ["S", "M", "T", "W", "T", "F", "S"];
  const weekend = start === "monday" ? [5, 6] : [0, 6];
  return (
    <span className="flex items-center gap-2">
      <span>{start === "monday" ? "Monday first" : "Sunday first"}</span>
      <span aria-hidden className="flex gap-px font-mono text-[10px] leading-none">
        {days.map((x, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed list of weekday letters
            key={i}
            className={cn(
              "grid size-3.5 place-items-center rounded-[3px]",
              weekend.includes(i)
                ? "text-neutral-400 dark:text-neutral-500"
                : "bg-neutral-200/80 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300",
            )}
          >
            {x}
          </span>
        ))}
      </span>
    </span>
  );
}

function SocialsEditor({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const rows = value.length ? value : [""];
  const set = (i: number, v: string) => onChange(rows.map((r, j) => (j === i ? v : r)));
  return (
    <div className="space-y-2">
      {rows.map((url, i) => {
        const s = url.trim() ? describeSocial(normalizeSocial(url)) : null;
        return (
          <div key={i} className="flex items-center gap-2">
            <span
              title={s?.label}
              className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-neutral-200 text-neutral-500 dark:border-neutral-800 dark:text-neutral-400"
            >
              {s ? <SocialIcon social={s} /> : <Link2 className="size-4 opacity-50" />}
            </span>
            <Input
              aria-label={`Link ${i + 1}`}
              value={url}
              onChange={(e) => set(i, e.target.value)}
              placeholder={i === 0 ? "github.com/you" : "https://…"}
              className="flex-1"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Remove link"
              onClick={() => onChange(rows.filter((_, j) => j !== i))}
              className={cn(rows.length === 1 && !url && "invisible")}
            >
              <X className="size-4" />
            </Button>
          </div>
        );
      })}
      {rows.length < 12 ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange([...rows, ""])} className="-ml-2">
          <Plus className="size-4" /> Add link
        </Button>
      ) : null}
    </div>
  );
}

/** Mirror of the server's normalisation, for the icon preview. */
function normalizeSocial(v: string) {
  const t = v.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return t;
  return t.includes("@") && !t.includes("/") ? `mailto:${t}` : `https://${t}`;
}
