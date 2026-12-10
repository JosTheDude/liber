"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Copy } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "~/components/kit";
import { cn } from "~/lib/utils";

const swap = {
  initial: { opacity: 0, y: 6, filter: "blur(3px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
  exit: { opacity: 0, y: -6, filter: "blur(3px)" },
  transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
} as const;

function Tick() {
  return (
    <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
      <motion.path
        d="M3 8.5l3.2 3L13 4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1], delay: 0.04 }}
      />
    </svg>
  );
}

/** Copies `text`; the icon draws a tick and the label flips to "Copied" for a moment. */
export function CopyButton({
  text,
  label = "Copy",
  copiedLabel = "Copied",
  className,
  size = "sm",
}: {
  text: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  size?: "sm" | "md";
}) {
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Button
      variant="ghost"
      size={size}
      aria-label={copied ? copiedLabel : label}
      className={cn("relative overflow-hidden", copied && "text-[var(--accent,#5b5bd6)]", className)}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          toast.error("Couldn't copy. Copy it from the address bar instead.");
          return;
        }
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 1600);
      }}
    >
      <span className="relative grid size-3.5 place-items-center">
        <AnimatePresence mode="popLayout" initial={false}>
          {copied ? (
            <motion.span key="tick" {...swap} className="grid place-items-center">
              <Tick />
            </motion.span>
          ) : (
            <motion.span key="copy" {...swap} className="grid place-items-center">
              <Copy className="size-3.5" />
            </motion.span>
          )}
        </AnimatePresence>
      </span>
      <span className="relative inline-grid">
        {/* Reserve the wider label's width so the button doesn't jump. */}
        <span className="invisible col-start-1 row-start-1" aria-hidden>
          {label.length > copiedLabel.length ? label : copiedLabel}
        </span>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={copied ? "c" : "l"} {...swap} className="col-start-1 row-start-1 text-left">
            {copied ? copiedLabel : label}
          </motion.span>
        </AnimatePresence>
      </span>
    </Button>
  );
}
