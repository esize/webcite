import { getSchema, type JSONContent } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { EditorState, Plugin, TextSelection, type Transaction } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { parseBbCode } from "@/bbcode/parse";
import { labelPassages } from "@/bbcode/labels";
import { passages, segment } from "@/bbcode/segment";
import { addableSections, amendableParts, amendAct, describeLabel } from "./amendments";
import { toBbCode } from "./bbcode";
import { draftExtensions } from "./extensions";
import { STARTER_TEMPLATES } from "./starter-templates";
import { trackChanges } from "./track-changes";

const schema = getSchema(draftExtensions());
const plugins = [new Plugin({ appendTransaction: trackChanges })];

const ACT = [
  "[B]PART I[/B]",
  "1 - Short Title",
  "(1) This Act may be cited as the [I]Sample Harbour Act[/I].",
  "2 - Harbour Rules",
  "(1) A boat must not anchor in the [COLOR=red]harbour[/COLOR] overnight.",
  "(a) A boat that anchors overnight pays a fine of 50 coins.",
  "PART II",
  "3 - Fees",
  "(1) Mooring costs 5 coins.",
].join("\n");

function actParts() {
  const items = passages(segment(parseBbCode(ACT)));
  const labels = labelPassages(items.map((item) => item.text));
  return amendableParts(items, new Map(items.map((item, index) => [item.ordinal, labels[index]])));
}

const amendedDoc = (text: string): JSONContent => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Before." }] },
    { type: "amendment", attrs: { title: "Sample Act", url: "https://example.test/1", label: "§ 2" }, content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
  ],
});

/** Where `text` starts inside the amendment. */
function posOf(doc: PmNode, text: string): number {
  let found = -1;
  doc.descendants((node, pos) => {
    if (found >= 0 || !node.isText) return found < 0;
    const index = node.text!.indexOf(text);
    if (index >= 0) found = pos + index;
    return false;
  });
  if (found < 0) throw new Error(`"${text}" not found`);
  return found;
}

function edit(state: EditorState, make: (state: EditorState) => Transaction): EditorState {
  return state.applyTransaction(make(state)).state;
}

const start = (text: string) => EditorState.create({ doc: schema.nodeFromJSON(amendedDoc(text)), plugins });
const amendedBbCode = (state: EditorState) => toBbCode({ type: "doc", content: [state.doc.toJSON().content[1]] });

describe("amendableParts", () => {
  it("splits an Act into its Parts and Sections, keeping formatting but not colours", () => {
    const parts = actParts();
    expect(parts.map((part) => part.label)).toEqual(["Part I", "Part I § 1", "Part I § 2", "Part II", "Part II § 3"]);
    expect(parts[2].blocks).toHaveLength(3);
    expect(parts[0].blocks).toHaveLength(6);
    expect(parts[2].blocks[1]).toEqual({
      type: "paragraph",
      content: [{ type: "text", text: "(1) A boat must not anchor in the harbour overnight." }],
    });
    expect(parts[1].blocks[1].content?.[1]).toEqual({ type: "text", text: "Sample Harbour Act", marks: [{ type: "italic" }] });
  });

  it("offers a new Section after the last one in each Part, numbered as the Act numbers them", () => {
    expect(addableSections(actParts())).toEqual([
      { part: "Part I", after: "2", number: 3, numbering: "3 - " },
      { part: "Part II", after: "3", number: 4, numbering: "4 - " },
    ]);
    const items = passages(segment(parseBbCode("1. Name\n(1) Text.\n2. Rules\n(1) More.")));
    const labels = labelPassages(items.map((item) => item.text));
    const parts = amendableParts(items, new Map(items.map((item, index) => [item.ordinal, labels[index]])));
    expect(addableSections(parts)).toEqual([{ part: null, after: "2", number: 3, numbering: "3. " }]);
  });

  it("names Parts and Sections as an instruction does", () => {
    expect(describeLabel("Part II § 3")).toBe("Part II, Section 3");
    expect(describeLabel("§ 4")).toBe("Section 4");
    expect(describeLabel("Part II")).toBe("Part II");
  });
});

describe("trackChanges", () => {
  it("marks typed text as added, copied in bold green", () => {
    let state = start("A fine of 50 coins.");
    state = edit(state, (current) => current.tr.insertText(" and a warning", posOf(current.doc, " coins") + 6));
    expect(amendedBbCode(state)).toBe("A fine of 50 coins[COLOR=rgb(97, 189, 109)][B] and a warning[/B][/COLOR].");
  });

  it("keeps deleted text, marked removed, and puts typing over it after", () => {
    let state = start("A fine of 50 coins.");
    const from = posOf(state.doc, "50");
    state = edit(state, (current) => current.tr.setSelection(TextSelection.create(current.doc, from, from + 2)));
    state = edit(state, (current) => current.tr.insertText("80"));
    expect(amendedBbCode(state)).toBe(
      "A fine of [COLOR=rgb(184, 49, 47)][B]50[/B][/COLOR][COLOR=rgb(97, 189, 109)][B]80[/B][/COLOR] coins.",
    );
  });

  it("puts text typed where text was removed after the removed text", () => {
    let state = start("A fine of 50 coins.");
    const from = posOf(state.doc, "50");
    state = edit(state, (current) => current.tr.delete(from, from + 2));
    state = edit(state, (current) => current.tr.insertText("80", from));
    expect(amendedBbCode(state)).toBe(
      "A fine of [COLOR=rgb(184, 49, 47)][B]50[/B][/COLOR][COLOR=rgb(97, 189, 109)][B]80[/B][/COLOR] coins.",
    );
    expect(state.selection.from).toBe(from + 4);
  });

  it("moves past removed text with Backspace, and deletes text the Reader added", () => {
    let state = start("Fine.");
    const end = posOf(state.doc, "Fine.") + 4;
    state = edit(state, (current) => current.tr.insertText("!", end));
    state = edit(state, (current) => current.tr.setSelection(TextSelection.create(current.doc, end + 1)));
    // Backspace over the added "!" deletes it.
    state = edit(state, (current) => current.tr.delete(end, end + 1));
    expect(amendedBbCode(state)).toBe("Fine.");
    // Backspace over the Act's "e" marks it removed and leaves the cursor before it.
    state = edit(state, (current) => current.tr.setSelection(TextSelection.create(current.doc, end)));
    state = edit(state, (current) => current.tr.delete(end - 1, end));
    expect(amendedBbCode(state)).toBe("Fin[COLOR=rgb(184, 49, 47)][B]e[/B][/COLOR].");
    expect(state.selection.from).toBe(end - 1);
  });

  it("leaves text outside amendments alone", () => {
    let state = start("Fine.");
    state = edit(state, (current) => current.tr.insertText("Now ", 1));
    expect(state.doc.firstChild!.textContent).toBe("Now Before.");
    expect(state.doc.firstChild!.firstChild!.marks).toEqual([]);
  });

  it("won't join two of the Act's paragraphs", () => {
    const doc = amendedDoc("One.");
    doc.content![1].content!.push({ type: "paragraph", content: [{ type: "text", text: "Two." }] });
    let state = EditorState.create({ doc: schema.nodeFromJSON(doc), plugins });
    const two = posOf(state.doc, "Two.");
    state = edit(state, (current) => current.tr.setSelection(TextSelection.create(current.doc, two)));
    state = edit(state, (current) => current.tr.delete(two - 2, two));
    expect(state.doc.child(1).childCount).toBe(2);
  });
});

describe("amendAct", () => {
  it("restates a Section at the end of the AMENDMENTS Part and lists the Act it amends", () => {
    const template = STARTER_TEMPLATES.find((item) => item.kind === "amendment")!;
    let state = EditorState.create({ doc: schema.nodeFromJSON(template.content), plugins });
    const section = actParts().find((part) => part.label === "Part I § 2")!;
    const input = { title: "Sample Harbour Act", url: "https://example.test/posts/10", label: section.label, blocks: section.blocks, later: [] };
    state = state.apply(amendAct(state, input).tr);
    state = state.apply(amendAct(state, input).tr);

    const bbcode = toBbCode(state.doc.toJSON());
    expect(bbcode).toContain("(5) This Act amends the following Acts:\n\n(a) [URL=https://example.test/posts/10]Sample Harbour Act[/URL]\n");
    expect(bbcode).not.toContain("(b) [URL");
    expect(bbcode).toContain(
      "[HEADING=1][B]PART II — AMENDMENTS[/B][/HEADING]\n[B]3. [/B][URL=https://example.test/posts/10][B]Sample Harbour Act[/B][/URL]\n(1) Part I, Section 2 of the [URL=https://example.test/posts/10]Sample Harbour Act[/URL] is amended as follows:\n2 - Harbour Rules\n\n(1) A boat must not anchor",
    );
    expect(bbcode).toMatch(/\[B\]4\. \[\/B\]\[URL=[^\]]+\]\[B\]Sample Harbour Act[\s\S]*PART III — IMPLEMENTATION/);
  });

  it("adds a new Section after the last in a Part, all in green", () => {
    const template = STARTER_TEMPLATES.find((item) => item.kind === "amendment")!;
    let state = EditorState.create({ doc: schema.nodeFromJSON(template.content), plugins });
    const adding = addableSections(actParts())[0];
    const input = { title: "Sample Harbour Act", url: "https://example.test/posts/10", label: "Part I", blocks: [], later: [], adding };
    state = state.apply(amendAct(state, input).tr);
    const bbcode = toBbCode(state.doc.toJSON());
    expect(bbcode).toContain(
      "(1) Part I of the [URL=https://example.test/posts/10]Sample Harbour Act[/URL] is amended to add the following Section after Section 2:\n" +
        "[COLOR=rgb(97, 189, 109)][B]3 - (Section title)[/B][/COLOR]\n\n[COLOR=rgb(97, 189, 109)][B](1) (Provision)[/B][/COLOR]",
    );
  });
});
