"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CalendarClock, X } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { Avatar, Button, Textarea } from "~/components/kit";
import { fmtDay, fmtTime, guessTimeZone, tzOffsetLabel } from "~/lib/format";
import { motionTransitions } from "~/lib/motion-tokens";
import { cn } from "~/lib/utils";
import { api, type RouterOutputs } from "~/trpc/react";

type B = NonNullable<RouterOutputs["public"]["manage"]>;

export function ManageBooking({ booking: initial, token }: { booking: B; token: string }) {
  const [b, setB] = React.useState(initial);
  const [tz, setTz] = React.useState(initial.bookerTz);
  React.useEffect(() => setTz(guessTimeZone()), []);
  const [cancelling, setCancelling] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const cancel = api.public.cancel.useMutation({
    onSuccess: () => {
      setB({ ...b, status: "cancelled", cancelledBy: "booker", cancelReason: reason || null });
      setCancelling(false);
    },
    onError: (e) => toast.error(e.message),
  });
  const past = b.startAt < Date.now();
  const live = (b.status === "confirmed" || b.status === "pending") && !past;
  const h12 = !/^(de|fr|es|it|nl|pt|ru|pl|sv|da|nb|fi)/.test(
    typeof navigator !== "undefined" ? navigator.language : "en",
  );
  const where =
    b.location?.kind === "google_meet" ? b.location.url : b.location?.kind === "link" ? b.location.url : null;

  return (
    <main
      style={{ "--accent": b.owner?.accent ?? "#5b5bd6" } as React.CSSProperties}
      className="mx-auto w-full max-w-lg px-4 py-12 sm:py-20"
    >
      <motion.div layout transition={motionTransitions.springMorph} className="surface overflow-hidden">
        <div className="p-6 sm:p-8">
          <div className="flex items-center gap-2.5">
            {b.owner ? <Avatar src={b.owner.avatarUrl} name={b.owner.name} size={28} /> : null}
            <span className="text-sm text-neutral-500">{b.owner?.name}</span>
            <StatusPill status={past && b.status === "confirmed" ? "past" : b.status} />
          </div>
          <h1
            className={cn(
              "mt-3 text-xl font-semibold tracking-tight",
              !live && "text-neutral-500 line-through decoration-neutral-300 decoration-1 dark:decoration-neutral-600",
            )}
          >
            {b.title}
          </h1>
          <dl className="mt-5 space-y-3 text-sm">
            <div>
              <dt className="text-neutral-500">When</dt>
              <dd className="mt-0.5 font-medium">
                {fmtDay(b.startAt, tz, "EEEE, MMMM d, yyyy")}
                <span className="font-normal text-neutral-500">
                  {" "}
                  · {fmtTime(b.startAt, tz, h12)} – {fmtTime(b.endAt, tz, h12)} ({tzOffsetLabel(tz, b.startAt)})
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-neutral-500">Where</dt>
              <dd className="mt-0.5 font-medium break-all">
                {where && live ? (
                  <a className="text-[var(--accent)] underline-offset-4 hover:underline" href={where}>
                    {where.replace(/^https?:\/\//, "")}
                  </a>
                ) : (
                  b.locationLabel
                )}
              </dd>
            </div>
            <div>
              <dt className="text-neutral-500">Guest</dt>
              <dd className="mt-0.5 font-medium">
                {b.bookerName} <span className="font-normal text-neutral-500">{b.bookerEmail}</span>
              </dd>
            </div>
            {b.cancelReason ? (
              <div>
                <dt className="text-neutral-500">Reason</dt>
                <dd className="mt-0.5">{b.cancelReason}</dd>
              </div>
            ) : null}
          </dl>
        </div>

        {live ? (
          <div className="border-neutral-200/80 border-t bg-neutral-50/60 p-4 sm:px-8 dark:border-neutral-800 dark:bg-neutral-900/40">
            <AnimatePresence mode="wait" initial={false}>
              {cancelling ? (
                <motion.div
                  key="c"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={motionTransitions.springGentle}
                  className="space-y-3 overflow-hidden"
                >
                  <Textarea
                    autoFocus
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={`Let ${b.owner?.name.split(" ")[0] ?? "them"} know why (optional)`}
                  />
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" onClick={() => setCancelling(false)}>
                      Keep it
                    </Button>
                    <Button
                      variant="danger"
                      loading={cancel.isPending}
                      onClick={() => cancel.mutate({ uid: b.uid, token, reason: reason || undefined })}
                    >
                      Cancel meeting
                    </Button>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="a"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex flex-wrap gap-2"
                >
                  {b.slug ? (
                    <Link href={`/${b.slug}?reschedule=${b.uid}&t=${encodeURIComponent(token)}`} className="flex-1">
                      <Button variant="outline" className="w-full">
                        <CalendarClock className="size-4" /> Reschedule
                      </Button>
                    </Link>
                  ) : null}
                  <Button variant="ghost" className="flex-1" onClick={() => setCancelling(true)}>
                    <X className="size-4" /> Cancel
                  </Button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ) : b.status === "cancelled" || b.status === "declined" ? (
          <div className="border-neutral-200/80 border-t p-4 text-center text-sm sm:px-8 dark:border-neutral-800">
            <Link href={b.slug ? `/${b.slug}` : "/"} className="font-medium underline-offset-4 hover:underline">
              Book a new time
            </Link>
          </div>
        ) : null}
      </motion.div>
    </main>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    confirmed: ["Confirmed", "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"],
    pending: ["Awaiting confirmation", "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"],
    cancelled: ["Cancelled", "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400"],
    declined: ["Declined", "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400"],
    past: ["Done", "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400"],
  };
  const [label, cls] = map[status] ?? [status, ""];
  return <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium", cls)}>{label}</span>;
}
