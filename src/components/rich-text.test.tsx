import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { plainText, RichText } from "./rich-text";

const html = (text: string) => renderToStaticMarkup(<RichText text={text} />);

describe("RichText", () => {
  it("keeps paragraphs and line breaks", () => {
    const out = html("book time with me!\n\nfounder\nengineer");
    expect(out.match(/<p>/g)).toHaveLength(2);
    expect(out).toContain("founder<br/>engineer");
  });

  it("links bare URLs and emails, and markdown links", () => {
    const out = html("site https://barnav.pizza. mail me@example.com or [docs](https://x.dev/a)");
    expect(out).toContain('href="https://barnav.pizza"');
    expect(out).toContain(">barnav.pizza</a>.");
    expect(out).toContain('href="mailto:me@example.com"');
    expect(out).toContain('href="https://x.dev/a"');
  });

  it("links phone numbers but not dates or years", () => {
    const out = html("call +1 (646) 907-9691 or 646-907-9691 or +44 20 7946 0958. Since 2024-2025, on 2026-12-11.");
    expect(out).toContain('href="tel:+16469079691"');
    expect(out).toContain(">+1 (646) 907-9691</a>");
    expect(out).toContain('href="tel:6469079691"');
    expect(out).toContain('href="tel:+442079460958"');
    expect(out.match(/tel:/g)).toHaveLength(3);
  });

  it("formats bold, italic and code but leaves snake_case alone", () => {
    const out = html("**hi** *there* `x` my_var_name");
    expect(out).toContain("<strong");
    expect(out).toContain("<em>there</em>");
    expect(out).toContain("<code");
    expect(out).toContain("my_var_name");
  });

  it("never renders HTML or unsafe links", () => {
    const out = html("<img src=x onerror=alert(1)> [x](javascript:alert(1))");
    expect(out).not.toContain("<img");
    expect(out).not.toContain('href="javascript');
  });

  it("plainText strips markup", () => {
    expect(plainText("**Hi** [there](https://a.b)\n\nok")).toBe("Hi there ok");
  });
});
