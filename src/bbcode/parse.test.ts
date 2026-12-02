import { describe, expect, it } from "vitest";
import { type BbNode, parseBbCode, plainText } from "./parse";

/** A compact view of the tree for readable assertions. */
function shape(nodes: BbNode[]): unknown[] {
  return nodes.map((node) =>
    node.type === "text"
      ? node.text
      : { [node.option === null ? node.name : `${node.name}=${node.option}`]: shape(node.children) },
  );
}

const parse = (source: string) => shape(parseBbCode(source));

describe("parseBbCode", () => {
  it("parses nested tags in any letter case", () => {
    expect(parse("A [B]bold [i]both[/I][/b] end")).toEqual([
      "A ",
      { b: ["bold ", { i: ["both"] }] },
      " end",
    ]);
  });

  it("reads plain, quoted and XenForo-style options", () => {
    expect(parse('[COLOR=rgb(184, 49, 47)]x[/COLOR]')).toEqual([
      { "color=rgb(184, 49, 47)": ["x"] },
    ]);
    expect(parse('[QUOTE="Sample User, post: 12, member: 3"]hi[/QUOTE]')).toEqual([
      { "quote=Sample User, post: 12, member: 3": ["hi"] },
    ]);
  });

  it("accepts attributes and ignores their values", () => {
    expect(parse('[TABLE width="100%"][TR][TD width="50%"]a[/TD][/TR][/TABLE]')).toEqual([
      { table: [{ tr: [{ td: ["a"] }] }] },
    ]);
    expect(parse('[URL unfurl="true"]https://example.test/x[/URL]')).toEqual([
      { url: ["https://example.test/x"] },
    ]);
  });

  it("leaves unknown tags and bracketed citations as text", () => {
    expect(parse("See [2031] FCR 4 and [foo]bar[/foo].")).toEqual([
      "See [2031] FCR 4 and [foo]bar[/foo].",
    ]);
  });

  it("does not parse inside raw tags", () => {
    expect(parse("[code][b]not bold[/b][/code]")).toEqual([
      { code: ["[b]not bold[/b]"] },
    ]);
    expect(parse("[IMG]https://example.test/a.png[/IMG]")).toEqual([
      { img: ["https://example.test/a.png"] },
    ]);
  });

  it("shows unclosed tags as text instead of swallowing the post", () => {
    expect(parse("[quote]never closed\n[b]bold[/b]")).toEqual([
      "[quote]never closed\n",
      { b: ["bold"] },
    ]);
    expect(parse("[code]open")).toEqual(["[code]open"]);
  });

  it("closes tags that a closing tag skips over, and drops stray closers", () => {
    expect(parse("[b][i]x[/b]y[/i]")).toEqual([{ b: [{ i: ["x"] }] }, "y"]);
  });

  it("parses list items only inside lists", () => {
    expect(parse("[*] not an item [list][*]one[*]two[/list]")).toEqual([
      "[*] not an item ",
      { list: [{ "*": ["one"] }, { "*": ["two"] }] },
    ]);
  });

  it("does not start list items inside a spoiler within a list", () => {
    expect(parse("[list][*]a[spoiler][*]b[/spoiler][/list]")).toEqual([
      { list: [{ "*": ["a", { spoiler: ["[*]b"] }] }] },
    ]);
  });

  it("parses void and custom court tags", () => {
    expect(parse("[HR][/HR][Motion]text[/motion]")).toEqual([
      { hr: [] },
      { motion: ["text"] },
    ]);
  });

  it("stops nesting at a safe depth", () => {
    const deep = "[b]".repeat(40) + "x" + "[/b]".repeat(40);
    expect(() => parseBbCode(deep)).not.toThrow();
    expect(plainText(parseBbCode(deep))).toContain("x");
  });

  it("records where each node appears in the source", () => {
    const source = "ab[b]cd[/b]";
    const [text, bold] = parseBbCode(source);
    expect(source.slice(text.start, text.end)).toBe("ab");
    expect(source.slice(bold.start, bold.end)).toBe("[b]cd[/b]");
  });

  it("gets visible text without quotes, images or attachments", () => {
    expect(
      plainText(parseBbCode('[quote="A"]old[/quote]New [b]text[/b][attach]9[/attach]')),
    ).toBe("New text");
  });
});
