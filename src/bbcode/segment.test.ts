import { describe, expect, it } from "vitest";
import { labelPassages } from "./labels";
import { parseBbCode } from "./parse";
import { passages, segment } from "./segment";

const textsOf = (source: string) =>
  passages(segment(parseBbCode(source))).map((passage) => passage.text);

describe("segment", () => {
  it("makes each line a passage and copies formatting onto every line", () => {
    const source = "[SIZE=4][B]Sample Act[/B]\n(1) First rule.\n\n(2) Second rule.[/SIZE]";
    const items = passages(segment(parseBbCode(source)));
    expect(items.map((item) => item.text)).toEqual([
      "Sample Act",
      "(1) First rule.",
      "(2) Second rule.",
    ]);
    expect(items[1].nodes).toMatchObject([{ type: "tag", name: "size", option: "4" }]);
    expect(items.map((item) => item.ordinal)).toEqual([0, 1, 2]);
  });

  it("keeps blank lines as space, without changing passage numbers", () => {
    const shape = (source: string) =>
      segment(parseBbCode(source)).map((item) =>
        item.type === "passage" ? item.ordinal : item.type === "static" && item.nodes.length === 0 ? "blank" : item.type,
      );
    expect(shape("One\n\nTwo\n\n\nThree")).toEqual([0, "blank", 1, "blank", "blank", 2]);
    // The break right after a block only ends it, and trailing blank lines take no space.
    expect(shape("[CENTER]One[/CENTER]\nTwo\n\n")).toEqual([0, 1]);
    const [card] = segment(parseBbCode("[motion]\nOne\n\nTwo\n[/motion]"));
    expect(card.type === "container" && card.children.map((item) => item.type)).toEqual(["passage", "static", "passage"]);
  });

  it("splits court cards into passages, but not quotes", () => {
    const source =
      '[quote="Other"]Quoted claim[/quote]\n[VERDICT]First finding.\nSecond finding.[/VERDICT]';
    const segments = segment(parseBbCode(source));
    expect(segments.map((item) => item.type)).toEqual(["static", "container"]);
    expect(textsOf(source)).toEqual(["First finding.", "Second finding."]);
  });

  it("makes list items and table rows passages", () => {
    expect(textsOf("[LIST=1][*]One\n[*]Two[/LIST]")).toEqual(["One", "Two"]);
    expect(
      textsOf("[TABLE][TR][TD]A[/TD][TD]1[/TD][/TR][TR][TD]B[/TD][TD]2[/TD][/TR][/TABLE]"),
    ).toEqual(["A1", "B2"]);
  });

  it("keeps links whole and starts a new passage after centered text", () => {
    expect(textsOf("[CENTER]Title[/CENTER]Body [URL=https://example.test]a\nlink[/URL]")).toEqual([
      "Title",
      "Body a\nlink",
    ]);
  });
});

describe("labelPassages", () => {
  it("labels numbered parts, sections and clauses", () => {
    expect(
      labelPassages([
        "Sample Act",
        "PART I",
        "1 - Short Title",
        "(1) This Act may be cited as...",
        "PART II",
        "3. Rules",
        "(1) A person must:",
        "(a) do one thing;",
        "(i) in one way;",
        "(ii) or another;",
        "(b) do another.",
        "(2) Second rule.",
      ]),
    ).toEqual([
      null,
      "Part I",
      "Part I § 1",
      "Part I § 1(1)",
      "Part II",
      "Part II § 3",
      "Part II § 3(1)",
      "Part II § 3(1)(a)",
      "Part II § 3(1)(a)(i)",
      "Part II § 3(1)(a)(ii)",
      "Part II § 3(1)(b)",
      "Part II § 3(2)",
    ]);
  });

  it("treats (i) after (h) as a letter", () => {
    const letters = "abcdefghi".split("").map((letter) => `(${letter}) item`);
    expect(labelPassages(["2 - Terms", "(1) Rules", ...letters]).at(-1)).toBe("§ 2(1)(i)");
  });

  it("keeps letters after roman numerals as letters", () => {
    expect(
      labelPassages(["4 - Duties", "(1) Rule", "(a) x", "(i) y", "(ii) z", "(iii) w", "(iv) v", "(v) u", "(b) t", "(c) s"]).slice(2),
    ).toEqual([
      "§ 4(1)(a)",
      "§ 4(1)(a)(i)",
      "§ 4(1)(a)(ii)",
      "§ 4(1)(a)(iii)",
      "§ 4(1)(a)(iv)",
      "§ 4(1)(a)(v)",
      "§ 4(1)(b)",
      "§ 4(1)(c)",
    ]);
  });

  it("does not mistake numbers for sections", () => {
    expect(labelPassages(["0.41000", "1.5 times the fee", "0 - nothing", "12. Penalties"])).toEqual([
      null,
      null,
      null,
      "§ 12",
    ]);
  });

  it("does not guess when there is no section", () => {
    expect(labelPassages(["(1) Loose clause", "Plain text"])).toEqual([null, null]);
  });
});
