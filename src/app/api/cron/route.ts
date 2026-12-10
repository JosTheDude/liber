import { env } from "~/env";
import { sendReminders } from "~/server/bookings";
import { safeEqual } from "~/server/crypto";
import { getDb } from "~/server/db";

export async function POST(req: Request) {
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${env.CRON_SECRET}`))
    return new Response("Unauthorized", { status: 401 });
  const res = await sendReminders(getDb());
  return Response.json(res);
}
