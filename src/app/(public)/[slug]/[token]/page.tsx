import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { BookingFlow } from "~/components/booking/booking-flow";
import { Gone } from "~/components/booking/gone";
import { env } from "~/env";
import { api } from "~/trpc/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Your invite", robots: { index: false, follow: false } };

export default async function InvitePage({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params;
  const data = await api.public.eventType({ slug, token });
  if (!data) notFound();
  if (data.eventType.visibility === "single_use" && !data.inviteValid)
    return (
      <Gone title="This invite was already used" body="Each personal link books one meeting. Ask for a new one." />
    );
  return (
    <BookingFlow
      data={data}
      inviteToken={token}
      turnstileSiteKey={env.TURNSTILE_SITE_KEY}
      country={(await headers()).get("cf-ipcountry")}
    />
  );
}
