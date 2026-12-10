import { EventTypeEditor } from "~/components/dashboard/event-type-editor";

export const metadata = { title: "Edit link" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EventTypeEditor id={id === "new" ? null : id} />;
}
