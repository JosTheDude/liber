import type { Metadata } from "next";
import { ManageBooking } from "~/components/booking/manage";
import { api } from "~/trpc/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your booking", robots: { index: false } };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ uid: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { uid } = await params;
  const { t } = await searchParams;
  const b = t ? await api.public.manage({ uid, token: t }) : null;
  if (!b || !t) {
    return (
      <main className="grid min-h-[calc(100dvh-3.5rem)] place-items-center px-6 text-center">
        <div>
          <p className="font-medium">We couldn't find that booking</p>
          <p className="mt-1 text-sm text-neutral-500">Use the link from your confirmation email.</p>
        </div>
      </main>
    );
  }
  return <ManageBooking booking={b} token={t} />;
}
