"use client";

/**
 * Month grid for the booking page. Adapted from EasyUI's Calendar (MIT, src/components/ui/calendar.tsx):
 * same gliding selected-day pill and sliding months, but days are "YYYY-MM-DD" strings in the
 * booker's time zone (not the browser's), and days without free slots are disabled.
 */
import { AnimatePresence, motion, type Variants } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import * as React from "react";
import { cn } from "~/lib/utils";

const spring = { type: "spring", stiffness: 460, damping: 38, mass: 0.7 } as const;
const slide: Variants = {
  enter: (d: number) => ({ x: d * 28, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (d: number) => ({ x: d * -28, opacity: 0 }),
};

const pad = (n: number) => String(n).padStart(2, "0");
export const ymOf = (ymd: string) => ymd.slice(0, 7);
export function shiftMonth(ym: string, n: number) {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}
function addDaysYmd(ymd: string, n: number) {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function BookingCalendar({
  month,
  onMonthChange,
  selected,
  onSelect,
  available,
  today,
  minMonth,
  maxMonth,
  weekStartsOn = 1,
  loading,
}: {
  month: string; // YYYY-MM
  onMonthChange: (ym: string) => void;
  selected: string | null;
  onSelect: (ymd: string) => void;
  available: Set<string>;
  today: string;
  minMonth?: string;
  maxMonth?: string;
  weekStartsOn?: 0 | 1;
  loading?: boolean;
}) {
  const uid = React.useId();
  const [dir, setDir] = React.useState(1);
  const gridRef = React.useRef<HTMLDivElement>(null);
  const [focus, setFocus] = React.useState<string | null>(null);
  const [y, m] = month.split("-").map(Number) as [number, number];
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() - weekStartsOn + 7) % 7;
  const cells = Array.from({ length: 42 }, (_, i) => {
    const n = i - offset + 1;
    return n < 1 || n > dim ? null : `${month}-${pad(n)}`;
  });
  const canPrev = !minMonth || month > minMonth;
  const canNext = !maxMonth || month < maxMonth;

  const go = (n: number) => {
    setDir(n);
    onMonthChange(shiftMonth(month, n));
  };

  const monthLabel = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 1)),
  );
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" }).format(
      new Date(Date.UTC(2021, 7, 1 + ((weekStartsOn + i) % 7))),
    ),
  );
  const dayLabel = (d: string) =>
    new Intl.DateTimeFormat("en", { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

  const tabDate =
    selected && ymOf(selected) === month ? selected : (cells.find((c) => c && available.has(c)) ?? `${month}-01`);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-date]");
    if (!el) return;
    const cur = el.dataset.date as string;
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const n = step[e.key];
    if (n === undefined) return;
    e.preventDefault();
    const next = addDaysYmd(cur, n);
    if (ymOf(next) !== month) {
      if ((n > 0 && !canNext) || (n < 0 && !canPrev)) return;
      go(n > 0 ? 1 : -1);
    }
    setFocus(next);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: refocus after the month grid re-renders
  React.useEffect(() => {
    if (!focus) return;
    gridRef.current?.querySelector<HTMLElement>(`[data-date="${focus}"]`)?.focus();
  }, [focus, month]);

  return (
    <div className="w-full select-none">
      <div className="mb-3 flex h-9 items-center gap-1">
        <div className="relative h-6 flex-1 overflow-hidden text-[15px] font-semibold tracking-tight">
          <AnimatePresence initial={false} custom={dir}>
            <motion.span
              key={month}
              custom={dir}
              variants={slide}
              initial="enter"
              animate="center"
              exit="exit"
              transition={spring}
              aria-live="polite"
              className="absolute inset-0"
            >
              {monthLabel}
            </motion.span>
          </AnimatePresence>
        </div>
        <NavButton label="Previous month" disabled={!canPrev} onClick={() => go(-1)}>
          <ChevronLeft className="size-4" />
        </NavButton>
        <NavButton label="Next month" disabled={!canNext} onClick={() => go(1)}>
          <ChevronRight className="size-4" />
        </NavButton>
      </div>

      <div className="grid grid-cols-7" aria-hidden>
        {weekdays.map((w) => (
          <div
            key={w}
            className="pb-2 text-center text-[11px] font-medium uppercase tracking-wide text-neutral-400 dark:text-neutral-500"
          >
            {w}
          </div>
        ))}
      </div>

      <div className="-m-1 overflow-hidden p-1">
        {/* biome-ignore lint/a11y/useSemanticElements: WAI-ARIA date grid pattern with roving focus */}
        <div ref={gridRef} role="grid" aria-label={monthLabel} onKeyDown={onKeyDown} className="relative">
          <AnimatePresence initial={false} custom={dir} mode="popLayout">
            <motion.div
              key={month}
              custom={dir}
              variants={slide}
              initial="enter"
              animate="center"
              exit="exit"
              transition={spring}
              className="grid grid-cols-7 gap-1"
            >
              {cells.map((d, i) => {
                if (!d)
                  return (
                    // biome-ignore lint/suspicious/noArrayIndexKey: leading blanks are positional and never reorder
                    // biome-ignore lint/a11y/useSemanticElements: part of the ARIA grid above
                    // biome-ignore lint/a11y/useFocusableInteractive: empty cell, nothing to focus
                    <div key={`x${i}`} role="gridcell" className="aspect-square" />
                  );
                const open = available.has(d);
                const picked = d === selected;
                const isToday = d === today;
                return (
                  // biome-ignore lint/a11y/useSemanticElements: part of the ARIA grid above
                  // biome-ignore lint/a11y/useFocusableInteractive: focus goes to the button inside the cell
                  <div key={d} role="gridcell" aria-selected={picked} className="relative aspect-square">
                    <button
                      type="button"
                      data-date={d}
                      tabIndex={d === tabDate ? 0 : -1}
                      aria-label={`${dayLabel(d)}${open ? "" : ", no times"}`}
                      aria-disabled={!open || undefined}
                      onClick={() => open && onSelect(d)}
                      className={cn(
                        "group relative grid size-full place-items-center rounded-xl text-sm tabular-nums outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-neutral-400/70",
                        picked
                          ? "font-semibold text-white dark:text-neutral-900"
                          : open
                            ? "bg-[color-mix(in_oklab,var(--accent)_9%,transparent)] font-semibold text-neutral-900 hover:bg-[color-mix(in_oklab,var(--accent)_16%,transparent)] dark:text-white"
                            : "cursor-default text-neutral-400 dark:text-neutral-600",
                        loading && !picked && "text-neutral-300 dark:text-neutral-700",
                      )}
                    >
                      {picked && (
                        <motion.span
                          layoutId={`${uid}-sel`}
                          transition={spring}
                          className="absolute inset-0 rounded-xl bg-neutral-900 dark:bg-white"
                        />
                      )}
                      <span
                        className={cn("relative transition-transform duration-150", open && "group-active:scale-90")}
                      >
                        {Number(d.slice(8))}
                      </span>
                      {isToday && (
                        <span
                          className={cn(
                            "absolute bottom-[18%] size-1 rounded-full",
                            picked ? "bg-white/80 dark:bg-neutral-900/70" : "bg-neutral-400",
                          )}
                        />
                      )}
                    </button>
                  </div>
                );
              })}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function NavButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-8 place-items-center rounded-lg text-neutral-500 outline-none transition hover:bg-neutral-100 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-neutral-400/60 active:scale-95 disabled:pointer-events-none disabled:opacity-30 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
    >
      {children}
    </button>
  );
}
