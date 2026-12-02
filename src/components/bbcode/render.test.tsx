import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseBbCode } from "@/bbcode/parse";
import { segment } from "@/bbcode/segment";
import { Segments } from "./render";

function html(source: string, isAmendmentMaterial = false) {
  return renderToStaticMarkup(
    <Segments
      segments={segment(parseBbCode(source))}
      context={{
        isAmendmentMaterial,
        postUrl: "https://www.democracycraft.net/posts/1/",
        anchorFor: (ordinal) => `p-${ordinal}`,
      }}
    />,
  );
}

describe("BBCode display", () => {
  it("escapes forum text instead of treating it as HTML", () => {
    const output = html('<script>alert(1)</script> [b]<img src=x onerror="x">[/b]');
    expect(output).not.toContain("<script");
    expect(output).not.toContain("<img src=x");
    expect(output).toContain("&lt;script&gt;");
  });

  it.each([
    "[url=javascript:alert(1)]x[/url]",
    "[URL]javascript:alert(1)[/URL]",
    "[url=data:text/html,hi]x[/url]",
    "[email]javascript:alert(1)[/email]",
  ])("does not link unsafe URLs: %s", (source) => {
    expect(html(source)).not.toMatch(/href="(javascript|data):/i);
  });

  it("only allows safe colors, sizes and fonts", () => {
    const output = html(
      '[color=red;background:url(x)]a[/color][size=999]b[/size][font=x;}body{display:none]c[/font]',
    );
    expect(output).not.toContain("url(x)");
    expect(output).not.toContain("display:none");
    expect(output).not.toContain("999");
  });

  it("does not load outside images until asked", () => {
    const output = html("[img]https://images.example.test/a.png[/img]");
    expect(output).not.toContain("<img");
    expect(output).toContain("Load image from images.example.test");
  });

  it("links forum attachments and quotes to the forum", () => {
    const output = html('[quote="Sample, post: 55, member: 2"]hi[/quote][attach]7[/attach]');
    expect(output).toContain('href="https://www.democracycraft.net/posts/55/"');
    expect(output).toContain("Attachment #7 (view on forum)");
  });

  it("shows stored attachments privately and links the rest to the forum", () => {
    const output = renderToStaticMarkup(
      <Segments
        segments={segment(parseBbCode("[attach]1[/attach][attach]2[/attach][attach]3[/attach]"))}
        context={{
          isAmendmentMaterial: false,
          postUrl: "https://www.democracycraft.net/posts/1/",
          anchorFor: () => undefined,
          storedAttachments: new Map([
            [1, { looksLikeImage: true }],
            [2, { looksLikeImage: false }],
          ]),
        }}
      />,
    );
    expect(output).toContain('<img src="/attachments/1"');
    expect(output).toContain('href="/attachments/2"');
    expect(output).toContain("Attachment #3 (view on forum)");
  });

  it("gives each passage an anchor and keeps formatting on every line", () => {
    const output = html("[b]One\nTwo[/b]");
    expect(output).toContain('id="p-0"');
    expect(output).toContain('id="p-1"');
    expect(output.match(/<strong>/g)).toHaveLength(2);
  });

  it("renders list items and table rows as anchored passages", () => {
    const output = html("[list][*]A[*]B[/list][table][tr][td]C[/td][/tr][/table]");
    expect(output).toMatch(/<ul[^>]*><li id="p-0"/);
    expect(output).toMatch(/<tbody><tr id="p-2"/);
  });

  it("titles court cards and keeps their passages citable", () => {
    const output = html("[VERDICT]Finding one.\nFinding two.[/VERDICT]");
    expect(output).toContain('aria-label="Verdict"');
    expect(output).toContain('id="p-0"');
    expect(output).toContain('id="p-1"');
  });

  it.each([
    ["case", "Case Filing", "summons", false],
    ["answer", "Answer to Complaint", "summons", false],
    ["plea", "Plea", "summons", false],
    ["opening", "Opening Statement", "summons", false],
    ["closing", "Closing Statement", "summons", false],
    ["testimony", "Testimony", "summons", false],
    ["brief", "Brief", "summons", false],
    ["motion", "Motion", "summons", false],
    ["summons", "Writ of Summons", "summons", false],
    ["response", "Response", "summons", false],
    ["evidence", "Evidence", "summons", false],
    ["appeal", "Appeal", "summons", false],
    ["objection", "Objection", "deny", false],
    ["denied", "Denied", "deny", true],
    ["accepted", "Accepted", "approve", true],
    ["order", "Court Order", "verdict", false],
    ["verdict", "Verdict", "verdict", true],
    ["sign", "Presidential Assent", "sign", true],
    ["veto", "Veto", "veto", true],
    ["ownerveto", "Owner Veto", "ownerveto", true],
  ])("shows [%s] like the forum: %s", (tag, title, style, hasIcon) => {
    const output = html(`[${tag.toUpperCase()}]Made-up card text[/${tag}]`);
    expect(output).toContain(`class="bb-card bb-card--${style}"`);
    expect(output).toContain(`<h3 class="bb-card-title">${title}</h3>`);
    expect(output.includes("bb-card-icon")).toBe(hasIcon);
    expect(output).toContain('id="p-0"');
  });

  it("adds the forum's fixed summons paragraphs without making them citable", () => {
    const output = html("[summons]You are summoned.[/summons]");
    expect(output).toContain("<b>72 hours</b>");
    expect(output).toContain("in-game trial");
    expect(output.match(/id="p-/g)).toHaveLength(1);
  });

  it("titles spoilers like the forum", () => {
    expect(html("[spoiler=Hidden notes]Secret[/spoiler]")).toContain(
      "<summary>Spoiler: Hidden notes</summary>",
    );
  });

  it("labels red text and strikethrough for screen readers", () => {
    const output = html("(1) Pay [color=rgb(184, 49, 47)]within 14 days[/color] [s]old[/s].", true);
    expect(output).toContain("Marked in red, likely removal");
    expect(output).toContain('data-meaning="likely_removal"');
    expect(output).toContain("[Struck through: ");
  });
});
