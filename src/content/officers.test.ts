import { expect, it } from "vitest";
import type { ThreadCorrections } from "@/admin/corrections";
import type { PostSummary } from "./history";
import { possibleDecisions } from "./officers";

const summary = (postId: number, authorId: number, isDecision: boolean, excerpt: string) =>
  ({ post: { postId, authorId, authorName: `Person ${authorId}` }, cards: [], isDecision, excerpt }) as unknown as PostSummary;
const corrections = (): ThreadCorrections => ({
  decisions: new Map(),
  postRoles: new Map(),
  filingTypes: new Map(),
  answers: new Map(),
  history: [],
});

const summaries = [
  summary(1, 10, false, "I file this case."),
  summary(2, 20, true, "Verdict for the plaintiff."),
  summary(3, 20, false, "The motion is denied."),
  summary(4, 20, false, "Thanks, everyone."),
  summary(5, 30, false, "The motion is granted."),
];

it("flags rulings by confirmed officers only", () => {
  expect([...possibleDecisions(corrections(), summaries, new Set())]).toEqual([]);
  const confirmed = corrections();
  expect([...possibleDecisions(confirmed, summaries, new Set([20]))]).toEqual([3]);
  confirmed.decisions.set(3, false);
  expect([...possibleDecisions(confirmed, summaries, new Set([20]))]).toEqual([]);
});
