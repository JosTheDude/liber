"use client";

import { MotionConfig } from "framer-motion";
import { SkulletProvider } from "skullet/react";
import { Toaster } from "sonner";
import { TRPCReactProvider } from "~/trpc/react";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <TRPCReactProvider>
      <MotionConfig reducedMotion="user">
        <SkulletProvider
          reveal="smart"
          mode="system"
          theme={{
            light: { base: "#ececef", highlight: "#f6f6f8" },
            dark: { base: "#1f1f23", highlight: "#2a2a30" },
            radius: "6px",
            animation: "shimmer",
          }}
        >
          {children}
        </SkulletProvider>
      </MotionConfig>
      <Toaster
        position="bottom-center"
        toastOptions={{
          className:
            "!rounded-xl !border-neutral-200 !bg-white !text-neutral-900 !shadow-lg dark:!border-neutral-800 dark:!bg-neutral-900 dark:!text-neutral-100",
        }}
      />
    </TRPCReactProvider>
  );
}
