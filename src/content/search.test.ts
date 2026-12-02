import { expect, it } from "vitest";
import { mergeByRank } from "./search";

it("merges keyword and meaning results by rank, keeping keyword results for documents in both", () => {
  const row = (thread_id: number, kind: string) => ({ thread_id, kind });
  const merged = mergeByRank([row(1, "passage"), row(2, "passage"), row(3, "passage")], [row(4, "meaning"), row(2, "meaning")]);
  expect(merged.map((item) => [item.thread_id, item.kind])).toEqual([
    [2, "passage"],
    [1, "passage"],
    [4, "meaning"],
    [3, "passage"],
  ]);
});
