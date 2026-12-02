import { expect, it } from "vitest";
import { hashPassageText } from "@/bbcode/records";
import type { PassageSegment } from "@/bbcode/segment";
import { anchorMap } from "./anchors";

const item = (ordinal: number, text: string): PassageSegment => ({
  type: "passage",
  ordinal,
  text,
  nodes: [],
  isBlock: false,
});
const stored = (passageId: number, ordinal: number, text: string) => ({
  passageId,
  ordinal,
  textHash: hashPassageText(text),
});

it("uses saved IDs when the text matches", () => {
  const anchors = anchorMap([item(0, "A"), item(1, "B")], [stored(10, 0, "A"), stored(11, 1, "B")]);
  expect([...anchors]).toEqual([
    [0, "p10"],
    [1, "p11"],
  ]);
});

it("follows text that moved, and never gives an ID to different text", () => {
  const anchors = anchorMap(
    [item(0, "New line"), item(1, "A"), item(2, "B changed")],
    [stored(10, 0, "A"), stored(11, 1, "B")],
  );
  expect([...anchors]).toEqual([[1, "p10"]]);
});

it("gives each saved ID to only one passage", () => {
  const anchors = anchorMap([item(0, "Same"), item(1, "Same")], [stored(10, 0, "Same")]);
  expect([...anchors]).toEqual([[0, "p10"]]);
});
