import { describe, expect, it } from "vitest";
import { parseSaved } from "./saved";

const citation = {
  id: "a",
  threadId: 1,
  title: "Sample Act",
  citation: { bbcode: "x", plain: "x", markdown: "x" },
  href: "/threads/1#p2",
  savedAt: "2030-01-01T00:00:00.000Z",
  note: "",
};

describe("parseSaved", () => {
  it("reads valid saved items", () => {
    const raw = JSON.stringify({ version: 1, bookmarks: [], citations: [citation] });
    expect(parseSaved(raw).citations).toHaveLength(1);
  });

  it.each([
    ["missing", null],
    ["not JSON", "{"],
    ["wrong shape", JSON.stringify({ version: 2 })],
    ["outside link", JSON.stringify({ version: 1, bookmarks: [], citations: [{ ...citation, href: "https://evil.test" }] })],
    ["script link", JSON.stringify({ version: 1, bookmarks: [], citations: [{ ...citation, href: "javascript:alert(1)" }] })],
  ])("returns nothing for %s data", (_name, raw) => {
    expect(parseSaved(raw)).toEqual({ version: 1, bookmarks: [], citations: [] });
  });
});
