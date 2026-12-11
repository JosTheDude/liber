/** Title template for the calendar event a booking creates. Same on the server and in the editor preview. */

export const DEFAULT_EVENT_TITLE = "{link} · {name}";

export const EVENT_TITLE_TOKENS = [
  { token: "{name}", label: "Guest name" },
  { token: "{first}", label: "Guest first name" },
  { token: "{link}", label: "Link name" },
  { token: "{host}", label: "Your first name" },
] as const;

export type EventTitleVars = { name: string; link: string; host: string };

const firstName = (s: string) => s.trim().split(/\s+/)[0] ?? "";

export function renderEventTitle(template: string | null | undefined, v: EventTitleVars) {
  const vars: Record<string, string> = {
    name: v.name.trim(),
    first: firstName(v.name),
    link: v.link.trim(),
    host: firstName(v.host),
  };
  const fill = (t: string) =>
    t
      .replace(/\{(name|first|link|host)\}/gi, (_, k: string) => vars[k.toLowerCase()] ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 200);
  return fill(template?.trim() || DEFAULT_EVENT_TITLE) || fill(DEFAULT_EVENT_TITLE);
}
