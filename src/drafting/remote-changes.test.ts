import type { JSONContent } from "@tiptap/core";
import { EditorState, type Plugin, type Transaction } from "@tiptap/pm/state";
import { ySyncPluginKey } from "@tiptap/y-tiptap";
import { describe, expect, it } from "vitest";
import { draftSchema, partiesPlugin } from "./extensions";
import { fieldEditingPlugin, fieldRuns, fillField } from "./field-editing";
import { buildTemplate } from "./template-builder";
import { trackChanges } from "./track-changes";

// Each editor's browser makes the automatic changes for its own edits, which reach the others with them.
// Making them again for an edit that came from another editor would make them twice.

const fromOtherEditor = (tr: Transaction) => tr.setMeta(ySyncPluginKey, { isChangeOrigin: true });

const open = (doc: JSONContent, plugin: Plugin) => EditorState.create({ doc: draftSchema().nodeFromJSON(doc), plugins: [plugin] });

const texts = (state: EditorState) => fieldRuns(state.doc).map((run) => run.text);

describe("automatic changes", () => {
  it("fill matching fields only for this editor's own typing", () => {
    const before = open(buildTemplate(null, ["{plaintiff|your name} v. {plaintiff|your name}"]), fieldEditingPlugin("draft"));
    const [first] = fieldRuns(before.doc);
    const typed = () => before.tr.insertText("Eta", first.from, first.to);
    expect(texts(before.applyTransaction(typed()).state)).toEqual(["Eta", "Eta"]);
    expect(texts(before.applyTransaction(fromOtherEditor(typed())).state)).toEqual(["Eta", "your name"]);
  });

  it("update the Parties list only for this editor's own changes to the caption", () => {
    const before = open(buildTemplate("case", ["{plaintiff|your name}", "Plaintiff", "v.", "{defendant|who}", "Defendant", "[PARTIES]"]), partiesPlugin());
    const [plaintiff] = fieldRuns(before.doc);
    const typed = () => fillField(before, plaintiff, "Eta");
    expect(before.applyTransaction(typed()).state.doc.textContent).toContain("Eta (Plaintiff)");
    expect(before.applyTransaction(fromOtherEditor(typed())).state.doc.textContent).not.toContain("Eta (Plaintiff)");
  });

  it("mark edits inside an amendment only for this editor's own typing", () => {
    const doc = { type: "doc", content: [{ type: "amendment", attrs: { title: "Sample Act" }, content: [{ type: "paragraph", content: [{ type: "text", text: "kept" }] }] }] };
    const before = EditorState.create({ doc: draftSchema().nodeFromJSON(doc) });
    const typed = () => before.tr.insertText("x", 3);
    const local = typed();
    expect(trackChanges([local], before, before.apply(local))).not.toBeNull();
    const remote = fromOtherEditor(typed());
    expect(trackChanges([remote], before, before.apply(remote))).toBeNull();
  });
});
