import { getSchema, type JSONContent } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { draftExtensions } from "./extensions";
import { addParty, setCounsel, syncParties } from "./parties";
import { buildTemplate } from "./template-builder";
import { fillFields } from "./fields";

const schema = getSchema(draftExtensions());

const complaint = buildTemplate("case", ["{plaintiff|your name}", "Plaintiffs", "v.", "{defendant|who you are suing}", "Defendant", "I. PARTIES", "[PARTIES]"]);

function partyLines(doc: JSONContent): string[] {
  const state = EditorState.create({ doc: schema.nodeFromJSON(doc) });
  const synced = syncParties(state);
  const after = synced ? state.apply(synced) : state;
  const lines: string[] = [];
  after.doc.descendants((node) => {
    if (node.type.name === "orderedList") {
      node.forEach((item) => lines.push(item.textBetween(0, item.content.size, "", (leaf) => String(leaf.attrs.value || leaf.attrs.label || ""))));
      return false;
    }
    return true;
  });
  return lines;
}

describe("syncParties", () => {
  it("lists each person in the caption under their role", () => {
    const doc = fillFields(complaint, { plaintiff: "Eta, Zeta", defendant: "Theta" });
    expect(partyLines(doc)).toEqual(["Eta (Plaintiff)", "Zeta (Plaintiff)", "Theta (Defendant)"]);
  });

  it("offers the caption's field for a side with no name yet", () => {
    const doc = fillFields(complaint, { plaintiff: "Eta" });
    expect(partyLines(doc)).toEqual(["Eta (Plaintiff)", "who you are suing (Defendant)"]);
  });

  it("keeps parties the Reader added after the caption's, and leaves a matching list alone", () => {
    const filled = fillFields(complaint, { plaintiff: "Eta", defendant: "Theta" });
    const state = EditorState.create({ doc: schema.nodeFromJSON(filled) });
    const synced = state.apply(syncParties(state)!);
    const added = synced.apply(addParty(synced, "unalign", "CEO of Theta")!);
    expect(syncParties(added)).toBeNull();
    const lines: string[] = [];
    added.doc.descendants((node) => {
      if (node.type.name === "listItem") lines.push(node.textContent);
      return node.type.name !== "listItem";
    });
    expect(lines).toEqual(["Eta (Plaintiff)", "Theta (Defendant)", "unalign (CEO of Theta)"]);
  });

  it("says who counsel represents on each of that side's lines", () => {
    const filled = fillFields(complaint, { plaintiff: "Eta, Zeta", defendant: "Theta" });
    const state = EditorState.create({ doc: schema.nodeFromJSON(filled) });
    const withCounsel = state.apply(setCounsel(state, { side: "plaintiff", name: "Reader_MC", firm: "Keystone Law" })!);
    const synced = withCounsel.apply(syncParties(withCounsel)!);
    const lines: string[] = [];
    synced.doc.descendants((node) => {
      if (node.type.name === "listItem") lines.push(node.textContent);
      return node.type.name !== "listItem";
    });
    expect(lines).toEqual([
      "Eta (Plaintiff), represented by Reader_MC of Keystone Law",
      "Zeta (Plaintiff), represented by Reader_MC of Keystone Law",
      "Theta (Defendant)",
    ]);
  });
});
