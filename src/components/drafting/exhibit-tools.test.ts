import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { toBbCode } from "@/drafting/bbcode";
import { draftExtensions } from "@/drafting/extensions";
import { renumberExhibits } from "./exhibit-tools";

const schema = getSchema(draftExtensions());
const text = (value: string) => ({ type: "text", text: value });
const exhibit = (title: string, body: string) => ({ type: "exhibit", attrs: { title }, content: [{ type: "paragraph", content: [text(body)] }] });

function stateOf(...content: object[]) {
  return EditorState.create({ doc: schema.nodeFromJSON({ type: "doc", content }) });
}

describe("renumberExhibits", () => {
  it("numbers exhibits in order after the Case's, updating their mentions at once", () => {
    const state = stateOf(
      { type: "paragraph", content: [text("See P-007 and P-004, and the complaint's P-001.")] },
      exhibit("P-007: Chat log", "Log"),
      exhibit("P-004", "Ledger"),
    );
    const tr = renumberExhibits(state, { P: 3 })!;
    expect(toBbCode(tr.doc.toJSON())).toBe(
      'See P-004 and P-005, and the complaint\'s P-001.\n[SPOILER="P-004: Chat log"]Log[/SPOILER]\n[SPOILER="P-005"]Ledger[/SPOILER]',
    );
  });

  it("leaves exhibits already in order alone", () => {
    expect(renumberExhibits(stateOf(exhibit("D-001", "a"), exhibit("D-002", "b")), {})).toBeNull();
  });
});
