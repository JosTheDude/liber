"use client";

import { motion } from "framer-motion";
import {
  CalendarCheck2,
  CalendarRange,
  Clock3,
  Copy,
  ExternalLink,
  Link2,
  LogOut,
  Plus,
  Search,
  Settings,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { MadeWithLiber, Wordmark } from "~/components/brand";
import { Avatar, Kbd } from "~/components/kit";
import { AccessibleDialog } from "~/lib/AccessibleDialog";
import { motionTransitions } from "~/lib/motion-tokens";
import { cn } from "~/lib/utils";
import { authClient } from "~/server/auth/client";
import { api } from "~/trpc/react";

const NAV = [
  { href: "/dashboard", label: "Bookings", icon: CalendarCheck2 },
  { href: "/dashboard/links", label: "Links", icon: Link2 },
  { href: "/dashboard/availability", label: "Availability", icon: Clock3 },
  { href: "/dashboard/calendars", label: "Calendars", icon: CalendarRange },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
] as const;

const isActive = (path: string, href: string) => (href === "/dashboard" ? path === href : path.startsWith(href));

export function DashboardShell({
  owner,
  children,
}: {
  owner: { name: string; email: string; avatarUrl: string | null; accent: string };
  children: React.ReactNode;
}) {
  const path = usePathname();
  const [cmdOpen, setCmdOpen] = React.useState(false);
  const counts = api.owner.counts.useQuery(undefined, { refetchInterval: 60_000 });

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div
      style={{ "--accent": owner.accent } as React.CSSProperties}
      className="min-h-dvh lg:grid lg:grid-cols-[240px_1fr]"
    >
      {/* sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-neutral-200/80 border-r px-3 py-4 lg:flex dark:border-neutral-800/80">
        <Link href="/dashboard" className="focus-ring flex items-center gap-2.5 rounded-lg px-2 py-1.5">
          <Wordmark className="h-[22px]" />
        </Link>

        <button
          type="button"
          onClick={() => setCmdOpen(true)}
          className="focus-ring mt-5 flex h-9 items-center gap-2 rounded-[10px] border border-neutral-200 bg-white px-2.5 text-sm text-neutral-400 transition-colors hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700"
        >
          <Search className="size-4" />
          <span className="flex-1 text-left">Jump to…</span>
          <Kbd>⌘K</Kbd>
        </button>

        <nav className="mt-4 flex flex-col gap-0.5">
          {NAV.map((n) => {
            const active = isActive(path, n.href);
            const badge = n.href === "/dashboard" ? counts.data?.pending : undefined;
            return (
              <Link
                key={n.href}
                href={n.href}
                className={cn(
                  "focus-ring relative flex h-9 items-center gap-2.5 rounded-[10px] px-2.5 text-sm transition-colors",
                  active
                    ? "font-medium text-neutral-900 dark:text-white"
                    : "text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="nav-pill"
                    transition={motionTransitions.springSnappy}
                    className="absolute inset-0 rounded-[10px] bg-white shadow-sm ring-1 ring-black/5 dark:bg-neutral-800 dark:ring-white/5"
                  />
                )}
                <n.icon className="relative size-4" />
                <span className="relative flex-1">{n.label}</span>
                {badge ? (
                  <span className="relative rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800 tabular-nums dark:bg-amber-900/60 dark:text-amber-200">
                    {badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-1">
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="focus-ring flex h-9 items-center gap-2.5 rounded-[10px] px-2.5 text-sm text-neutral-500 transition-colors hover:text-neutral-900 dark:hover:text-neutral-200"
          >
            <ExternalLink className="size-4" />
            Your public page
          </a>
          <div className="flex items-center gap-2.5 rounded-xl px-2 py-2">
            <Avatar src={owner.avatarUrl} name={owner.name} size={30} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{owner.name}</p>
              <p className="truncate text-xs text-neutral-500">{owner.email}</p>
            </div>
            <SignOut />
          </div>
        </div>
      </aside>

      {/* mobile header */}
      <header className="sticky top-0 z-30 border-neutral-200/80 border-b bg-neutral-50/85 backdrop-blur-md lg:hidden dark:border-neutral-800 dark:bg-neutral-950/85">
        <div className="flex h-14 items-center gap-2 px-4">
          <Wordmark className="h-5" />
          <button
            type="button"
            aria-label="Search"
            onClick={() => setCmdOpen(true)}
            className="focus-ring ml-auto grid size-9 place-items-center rounded-lg text-neutral-500"
          >
            <Search className="size-4" />
          </button>
          <Avatar src={owner.avatarUrl} name={owner.name} size={28} />
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none]">
          {NAV.map((n) => {
            const active = isActive(path, n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={cn(
                  "relative flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px]",
                  active ? "font-medium text-neutral-900 dark:text-white" : "text-neutral-500",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="nav-pill-m"
                    transition={motionTransitions.springSnappy}
                    className="absolute inset-0 rounded-full bg-white shadow-sm ring-1 ring-black/5 dark:bg-neutral-800"
                  />
                )}
                <span className="relative">{n.label}</span>
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="min-w-0">
        {/* Enter-only fade. An exit animation (AnimatePresence mode="wait") could get cut off
            by a quick second navigation and leave the new page stuck at opacity 0. */}
        <motion.div
          key={path.split("/").slice(0, 3).join("/")}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-8 sm:py-10"
        >
          {children}
          <footer className="mt-16 flex justify-center">
            <MadeWithLiber label="Scheduling by" />
          </footer>
        </motion.div>
      </main>

      <CommandPalette open={cmdOpen} onOpenChange={setCmdOpen} />
    </div>
  );
}

function SignOut() {
  const router = useRouter();
  return (
    <button
      type="button"
      aria-label="Sign out"
      title="Sign out"
      onClick={async () => {
        const { forgetShapes } = await import("skullet");
        forgetShapes?.();
        await authClient.signOut();
        router.push("/login");
      }}
      className="focus-ring grid size-8 place-items-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-white"
    >
      <LogOut className="size-4" />
    </button>
  );
}

/* ───────────── ⌘K ───────────── */

type Cmd = { id: string; label: string; hint?: string; icon: React.ReactNode; run: () => void; keywords?: string };

function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [q, setQ] = React.useState("");
  const [active, setActive] = React.useState(0);
  const links = api.owner.eventTypes.useQuery(undefined, { enabled: open });
  const listRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (open) {
      setQ("");
      setActive(0);
    }
  }, [open]);

  const go = (href: string) => () => {
    onOpenChange(false);
    router.push(href);
  };

  const cmds: Cmd[] = React.useMemo(() => {
    const base: Cmd[] = [
      {
        id: "new",
        label: "New booking link",
        icon: <Plus className="size-4" />,
        run: go("/dashboard/links/new"),
        keywords: "create event type",
      },
      ...NAV.map((n) => ({
        id: n.href,
        label: `Go to ${n.label}`,
        icon: <n.icon className="size-4" />,
        run: go(n.href),
      })),
    ];
    for (const l of links.data ?? []) {
      base.push({
        id: `e-${l.id}`,
        label: `Edit ${l.title}`,
        hint: `/${l.slug}`,
        icon: <span className="size-2.5 rounded-full" style={{ background: l.color }} />,
        run: go(`/dashboard/links/${l.id}`),
        keywords: l.slug,
      });
      base.push({
        id: `c-${l.id}`,
        label: `Copy link: ${l.title}`,
        hint: `/${l.slug}`,
        icon: <Copy className="size-4" />,
        keywords: l.slug,
        run: () => {
          void navigator.clipboard.writeText(`${window.location.origin}/${l.slug}`);
          toast.success("Link copied");
          onOpenChange(false);
        },
      });
    }
    return base;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [links.data]);

  const filtered = cmds.filter(
    (c) => !q || `${c.label} ${c.hint ?? ""} ${c.keywords ?? ""}`.toLowerCase().includes(q.toLowerCase()),
  );

  React.useEffect(() => {
    listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <AccessibleDialog
      open={open}
      onOpenChange={onOpenChange}
      label="Command menu"
      positionClassName="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[14vh]"
      className="w-full max-w-lg"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.98, y: -4 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl shadow-black/10 dark:border-neutral-800 dark:bg-neutral-900"
      >
        <div className="flex items-center gap-2.5 border-neutral-100 border-b px-4 dark:border-neutral-800">
          <Search className="size-4 text-neutral-400" />
          <input
            // biome-ignore lint/a11y/noAutofocus: the command menu opens on purpose to type into
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, filtered.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                filtered[active]?.run();
              }
            }}
            placeholder="Type a command or search links…"
            className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-neutral-400"
          />
          <Kbd>esc</Kbd>
        </div>
        <div ref={listRef} className="max-h-80 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-neutral-500">Nothing matches.</p>
          ) : null}
          {filtered.map((c, i) => (
            <button
              key={c.id}
              type="button"
              data-i={i}
              onMouseMove={() => setActive(i)}
              onClick={c.run}
              className={cn(
                "relative flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm",
                i === active ? "text-neutral-900 dark:text-white" : "text-neutral-600 dark:text-neutral-400",
              )}
            >
              {i === active && (
                <motion.span
                  layoutId="cmd-hl"
                  transition={motionTransitions.springSnappy}
                  className="absolute inset-0 rounded-lg bg-neutral-100 dark:bg-neutral-800"
                />
              )}
              <span className="relative grid size-4 place-items-center text-neutral-400">{c.icon}</span>
              <span className="relative flex-1 truncate">{c.label}</span>
              {c.hint ? <span className="relative font-mono text-xs text-neutral-400">{c.hint}</span> : null}
            </button>
          ))}
        </div>
      </motion.div>
    </AccessibleDialog>
  );
}
