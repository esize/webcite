import { expect, it } from "vitest";
import { APPROVED_SCOPE, checkScope } from "./scope";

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
