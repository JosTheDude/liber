import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export function whenText(start: number, end: number, tz: string, h12 = true) {
  const s = new TZDate(start, tz);
  const e = new TZDate(end, tz);
  const t = h12 ? "h:mm a" : "HH:mm";
  return `${format(s, "EEEE, MMMM d, yyyy")} · ${format(s, t)} – ${format(e, t)} (${tz.replace(/_/g, " ")})`;
}

type Row = [label: string, value: string, href?: string];

/** One quiet, readable layout for every email. */
export function layout(o: {
  accent: string;
  preheader: string;
  heading: string;
  intro: string;
  rows: Row[];
  actions?: { label: string; href: string; primary?: boolean }[];
  footer?: string;
}) {
  const rows = o.rows
    .map(
      ([k, v, href]) => `<tr>
  <td style="padding:6px 0;color:#71717a;font-size:13px;width:96px;vertical-align:top">${escapeHtml(k)}</td>
  <td style="padding:6px 0;color:#18181b;font-size:14px">${
    href
      ? `<a href="${escapeHtml(href)}" style="color:${o.accent};text-decoration:none">${escapeHtml(v)}</a>`
      : escapeHtml(v).replace(/\n/g, "<br>")
  }</td></tr>`,
    )
    .join("");
  const actions = (o.actions ?? [])
    .map(
      (a) =>
        `<a href="${escapeHtml(a.href)}" style="display:inline-block;margin:0 8px 8px 0;padding:10px 16px;border-radius:10px;font-size:14px;font-weight:500;text-decoration:none;${
          a.primary ? `background:${o.accent};color:#fff` : "background:#f4f4f5;color:#18181b"
        }">${escapeHtml(a.label)}</a>`,
    )
    .join("");
  const html = `<!doctype html><html><body style="margin:0;background:#fafafa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,sans-serif">
<span style="display:none;max-height:0;overflow:hidden">${escapeHtml(o.preheader)}</span>
<table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 16px"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fff;border:1px solid #ececef;border-radius:16px;padding:32px">
<tr><td>
<div style="width:28px;height:4px;border-radius:2px;background:${o.accent};margin-bottom:20px"></div>
<h1 style="margin:0 0 8px;font-size:20px;line-height:1.3;color:#18181b;font-weight:600">${escapeHtml(o.heading)}</h1>
<p style="margin:0 0 20px;color:#52525b;font-size:14px;line-height:1.6">${escapeHtml(o.intro)}</p>
<table width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #f4f4f5;border-bottom:1px solid #f4f4f5;margin-bottom:24px;padding:8px 0">${rows}</table>
${actions}
${o.footer ? `<p style="margin:16px 0 0;color:#a1a1aa;font-size:12px;line-height:1.5">${escapeHtml(o.footer)}</p>` : ""}
</td></tr></table>
<p style="color:#a1a1aa;font-size:11px;margin-top:16px">Sent by Liber</p>
</td></tr></table></body></html>`;
  const text = [
    o.heading,
    "",
    o.intro,
    "",
    ...o.rows.map(([k, v, href]) => `${k}: ${v}${href && href !== v ? ` (${href})` : ""}`),
    "",
    ...(o.actions ?? []).map((a) => `${a.label}: ${a.href}`),
    o.footer ? `\n${o.footer}` : "",
  ].join("\n");
  return { html, text };
}
