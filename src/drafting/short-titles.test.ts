import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { expect, it } from "vitest";
import { detectShortTitles, formatShortTitles } from "@/content/short-titles";
import { toBbCode } from "./bbcode";
import { draftExtensions } from "./extensions";
import { findShortTitleClause, setShortTitles } from "./short-titles";
import { buildTemplate } from "./template-builder";

const schema = getSchema(draftExtensions());
const state = (lines: string[]) => EditorState.create({ doc: schema.nodeFromJSON(buildTemplate(null, lines)) });
const bill = ["[SECTION] Short Title and Enactment", "(1) This Act may be cited as the '{text|Short Title Act}'.", "(2) This Act shall be enacted immediately."];

it("lists Short Titles as a bill writes them", () => {
  expect(formatShortTitles(["Sample Act"])).toBe("the 'Sample Act'");
  expect(formatShortTitles(["Sample Act", "SA"])).toBe("the 'Sample Act' or the 'SA'");
  expect(formatShortTitles(["Sample Act", "SA", "Sample Law"])).toBe("the 'Sample Act', the 'SA' or the 'Sample Law'");
});

it("fills the template's line, replacing its empty field, and reads back the same names", () => {
  const before = state(bill);
  expect(findShortTitleClause(before.doc)?.names).toEqual([]);
  const after = before.apply(setShortTitles(before, ["Redmont Corporate Entities Act", "RCEA"], "bill"));
  const bbcode = toBbCode(after.doc.toJSON());
  expect(bbcode).toContain("(1) This Act may be cited as the 'Redmont Corporate Entities Act' or the 'RCEA'.\n");
  expect(bbcode).toContain("(2) This Act shall be enacted immediately.");
  expect(findShortTitleClause(after.doc)?.names).toEqual(["Redmont Corporate Entities Act", "RCEA"]);
  expect(detectShortTitles(bbcode.split("\n"))).toEqual(["Redmont Corporate Entities Act", "RCEA"]);
});

it("replaces names already written", () => {
  const before = state(["This Act may be cited as the 'Old Act' or the 'OA'."]);
  const after = before.apply(setShortTitles(before, ["New Act"], "bill"));
  expect(after.doc.textContent).toBe("This Act may be cited as the 'New Act'.");
});

it("adds the line at the cursor when the Draft has none", () => {
  const before = state(["Reasons."]);
  const after = before.apply(setShortTitles(before, ["Sample Resolution", "SR"], "resolution"));
  expect(after.doc.textContent).toContain("This Resolution may be cited as the 'Sample Resolution' or the 'SR'.");
});
