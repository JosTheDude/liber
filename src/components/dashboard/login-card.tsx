"use client";

import { motion } from "framer-motion";
import * as React from "react";
import { Wordmark } from "~/components/brand";
import { Button } from "~/components/kit";
import { motionTransitions } from "~/lib/motion-tokens";
import { authClient } from "~/server/auth/client";

export function LoginCard({ error }: { error?: string }) {
  const [loading, setLoading] = React.useState(false);
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={motionTransitions.springGentle}
        className="surface w-full max-w-sm p-8 text-center"
      >
        <h1>
          <Wordmark className="mx-auto h-8" />
        </h1>
        <p className="mt-4 text-sm text-neutral-500">Sign in to manage your booking links.</p>
        {error ? (
          <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {error === "unable_to_create_user" || error === "FORBIDDEN"
              ? "That Google account isn't the owner of this Liber."
              : "Sign in didn't work. Try again."}
          </p>
        ) : null}
        <Button
          size="lg"
          className="mt-6 w-full"
          loading={loading}
          onClick={async () => {
            setLoading(true);
            await authClient.signIn.social({
              provider: "google",
              callbackURL: "/dashboard",
              errorCallbackURL: "/login",
            });
          }}
        >
          {!loading ? <GoogleIcon /> : null}
          Continue with Google
        </Button>
        <p className="mt-4 text-xs text-neutral-400">
          Liber asks for calendar access so it can show when you're free and add bookings.
        </p>
      </motion.div>
    </main>
  );
}

function GoogleIcon() {
  return (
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
  );
}
