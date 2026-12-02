import { expect, it } from "vitest";
import { buildChunks, sectionOf } from "./chunks";

const passage = (passageId: number, label: string | null, text: string, postId = 1) => ({ postId, passageId, label, text });

it("groups passages by section, starting each with the title and label", () => {
  const chunks = buildChunks("Sample Harbour Act", [
    passage(1, "Part I", "PART I"),
    passage(2, "Part I § 2", "2 - Harbour Rules"),
    passage(3, "Part I § 2(1)", "(1) A boat must not anchor overnight."),
    passage(4, "Part I § 3", "3 - Fees"),
  ]);
  expect(chunks.map((chunk) => [chunk.passageId, chunk.section, chunk.body])).toEqual([
    [1, "Part I", "Sample Harbour Act\nPart I\nPART I"],
    [2, "Part I § 2", "Sample Harbour Act\nPart I § 2\n2 - Harbour Rules\n(1) A boat must not anchor overnight."],
    [4, "Part I § 3", "Sample Harbour Act\nPart I § 3\n3 - Fees"],
  ]);
  expect(new Set(chunks.map((chunk) => chunk.bodyHash)).size).toBe(3);
});

it("splits long or unlabeled text into pieces, never across posts", () => {
  const long = "word ".repeat(300).trim();
  const chunks = buildChunks("Sample Decision", [passage(1, null, long), passage(2, null, long), passage(3, null, "Ruling.", 2)]);
  expect(chunks.map((chunk) => [chunk.postId, chunk.passageId])).toEqual([
    [1, 1],
    [1, 2],
    [2, 3],
  ]);
  expect(sectionOf("Part II § 3(1)(a)")).toBe("Part II § 3");
});
