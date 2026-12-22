import { expect, it } from "vitest";
import { describeThread } from "./describe";

it.each([
  [{ threadId: 6, nodeId: 55, prefix: "Government" }, "Constitution", false, []],
  [{ threadId: 118, nodeId: 19, prefix: null }, "Court Rules", false, []],
  [{ threadId: 10689, nodeId: 116, prefix: "Regulation" }, "Oakridge Building Regulations", false, []],
  [{ threadId: 1, nodeId: 37, prefix: "Repealed" }, "Archived legislation", true, []],
  [{ threadId: 1, nodeId: 37, prefix: "Redundant" }, "Archived legislation", true, ["Redundant"]],
  [{ threadId: 1, nodeId: 37, prefix: null }, "Archived legislation", true, ["Archived, legal status unconfirmed"]],
  [{ threadId: 1, nodeId: 2112, prefix: "Redundant" }, "Archived Executive Order", true, []],
  [{ threadId: 1, nodeId: 141, prefix: "Lawsuit: Adjourned" }, "Case", false, []],
])("describes %o", (thread, label, isArchived, notices) => {
  const info = describeThread(thread);
  expect(info.kindLabel).toBe(label);
  expect(info.isArchived).toBe(isArchived);
  expect(info.notices.map((notice) => notice.title)).toEqual(notices);
});
