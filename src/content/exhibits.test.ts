import { describe, expect, it } from "vitest";
import { plainText } from "@/bbcode/parse";
import { findExhibits } from "./exhibits";

describe("findExhibits", () => {
  it("finds numbered spoilers in a Case's posts, keeping the first filing of each number", () => {
    const exhibits = findExhibits([
      { postId: 10, position: 0, message: '[case]See P-001.\n[SPOILER="P-001: Chat log"]Log text[/SPOILER][SPOILER="Proof of Representation"]x[/SPOILER][/case]' },
      { postId: 11, position: 3, message: "[spoiler=P-1]Duplicate[/spoiler][spoiler='Exhibit D-002']Ledger[/spoiler]" },
    ]);
    expect([...exhibits.keys()]).toEqual(["P-001", "D-002"]);
    expect(exhibits.get("P-001")).toMatchObject({ title: "P-001: Chat log", postId: 10, postNumber: 1 });
    expect(plainText(exhibits.get("P-001")!.nodes)).toBe("Log text");
    expect(exhibits.get("D-002")).toMatchObject({ title: "Exhibit D-002", postNumber: 4 });
  });
});
