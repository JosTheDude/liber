import { Suspense } from "react";
import { BookingsPage } from "~/components/dashboard/bookings";
import { getDb } from "~/server/db";
import { findOwner } from "~/server/owner";

export const metadata = { title: "Bookings" };

export default async function Page() {
  const owner = await findOwner(getDb());
  return (
    <Suspense>
      <BookingsPage timeFormat={owner?.profile.timeFormat ?? "12h"} />
    </Suspense>
  );
}
