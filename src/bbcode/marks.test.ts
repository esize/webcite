import { describe, expect, it } from "vitest";
import { isRed, parseColor } from "./colors";
import { interpretRed } from "./marks";

describe("colors", () => {
  it.each([
    ["rgb(184, 49, 47)", true],
    ["rgb(226, 80, 65)", true],
    ["#e25041", true],
    ["darkred", true],
    ["maroon", true],
    ["rgb(235, 107, 86)", true],
    ["rgb(209, 72, 65)", true],
    ["rgb(124, 112, 107)", false],
    ["rgb(97, 189, 109)", false],
    ["#2c82c9", false],
    ["orange", false],
  ])("%s is red: %s", (value, expected) => {
    expect(isRed(parseColor(value))).toBe(expected);
  });

  it.each(["javascript:alert(1)", "red; background: url(x)", "rgb(300, 0, 0)", "var(--x)", ""])(
    "rejects %s",
    (value) => {
      expect(parseColor(value)).toBeNull();
    },
  );
});

describe("interpretRed", () => {
  const amendment = { isAmendmentMaterial: true };
  const other = { isAmendmentMaterial: false };
  const line = "(2) A person must file within 14 days of notice.";

  it("treats red clauses in amendment material as likely removals", () => {
    expect(interpretRed("within 14 days", line, false, amendment).meaning).toBe("likely_removal");
  });

  it("treats status words and short headings as emphasis", () => {
    expect(interpretRed("DENIED", "Motion DENIED", false, amendment).meaning).toBe(
      "likely_emphasis",
    );
    expect(interpretRed("Senator", "Senator", false, other).meaning).toBe("likely_emphasis");
  });

  it("does not guess outside amendment material", () => {
    expect(interpretRed("within 14 days", line, false, other).meaning).toBe("unclear");
    expect(interpretRed("Old heading", "Old heading", true, other).meaning).toBe("unclear");
  });
});
