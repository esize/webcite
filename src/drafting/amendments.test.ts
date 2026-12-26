import { getSchema, type JSONContent } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { EditorState, Plugin, TextSelection, type Transaction } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { parseBbCode } from "@/bbcode/parse";
import { labelPassages } from "@/bbcode/labels";
import { passages, segment } from "@/bbcode/segment";
import { actDocument, actSections, addableSections, addSection, amendmentsIn, describeLabel, updateBill } from "./amendments";
import { toBbCode } from "./bbcode";
import { draftExtensions } from "./extensions";
import { STARTER_TEMPLATES, TOWN_TEMPLATES } from "./starter-templates";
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
  return actSections(items, new Map(items.map((item, index) => [item.ordinal, labels[index]])));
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

describe("actSections", () => {
  it("splits an Act at each Part and Section, keeping formatting but not colours", () => {
    const parts = actParts();
    expect(parts.map((part) => part.label)).toEqual(["Part I", "Part I § 1", "Part I § 2", "Part II", "Part II § 3"]);
    expect(parts[0].blocks).toHaveLength(1);
    expect(parts[2].blocks).toHaveLength(3);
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
    const parts = actSections(items, new Map(items.map((item, index) => [item.ordinal, labels[index]])));
    expect(addableSections(parts)).toEqual([{ part: null, after: "2", number: 3, numbering: "3. " }]);
  });

  it("splits Articles with (1) Sections, as Oakridge's Building Regulations write them", () => {
    const items = passages(segment(parseBbCode("I. Definitions\n(1) Plots\nText.\nARTICLE II. Policies\n(1) Building\n1. Rule.\n(2) Beacons")));
    const labels = labelPassages(items.map((item) => item.text));
    const parts = actSections(items, new Map(items.map((item, index) => [item.ordinal, labels[index]])));
    expect(parts.map((part) => part.label)).toEqual(["Article I", "Article I § 1", "Article II", "Article II § 1", "Article II § 2"]);
    expect(addableSections(parts)).toEqual([
      { part: "Article I", after: "1", number: 2, numbering: "(2) " },
      { part: "Article II", after: "2", number: 3, numbering: "(3) " },
    ]);
  });

  it("names Parts and Sections as an instruction does", () => {
    expect(describeLabel("Part II § 3")).toBe("Part II, Section 3");
    expect(describeLabel("§ 4")).toBe("Section 4");
    expect(describeLabel("Part II")).toBe("Part II");
    expect(describeLabel("Article II § 3")).toBe("Article II, Section 3");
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

describe("updateBill", () => {
  const act = { threadId: 1, title: "Sample Harbour Act", url: "https://example.test/posts/10", later: [] };
  const bill = () => {
    const template = STARTER_TEMPLATES.find((item) => item.kind === "amendment")!;
    return EditorState.create({ doc: schema.nodeFromJSON(template.content), plugins });
  };
  /** The Act opened to edit, as the amend dialog does, with the bill's earlier changes. */
  const openAct = (billState: EditorState) =>
    EditorState.create({ doc: schema.nodeFromJSON(actDocument(act, actParts(), amendmentsIn(billState.doc, act.threadId))), plugins });

  it("restates each changed Section under its own instruction, and lists the Act it amends", () => {
    let edited = openAct(bill());
    const fine = posOf(edited.doc, "50 coins");
    edited = edit(edited, (current) => current.tr.insertText("80", fine));
    const mooring = posOf(edited.doc, "5 coins");
    edited = edit(edited, (current) => current.tr.delete(mooring, mooring + 1));
    const state = bill().apply(updateBill(bill(), act, edited.doc));

    const bbcode = toBbCode(state.doc.toJSON());
    expect(bbcode).toContain("(5) This Act amends the following Acts:\n\n(a) [URL=https://example.test/posts/10]Sample Harbour Act[/URL]\n");
    expect(bbcode).toContain(
      "[B]PART II — AMENDMENTS[/B]\n[B]3. [/B][URL=https://example.test/posts/10][B]Sample Harbour Act[/B][/URL]\n" +
        "(1) Part I, Section 2 of the [URL=https://example.test/posts/10]Sample Harbour Act[/URL] is amended as follows:\n\n(a) ",
    );
    expect(bbcode).toContain("pays a fine of [COLOR=rgb(97, 189, 109)][B]80[/B][/COLOR]50 coins.");
    expect(bbcode).toContain("\n\n(2) Part II, Section 3 of the [URL=https://example.test/posts/10]Sample Harbour Act[/URL] is amended as follows:\n\n(1) Mooring");
    expect(bbcode).not.toContain("Section 1 of the");
    expect(bbcode).not.toContain("must not anchor");
    expect(openAct(state).doc.toJSON()).toEqual(edited.doc.toJSON());
  });

  it("opens the Act again with the bill's changes, and rewrites the bill's Section from the new edit", () => {
    let edited = openAct(bill());
    const fine = posOf(edited.doc, "50 coins");
    edited = edit(edited, (current) => current.tr.insertText("80", fine));
    let state = bill().apply(updateBill(bill(), act, edited.doc));

    let again = openAct(state);
    expect(toBbCode(again.doc.toJSON())).toContain("[COLOR=rgb(97, 189, 109)][B]80[/B][/COLOR]50 coins");
    const mooring = posOf(again.doc, "5 coins");
    again = edit(again, (current) => current.tr.delete(mooring, mooring + 1));
    state = state.apply(updateBill(state, act, again.doc));
    const bbcode = toBbCode(state.doc.toJSON());
    expect(bbcode.match(/is amended as follows/g)).toHaveLength(2);
    expect(bbcode.match(/\[B\]3\. \[\/B\]/g)).toHaveLength(1);
  });

  it("creates the Part I Amends list for an ordinary bill without duplicating links", () => {
    const template = STARTER_TEMPLATES.find((item) => item.kind === "bill")!;
    let state = EditorState.create({ doc: schema.nodeFromJSON(template.content), plugins });
    let edited = openAct(state);
    const fine = posOf(edited.doc, "50 coins");
    edited = edit(edited, (current) => current.tr.insertText("80", fine));
    state = state.apply(updateBill(state, act, edited.doc));
    state = state.apply(updateBill(state, act, openAct(state).doc));
    const bbcode = toBbCode(state.doc.toJSON());
    expect(bbcode).toContain("(5) This Act amends the following Acts:\n\n(a) [URL=https://example.test/posts/10]Sample Harbour Act[/URL]");
    expect(bbcode.match(/This Act amends the following Acts/g)).toHaveLength(1);
    expect(bbcode.indexOf("This Act amends")).toBeLessThan(bbcode.indexOf("Reasons and Intent"));
  });

  it("removes the bill's Section and its Amends entry when no changes are left", () => {
    let edited = openAct(bill());
    const fine = posOf(edited.doc, "50 coins");
    edited = edit(edited, (current) => current.tr.insertText("80", fine));
    let state = bill().apply(updateBill(bill(), act, edited.doc));
    state = state.apply(updateBill(state, act, openAct(bill()).doc));
    expect(toBbCode(state.doc.toJSON())).toBe(toBbCode(bill().doc.toJSON()));
  });

  it("adds a Town's amended Act after the Reasons of a bill without Parts, numbered in the Town's format", () => {
    const template = TOWN_TEMPLATES.find((item) => item.name === "Oakridge Amendment Bill")!;
    const town = EditorState.create({ doc: schema.nodeFromJSON(template.content), plugins });
    let edited = openAct(town);
    const fine = posOf(edited.doc, "50 coins");
    edited = edit(edited, (current) => current.tr.insertText("80", fine));
    const state = town.apply(updateBill(town, act, edited.doc));
    const bbcode = toBbCode(state.doc.toJSON());
    expect(state.doc.attrs.town).toBe("oakridge");
    expect(bbcode).toContain("(5) This Act amends the following Acts:\n\n(a) [URL=https://example.test/posts/10]Sample Harbour Act[/URL]\n[B]2 - Reasons[/B]");
    expect(bbcode).toMatch(/\(Why these amendments are needed\)\n\[B\]3 - \[\/B\]\[URL=[^\]]+\]\[B\]Sample Harbour Act\[\/B\]\[\/URL\]\n\(1\) Part I, Section 2 of the /);
  });

  it("adds a new Section after the last in a Part, all in green", () => {
    let edited = openAct(bill());
    edited = edited.apply(addSection(edited, act, addableSections(actParts())[0]));
    edited = edit(edited, (current) => current.tr.insertText("Lighthouses"));
    const state = bill().apply(updateBill(bill(), act, edited.doc));
    expect(toBbCode(state.doc.toJSON())).toContain(
      "(1) Part I of the [URL=https://example.test/posts/10]Sample Harbour Act[/URL] is amended to add the following Section after Section 2:\n\n" +
        "[COLOR=rgb(97, 189, 109)][B]3 - Lighthouses[/B][/COLOR]\n\n[COLOR=rgb(97, 189, 109)][B](1) [/B][/COLOR]",
    );
    // Opened again, the added Section is back after Section 2.
    const labels: string[] = [];
    openAct(state).doc.forEach((node) => labels.push(`${String(node.attrs.label)}${node.attrs.adds ? " +" : ""}`));
    expect(labels).toEqual(["Part I", "Part I § 1", "Part I § 2", "Part I +", "Part II", "Part II § 3"]);
  });
});
