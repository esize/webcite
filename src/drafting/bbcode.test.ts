import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { parseBbCode, plainText } from "@/bbcode/parse";
import { toBbCode } from "./bbcode";

const text = (value: string, marks: JSONContent["marks"] = []): JSONContent => ({ type: "text", text: value, marks });
const para = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });
const bold = { type: "bold" };
const italic = { type: "italic" };
const link = (href: string) => ({ type: "link", attrs: { href } });

describe("toBbCode", () => {
  it("writes one line per paragraph, keeping empty lines", () => {
    expect(toBbCode(doc(para(text("One")), para(), para(text("Two"))))).toBe("One\n\nTwo");
  });

  it("nests marks and reopens only what changes", () => {
    const bbcode = toBbCode(doc(para(text("a ", [bold]), text("b", [bold, italic]), text(" c"))));
    expect(bbcode).toBe("[B]a [I]b[/I][/B] c");
  });

  it("puts links outside other formatting", () => {
    const href = "https://www.democracycraft.net/threads/sample.1/";
    const bbcode = toBbCode(doc(para(text("Sample ", [link(href)]), text("Act", [bold, link(href)]))));
    expect(bbcode).toBe(`[URL=${href}]Sample [B]Act[/B][/URL]`);
  });

  it("drops unsafe links and colours", () => {
    const bbcode = toBbCode(
      doc(para(text("x", [link("javascript:alert(1)")]), text("y", [{ type: "textColor", attrs: { color: "red]" } }]))),
    );
    expect(bbcode).toBe("xy");
  });

  it("writes alignment, headings, quotes, lists, rules and cards", () => {
    const bbcode = toBbCode(
      doc(
        { type: "card", attrs: { tag: "motion" }, content: [
          { type: "paragraph", attrs: { align: "center" }, content: [text("IN THE FEDERAL COURT", [bold])] },
          { type: "heading", attrs: { level: 1 }, content: [text("MOTION TO DISMISS")] },
          { type: "blockquote", content: [para(text("Statement"))] },
          { type: "orderedList", content: [{ type: "listItem", content: [para(text("First"))] }] },
          { type: "horizontalRule" },
        ] },
      ),
    );
    expect(bbcode).toBe(
      "[motion]\n[CENTER][B]IN THE FEDERAL COURT[/B][/CENTER]\n[HEADING=1]MOTION TO DISMISS[/HEADING]\n[QUOTE]Statement[/QUOTE]\n1. First\n[HR][/HR]\n[/motion]",
    );
  });

  it("writes numbered lists as typed numbers, nesting as letters then roman numerals", () => {
    const item = (...content: JSONContent[]): JSONContent => ({ type: "listItem", content });
    const bbcode = toBbCode(
      doc({
        type: "orderedList",
        attrs: { start: 3 },
        content: [
          item(para(text("Third"))),
          item(
            para(text("Fourth")),
            { type: "orderedList", content: [item(para(text("Sub one"))), item(para(text("Sub two")))] },
          ),
        ],
      }),
    );
    expect(bbcode).toBe("3. Third\n4. Fourth\na. Sub one\nb. Sub two");
  });

  it("answers a fact with its number, then AFFIRMS in bold green, then the fact", () => {
    const fact: JSONContent = { type: "paragraph", attrs: { answer: "admit" }, content: [text("Theta blocked the pier.")] };
    expect(toBbCode(doc({ type: "orderedList", content: [{ type: "listItem", content: [fact] }] }))).toBe(
      "1. [COLOR=rgb(97, 189, 109)][B]AFFIRMS[/B][/COLOR] that Theta blocked the pier.",
    );
  });

  it("answers a split fact with the affirmed part, then the denied part on its own line", () => {
    const affirmed: JSONContent = { type: "paragraph", attrs: { answer: "admit" }, content: [text("Theta blocked the pier.")] };
    const denied: JSONContent = { type: "paragraph", attrs: { answer: "deny" }, content: [text("The pier stayed closed.")] };
    expect(toBbCode(doc({ type: "orderedList", content: [{ type: "listItem", content: [affirmed, denied] }] }))).toBe(
      "1. [COLOR=rgb(97, 189, 109)][B]AFFIRMS[/B][/COLOR] that Theta blocked the pier.\n[COLOR=rgb(184, 49, 47)][B]DENIES[/B][/COLOR] that the pier stayed closed.",
    );
  });

  it("produces BBCode that WebCite's parser reads back as the same text", () => {
    const source = doc(
      { type: "card", attrs: { tag: "motion" }, content: [
        { type: "paragraph", attrs: { align: "center" }, content: [text("IN THE FEDERAL COURT", [bold])] },
        para(text("1. The "), text("Sample Act", [link("https://www.democracycraft.net/threads/a.1/")]), text(" applies.")),
        para(text("Typed [b]brackets[/b] and [URL=x] stay as text.")),
        { type: "horizontalRule" },
        para(text("Signed")),
      ] },
    );
    const nodes = parseBbCode(toBbCode(source));
    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toMatchObject({ type: "tag", name: "motion" });
    expect(plainText(nodes).trim()).toBe(
      "IN THE FEDERAL COURT\n1. The Sample Act applies.\nTyped [b]brackets[/b] and [URL=x] stay as text.\n\n\nSigned",
    );
  });

  it("writes exhibits as titled spoilers, marking where each image goes", () => {
    const exhibit: JSONContent = {
      type: "exhibit",
      attrs: { title: 'P-001: "Chat" log]' },
      content: [{ type: "draftImage", attrs: { imageId: 7 } }, para(text("Sent at noon."))],
    };
    const source = doc(para(text("See P-001.")), exhibit);
    expect(toBbCode(source)).toBe('See P-001.\n[SPOILER="P-001: Chat log"](image for P-001)\nSent at noon.[/SPOILER]');
    expect(toBbCode(source, new Date(), (id) => `<${id}>`)).toContain('[SPOILER="P-001: Chat log"]<7>');
  });

  it("copies a quoted forum post as the forum's quote tag, with its BBCode as it was", () => {
    const quote: JSONContent = {
      type: "forumQuote",
      attrs: { author: 'Some, "Author"]', postId: 51, memberId: 7, bbcode: "[motion]MOTION TO DISMISS[/motion]" },
    };
    expect(toBbCode(doc(quote, para(text("Reply"))))).toBe('[QUOTE="Some Author, post: 51, member: 7"][motion]MOTION TO DISMISS[/motion][/QUOTE]\nReply');
  });

  it("copies Neither Affirm nor Deny in bold yellow, keeping a fact's own \"that\"", () => {
    const fact: JSONContent = { type: "paragraph", attrs: { answer: "neither" }, content: [text("that no evidence was given.")] };
    expect(toBbCode(doc(fact))).toBe("[COLOR=rgb(250, 197, 28)][B]NEITHER AFFIRMS NOR DENIES[/B][/COLOR] that no evidence was given.");
  });
});
