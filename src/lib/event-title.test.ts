import { describe, expect, it } from "vitest";
import { renderEventTitle } from "./event-title";

const v = { name: "Ada  Lovelace", link: "Quick intro", host: "Barnav Sharma" };

describe("renderEventTitle", () => {
  it("falls back to the default when empty", () => {
    expect(renderEventTitle("", v)).toBe("Quick intro · Ada Lovelace");
    expect(renderEventTitle(null, v)).toBe("Quick intro · Ada Lovelace");
  });

  it("fills every token", () => {
    expect(renderEventTitle("{first} <> {host}", v)).toBe("Ada <> Barnav");
    expect(renderEventTitle("{NAME} ({link})", v)).toBe("Ada Lovelace (Quick intro)");
  });

  it("leaves unknown braces alone", () => {
    expect(renderEventTitle("{first} {oops}", v)).toBe("Ada {oops}");
  });
});
