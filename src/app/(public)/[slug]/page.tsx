import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ComponentProps } from "react";
import { BookingFlow } from "~/components/booking/booking-flow";
import { Gone } from "~/components/booking/gone";
import { plainText } from "~/components/rich-text";
import { env } from "~/env";
import { fmtDuration } from "~/lib/format";
import { pageMeta } from "~/server/meta";
import { api } from "~/trpc/server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ reschedule?: string; t?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const d = await api.public.eventType({ slug });
  if (!d) return { robots: { index: false } };
  return pageMeta({
    title: `${d.eventType.title} · ${d.owner.name}`,
    description: d.eventType.description
      ? plainText(d.eventType.description)
      : `Book ${fmtDuration(d.eventType.defaultDuration)} with ${d.owner.name}.`,
    path: `/${d.eventType.slug}`,
    siteName: `Book time with ${d.owner.name}`,
    // Unlisted and invite-only links shouldn't show up in search results.
    index: d.eventType.visibility === "public",
  });
}

export default async function Page({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const data = await api.public.eventType({ slug });
  if (!data) notFound();

  let reschedule: ComponentProps<typeof BookingFlow>["reschedule"];
  if (sp.reschedule && sp.t) {
    const b = await api.public.manage({ uid: sp.reschedule, token: sp.t });
    if (b && (b.status === "confirmed" || b.status === "pending") && b.startAt > Date.now())
      reschedule = {
        uid: b.uid,
        token: sp.t,
        startAt: b.startAt,
        endAt: b.endAt,
        bookerName: b.bookerName,
        bookerEmail: b.bookerEmail,
      };
  }
  if (data.eventType.visibility === "single_use" && !reschedule) {
    return <Gone title="This link needs an invite" body="Ask for a personal booking link." />;
  }
  return (
    <BookingFlow
      data={data}
      reschedule={reschedule}
      turnstileSiteKey={env.TURNSTILE_SITE_KEY}
      country={(await headers()).get("cf-ipcountry")}
    />
  );
}
