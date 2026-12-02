import { expect, it } from "vitest";
import { hasVerdict } from "./decisions";
import { parseBbCode } from "./parse";

it.each([
  ["[VERDICT]Dismissed.[/VERDICT]", true],
  ["[center][b][verdict]x[/verdict][/b][/center]", true],
  ['[quote="Judge"][verdict]copied[/verdict][/quote] I appeal.', false],
  ["The verdict was clear.", false],
])("%s has a verdict: %s", (source, expected) => {
  expect(hasVerdict(parseBbCode(source))).toBe(expected);
});
