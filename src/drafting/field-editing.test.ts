import { getSchema } from "@tiptap/core";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { toBbCode } from "./bbcode";
import { draftExtensions } from "./extensions";
import { besideEmptyField, clearField, type EditorMode, fieldEditingPlugin, fieldRuns, fillField, nextField } from "./field-editing";
import { emptyFields } from "./fields";
import { buildTemplate } from "./template-builder";

const schema = getSchema(draftExtensions());
const TODAY = new Date(2030, 0, 2);

const state = (lines: string[], mode: EditorMode = "draft") =>
  EditorState.create({ doc: schema.nodeFromJSON(buildTemplate(null, lines)), plugins: [fieldEditingPlugin(mode)] });

const runs = (current: EditorState) => fieldRuns(current.doc).map((run) => [run.text, run.mark.attrs.empty]);

const caption = ["{plaintiff|your name} v. {defendant|who you are suing}", "{plaintiff|your name} says {text|what happened}, this {day} day"];

describe("Fill-in fields", () => {
  it("fills a field typed over, and the fields for the same thing that matched it", () => {
    const before = state(caption);
    const [plaintiff] = fieldRuns(before.doc);
    const after = before.applyTransaction(before.tr.insertText("Eta", plaintiff.from, plaintiff.to)).state;
    expect(runs(after)).toEqual([
      ["Eta", false],
      ["who you are suing", true],
      ["Eta", false],
      ["what happened", true],
      ["day", true],
    ]);
    expect(emptyFields(after.doc.toJSON())).toEqual(["who you are suing", "what happened"]);
    expect(toBbCode(after.doc.toJSON(), TODAY)).toBe("Eta v. (who you are suing)\nEta says (what happened), this 2nd day");
  });

  it("leaves a matching field alone once it was changed on its own", () => {
    const filled = state(caption);
    const [first, , second] = fieldRuns(filled.doc);
    const apart = filled.apply(filled.tr.insertText("Zeta", second.from, second.to).insertText("Eta", first.from, first.to));
    const [plaintiff] = fieldRuns(apart.doc);
    const after = apart.applyTransaction(apart.tr.insertText("Theta", plaintiff.from, plaintiff.to)).state;
    expect(fieldRuns(after.doc).map((run) => run.text)).toEqual(["Theta", "who you are suing", "Zeta", "what happened", "day"]);
  });

  it("moves with Tab to the next field still to fill in, wrapping round, but every field in a template", () => {
    const before = state(caption);
    const [plaintiff] = fieldRuns(before.doc);
    const filled = before.applyTransaction(fillField(before, plaintiff, "Eta")).state;
    const from = (mode: EditorMode, backwards = false) => nextField(filled, mode, backwards)?.text;
    expect(from("draft")).toBe("who you are suing");
    expect(from("draft", true)).toBe("what happened");
    expect(from("template")).toBe("who you are suing");
    const last = fieldRuns(filled.doc).at(-1)!;
    const atEnd = filled.apply(filled.tr.setSelection(TextSelection.create(filled.doc, last.to)));
    expect(nextField(atEnd, "draft", false)?.text).toBe("who you are suing");
  });

  it("shows a field's label again when all of its text is deleted", () => {
    const before = state(caption);
    const [plaintiff] = fieldRuns(before.doc);
    const filled = before.apply(fillField(before, plaintiff, "Eta"));
    const [run] = fieldRuns(filled.doc);
    const selected = filled.apply(filled.tr.setSelection(TextSelection.create(filled.doc, run.from, run.to)));
    const cleared = selected.applyTransaction(clearField(selected, true)!).state;
    expect(runs(cleared).slice(0, 3)).toEqual([
      ["your name", true],
      ["who you are suing", true],
      ["your name", true],
    ]);
    expect(cleared.selection.from).toBe(run.from);
    expect(cleared.selection.to).toBe(run.from + "your name".length);
  });

  it("removes an empty field when it is deleted", () => {
    const before = state(caption);
    const [plaintiff] = fieldRuns(before.doc);
    const selected = before.apply(before.tr.setSelection(TextSelection.create(before.doc, plaintiff.from, plaintiff.to)));
    expect(clearField(selected, true)).toBeNull();
  });

  it("writes beside an empty field when typing at its edge", () => {
    const before = state(["{text|what happened}"]);
    const [run] = fieldRuns(before.doc);
    const after = before.apply(besideEmptyField(before, run.to, run.to, ".")!);
    expect(after.doc.textContent).toBe("what happened.");
    expect(runs(after)).toEqual([["what happened", true]]);
  });

  it("selects an empty field when it is clicked, but lets the keyboard stop at its edge", () => {
    const before = state(caption);
    const [, defendant] = fieldRuns(before.doc);
    const at = (pos: number, pointer: boolean) => {
      const tr = before.tr.setSelection(TextSelection.create(before.doc, pos));
      const { selection } = before.applyTransaction(pointer ? tr.setMeta("pointer", true) : tr).state;
      return [selection.from, selection.to];
    };
    expect(at(defendant.from, true)).toEqual([defendant.from, defendant.to]);
    expect(at(defendant.from + 2, false)).toEqual([defendant.from, defendant.to]);
    expect(at(defendant.from, false)).toEqual([defendant.from, defendant.from]);
  });

  it("copies a capitals field in capitals, keeping its text as typed", () => {
    const before = state(["MOTION TO {text^|DISMISS}, filed by {plaintiff|your name}"]);
    const [motion, plaintiff] = fieldRuns(before.doc);
    const after = before.applyTransaction(before.tr.insertText("Eta", plaintiff.from, plaintiff.to).insertText("compel", motion.from, motion.to)).state;
    expect(after.doc.textContent).toBe("MOTION TO compel, filed by Eta");
    expect(toBbCode(after.doc.toJSON(), TODAY)).toBe("MOTION TO COMPEL, filed by Eta");
  });

  it("keeps a template's field labelled with what the admin types in it", () => {
    const before = state(["{text|reason}"], "template");
    const [run] = fieldRuns(before.doc);
    const after = before.applyTransaction(before.tr.insertText("the grounds", run.from, run.to)).state;
    expect(fieldRuns(after.doc).map((item) => [item.text, item.mark.attrs.label, item.mark.attrs.empty])).toEqual([
      ["the grounds", "the grounds", true],
    ]);
  });
});
