const fmt = (ms: number) =>
  new Date(ms)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, ";").replace(/,/g, "\\,").replace(/\n/g, "\\n");

/** Minimal RFC 5545 event, used when there's no Google event to carry the invite. */
export function icsEvent(e: {
  uid: string;
  title: string;
  description: string;
  start: number;
  end: number;
  location?: string;
  organizer: { name: string; email: string };
  attendee: { name: string; email: string };
  method?: "REQUEST" | "CANCEL";
  sequence?: number;
}): string {
  const method = e.method ?? "REQUEST";
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Liber//EN",
    `METHOD:${method}`,
    "BEGIN:VEVENT",
    `UID:${e.uid}@liber`,
    `DTSTAMP:${fmt(Date.now())}`,
    `DTSTART:${fmt(e.start)}`,
    `DTEND:${fmt(e.end)}`,
    `SEQUENCE:${e.sequence ?? 0}`,
    `SUMMARY:${esc(e.title)}`,
    `DESCRIPTION:${esc(e.description)}`,
    e.location ? `LOCATION:${esc(e.location)}` : "",
    `ORGANIZER;CN=${esc(e.organizer.name)}:mailto:${e.organizer.email}`,
    `ATTENDEE;CN=${esc(e.attendee.name)};ROLE=REQ-PARTICIPANT;RSVP=TRUE:mailto:${e.attendee.email}`,
    `STATUS:${method === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .filter(Boolean)
    .join("\r\n");
}

/** "Add to Google Calendar" link. */
export function googleAddLink(e: { title: string; start: number; end: number; details: string; location?: string }) {
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates: `${fmt(e.start)}/${fmt(e.end)}`,
    details: e.details,
    ...(e.location ? { location: e.location } : {}),
  });
  return `https://calendar.google.com/calendar/render?${p}`;
}
