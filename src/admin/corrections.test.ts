import { expect, it } from "vitest";
import { applyCorrections, type CorrectionRow } from "./corrections";

let id = 0;
const row = (field: CorrectionRow["field"], value: unknown, extra: Partial<CorrectionRow> = {}): CorrectionRow => ({
  correctionId: ++id,
  threadId: 1,
  postId: null,
  field,
  value,
  createdByDiscordId: "1",
  createdByName: "Admin",
  createdAt: new Date(id * 1000),
  revertedAt: null,
  revertedByDiscordId: null,
  ...extra,
});

it("uses the latest Correction for each field and ignores reverted ones", () => {
  const result = applyCorrections([
    row("title", { title: "First", forumTitle: "Forum" }),
    row("title", { title: "Second", forumTitle: "Forum" }),
    row("title", { title: "Undone", forumTitle: "Forum" }, { revertedAt: new Date() }),
    row("decision", { isDecision: true }, { postId: 10 }),
    row("decision", { isDecision: false }, { postId: 10 }),
    row("decision", { isDecision: true }, { postId: 11 }),
    row("post_role", { role: "act_text" }, { postId: 12 }),
    row("roles", { roles: [{ personId: 5, role: "judge" }, { name: "Sample Person", role: "plaintiff" }] }),
    row("roles", { roles: [{ personId: 5, role: "chief" }] }),
  ]);
  expect(result.title?.title).toBe("Second");
  expect([...result.decisions]).toEqual([
    [10, false],
    [11, true],
  ]);
  expect(result.postRoles.get(12)).toBe("act_text");
  // A Role that isn't on the list makes the Correction invalid, so the earlier one stays.
  expect(result.roles).toEqual([{ personId: 5, role: "judge" }, { name: "Sample Person", role: "plaintiff" }]);
});

it("ignores invalid values and treats an empty status as the forum's", () => {
  const result = applyCorrections([
    row("title", { title: "" , forumTitle: "x" }),
    row("decision", { isDecision: "yes" }, { postId: 1 }),
    row("status", { status: "Overturned" }),
    row("status", { status: "" }),
  ]);
  expect(result.title).toBeUndefined();
  expect(result.decisions.size).toBe(0);
  expect(result.status).toBeUndefined();
});

it("keeps an empty Short Titles list, so it can remove the detected ones", () => {
  expect(applyCorrections([row("short_titles", { titles: ["RCEA"] }), row("short_titles", { titles: [] })]).shortTitles).toEqual([]);
  expect(applyCorrections([]).shortTitles).toBeUndefined();
});
