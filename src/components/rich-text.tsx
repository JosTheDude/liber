import * as React from "react";
import { cn } from "~/lib/utils";

/**
 * A small, safe subset of Markdown for bios and link descriptions:
 * paragraphs (blank line), line breaks, **bold**, *italic*, `code`,
 * (no _underscore_ italics, so snake_case words stay intact),
 * [text](https://…) and bare URLs / emails / phone numbers, which become links.
 * It builds React elements directly, so no HTML from the text is ever rendered.
 */

const TOKEN =
  /\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)|\*\*([^*\n]+)\*\*|__([^_\n]+)__|\*([^*\n]+)\*|`([^`\n]+)`|((?:https?:\/\/)[^\s<]+[^\s<.,:;!?)\]'"])|([\w.+-]+@[\w-]+(?:\.[\w-]+)+)|((?<![\w+])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]\d{3,4}(?!\w))/g;

const linkClass =
  "font-medium text-neutral-800 underline decoration-neutral-300 underline-offset-[3px] transition-colors hover:decoration-[var(--accent,currentColor)] dark:text-neutral-200 dark:decoration-neutral-600";

function Anchor({ href, children }: { href: string; children: React.ReactNode }) {
  const external = !href.startsWith("mailto:") && !href.startsWith("tel:");
  return (
    <a
      href={href}
      className={cn(linkClass, href.startsWith("tel:") && "whitespace-nowrap")}
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
    >
      {children}
    </a>
  );
}

function inline(text: string, key: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${key}-${i++}`;
    const [, label, href, b1, b2, em, code, url, email, phone] = m;
    if (label && href)
      out.push(
        <Anchor key={k} href={href}>
          {label}
        </Anchor>,
      );
    else if (b1 ?? b2)
      out.push(
        <strong key={k} className="font-semibold text-neutral-800 dark:text-neutral-200">
          {b1 ?? b2}
        </strong>,
      );
    else if (em) out.push(<em key={k}>{em}</em>);
    else if (code)
      out.push(
        <code key={k} className="rounded bg-neutral-100 px-1 py-0.5 font-mono text-[0.9em] dark:bg-neutral-800">
          {code}
        </code>,
      );
    else if (url)
      out.push(
        <Anchor key={k} href={url}>
          {url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
        </Anchor>,
      );
    else if (email)
      out.push(
        <Anchor key={k} href={`mailto:${email}`}>
          {email}
        </Anchor>,
      );
    else if (phone && phone.replace(/\D/g, "").length >= 7)
      out.push(
        <Anchor key={k} href={`tel:${phone.trim().startsWith("+") ? "+" : ""}${phone.replace(/\D/g, "")}`}>
          {phone}
        </Anchor>,
      );
    else out.push(m[0]);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function RichText({ text, className }: { text: string; className?: string }) {
  const paragraphs = text
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    <div className={cn("space-y-3", className)}>
      {paragraphs.map((p, pi) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: paragraphs are derived from static text
        <p key={pi}>
          {p.split("\n").map((line, li) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: lines are derived from static text
            <React.Fragment key={li}>
              {li > 0 ? <br /> : null}
              {inline(line, `${pi}-${li}`)}
            </React.Fragment>
          ))}
        </p>
      ))}
    </div>
  );
}

/** Plain text version (for meta tags and one-line previews). */
export function plainText(text: string) {
  return text
    .replace(/\[([^\]\n]+)\]\([^)]+\)/g, "$1")
    .replace(/(\*\*|__|\*|_|`)([^*_`\n]+)\1/g, "$2")
    .replace(/\s+/g, " ")
    .trim();
}
