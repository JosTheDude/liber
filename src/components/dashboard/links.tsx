"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Clock,
  Copy,
  CopyPlus,
  EyeOff,
  Link2,
  MoreHorizontal,
  Pencil,
  Plus,
  Ticket,
  Trash2,
  Video,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { Skeleton } from "skullet/react";
import { toast } from "sonner";
import { CopyButton } from "~/components/copy-button";
import { Button, Empty } from "~/components/kit";
import { StretchSwitch } from "~/components/ui/StretchSwitch";
import { fmtDuration } from "~/lib/format";
import { motionTransitions } from "~/lib/motion-tokens";
import { cn } from "~/lib/utils";
import { api, type RouterOutputs } from "~/trpc/react";

type ET = RouterOutputs["owner"]["eventTypes"][number];

const SAMPLE = [
  {
    id: "a",
    title: "Quick intro",
    slug: "intro",
    durations: [15],
    color: "#999",
    enabled: true,
    visibility: "public",
    locations: [{ kind: "google_meet" }],
  },
  {
    id: "b",
    title: "Chat",
    slug: "chat",
    durations: [30, 60],
    color: "#999",
    enabled: true,
    visibility: "public",
    locations: [{ kind: "google_meet" }],
  },
] as unknown as ET[];

export function LinksPage() {
  const q = api.owner.eventTypes.useQuery();
  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Links</h1>
          <p className="mt-1 text-sm text-neutral-500">Each link is a kind of meeting people can book.</p>
        </div>
        <Link href="/dashboard/links/new">
          <Button>
            <Plus className="size-4" /> New link
          </Button>
        </Link>
      </div>
      <div className="mt-8">
        <Skeleton data={q.data} sample={SAMPLE} id="links" label="Loading links">
          {(list) =>
            list.length === 0 ? (
              <div className="surface">
                <Empty
                  icon={<Link2 className="size-5" />}
                  title="No links yet"
                  body="Create one and share it."
                  action={
                    <Link href="/dashboard/links/new">
                      <Button>New link</Button>
                    </Link>
                  }
                />
              </div>
            ) : (
              <div className="surface divide-y divide-neutral-100 dark:divide-neutral-800">
                <AnimatePresence initial={false}>
                  {list.map((et) => (
                    <LinkRow key={et.id} et={et} />
                  ))}
                </AnimatePresence>
              </div>
            )
          }
        </Skeleton>
      </div>
    </div>
  );
}

function LinkRow({ et }: { et: ET }) {
  const utils = api.useUtils();
  const [menu, setMenu] = React.useState(false);
  const router = useRouter();
  const toggle = api.owner.toggleEventType.useMutation({
    onMutate: async ({ enabled }) => {
      utils.owner.eventTypes.setData(undefined, (d) => d?.map((x) => (x.id === et.id ? { ...x, enabled } : x)));
    },
    onError: () => utils.owner.eventTypes.invalidate(),
  });
  const dup = api.owner.duplicateEventType.useMutation({ onSuccess: () => utils.owner.eventTypes.invalidate() });
  const del = api.owner.deleteEventType.useMutation({ onSuccess: () => utils.owner.eventTypes.invalidate() });
  const url = typeof window !== "undefined" ? `${window.location.origin}/${et.slug}` : `/${et.slug}`;

  return (
    <motion.div
      layout
      exit={{ opacity: 0, height: 0 }}
      transition={motionTransitions.springGentle}
      className="relative flex items-center gap-4 px-4 py-4 sm:px-5"
    >
      <span
        className="h-10 w-1 shrink-0 rounded-full"
        style={{ background: et.color, opacity: et.enabled ? 1 : 0.35 }}
      />
      <Link href={`/dashboard/links/${et.id}`} className="focus-ring min-w-0 flex-1 rounded-lg">
        <p className={cn("truncate font-medium", !et.enabled && "text-neutral-400")}>{et.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
          <span className="font-mono">/{et.slug}</span>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3" />
            {et.durations.map(fmtDuration).join(" / ")}
          </span>
          {et.locations[0]?.kind === "google_meet" ? (
            <span className="inline-flex items-center gap-1">
              <Video className="size-3" /> Meet
            </span>
          ) : null}
          {et.visibility === "unlisted" ? (
            <span className="inline-flex items-center gap-1">
              <EyeOff className="size-3" /> Unlisted
            </span>
          ) : et.visibility === "single_use" ? (
            <span className="inline-flex items-center gap-1">
              <Ticket className="size-3" /> Invite only
            </span>
          ) : null}
        </div>
      </Link>
      <CopyButton text={url} className="hidden sm:inline-flex" />
      <StretchSwitch checked={et.enabled} onChange={(enabled) => toggle.mutate({ id: et.id, enabled })} />
      <div className="relative">
        <Button variant="ghost" size="icon" aria-label="More" onClick={() => setMenu((m) => !m)}>
          <MoreHorizontal className="size-4" />
        </Button>
        <AnimatePresence>
          {menu ? (
            <>
              <button
                type="button"
                aria-label="Close menu"
                className="fixed inset-0 z-10 cursor-default"
                onClick={() => setMenu(false)}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.14 }}
                className="absolute right-0 top-full z-20 mt-1 w-44 origin-top-right rounded-xl border border-neutral-200 bg-white p-1 shadow-lg dark:border-neutral-800 dark:bg-neutral-900"
              >
                <MenuItem
                  onClick={() => {
                    setMenu(false);
                    router.push(`/dashboard/links/${et.id}`);
                  }}
                  icon={<Pencil className="size-4" />}
                >
                  Edit
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    void navigator.clipboard.writeText(url);
                    toast.success("Link copied");
                    setMenu(false);
                  }}
                  icon={<Copy className="size-4" />}
                >
                  Copy link
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    dup.mutate({ id: et.id });
                    setMenu(false);
                  }}
                  icon={<CopyPlus className="size-4" />}
                >
                  Duplicate
                </MenuItem>
                <MenuItem
                  danger
                  onClick={() => {
                    setMenu(false);
                    if (confirm(`Delete “${et.title}”? Existing bookings stay on your calendar.`))
                      del.mutate({ id: et.id });
                  }}
                  icon={<Trash2 className="size-4" />}
                >
                  Delete
                </MenuItem>
              </motion.div>
            </>
          ) : null}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

function MenuItem({
  children,
  icon,
  onClick,
  danger,
}: {
  children: React.ReactNode;
  icon: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors",
        danger
          ? "text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
          : "hover:bg-neutral-100 dark:hover:bg-neutral-800",
      )}
    >
      {icon}
      {children}
    </button>
  );
}
