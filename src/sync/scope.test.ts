import { expect, it } from "vitest";
import { APPROVED_SCOPE, checkScope, usesSectionLabels } from "./scope";

it.each([
  [6, 55, null, "included"],
  [7, 55, null, "outside"],
  [6, 56, null, "outside"],
  [118, 19, null, "included"],
  [119, 19, null, "outside"],
  [1, 107, null, "outside"],
  [1, 108, null, "outside"],
  [1, 120, null, "outside"],
  [1, 36, "Act of Congress", "included"],
  [1, 36, "Bill: Pending", "excluded_prefix"],
  [1, 37, "Bill: Rejected", "excluded_prefix"],
  [1, 37, "Vetoed", "excluded_prefix"],
  [1, 37, "Rescinded", "included"],
  [1, 37, null, "included"],
  [1, 79, "Executive Order", "included"],
  [1, 79, "Vetoed", "excluded_prefix"],
  [1, 2112, "Repealed", "included"],
  [1, 2112, "Redundant", "included"],
  [1, 2112, "Vetoed", "excluded_prefix"],
  [1, 140, "Lawsuit: Pending", "included"],
])("thread %i in forum %i with prefix %s is %s", (threadId, nodeId, prefix, result) => {
  expect(checkScope(APPROVED_SCOPE, { threadId, nodeId, prefix })).toBe(result);
});

it.each([
  [46832, 2072, "Act of Council", "included"],
  [44576, 2200, null, "excluded_prefix"],
  [1, 2123, "Bill: Pending", "excluded_prefix"],
  [42756, 113, null, "included"],
  [42756, 114, null, "outside"],
  [43049, 2049, "Act of Council", "included"],
  [43050, 2049, "Act of Council", "outside"],
  [10689, 116, "Regulation", "included"],
  [10689, 155, "Regulation", "outside"],
])("town thread %i in forum %i with prefix %s is %s", (threadId, nodeId, prefix, result) => {
  expect(checkScope(APPROVED_SCOPE, { threadId, nodeId, prefix })).toBe(result);
});

it("labels sections in town Acts and numbered references, but not in town constitutions or bylaws", () => {
  expect(usesSectionLabels(APPROVED_SCOPE, { threadId: 46832, nodeId: 2072 })).toBe(true);
  expect(usesSectionLabels(APPROVED_SCOPE, { threadId: 43049, nodeId: 2049 })).toBe(true);
  expect(usesSectionLabels(APPROVED_SCOPE, { threadId: 8800, nodeId: 116 })).toBe(false);
  expect(usesSectionLabels(APPROVED_SCOPE, { threadId: 10689, nodeId: 116 })).toBe(true);
  expect(usesSectionLabels(APPROVED_SCOPE, { threadId: 118, nodeId: 19 })).toBe(false);
});
