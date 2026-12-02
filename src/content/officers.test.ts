import { expect, it } from "vitest";
import type { ThreadCorrections } from "@/admin/corrections";
import type { PostSummary } from "./history";
import { officersFor, possibleDecisions, postersIn } from "./officers";

const summary = (postId: number, authorId: number, isDecision: boolean, excerpt: string) =>
  ({ post: { postId, authorId, authorName: `Person ${authorId}` }, cards: [], isDecision, excerpt }) as unknown as PostSummary;
const corrections = (extra: Partial<ThreadCorrections> = {}): ThreadCorrections => ({
  decisions: new Map(),
  postRoles: new Map(),
  filingTypes: new Map(),
  answers: new Map(),
  history: [],
  ...extra,
});

const summaries = [
  summary(1, 10, false, "I file this case."),
  summary(2, 20, true, "Verdict for the plaintiff."),
  summary(3, 20, false, "The motion is denied."),
  summary(4, 20, false, "Thanks, everyone."),
  summary(5, 30, false, "The motion is granted."),
];

it("suggests verdict authors until officers are confirmed", () => {
  expect(officersFor(corrections(), summaries)).toEqual({
    officers: [{ name: "Person 20", forumUserId: 20 }],
    isSuggested: true,
  });
  const confirmed = [{ name: "Judge", forumUserId: 30 }];
  expect(officersFor(corrections({ officers: confirmed }), summaries)).toEqual({ officers: confirmed, isSuggested: false });
});

it("flags rulings by confirmed officers only", () => {
  expect([...possibleDecisions(corrections(), summaries)]).toEqual([]);
  const confirmed = corrections({ officers: [{ name: "Judge", forumUserId: 20 }] });
  expect([...possibleDecisions(confirmed, summaries)]).toEqual([3]);
  confirmed.decisions.set(3, false);
  expect([...possibleDecisions(confirmed, summaries)]).toEqual([]);
});

it("lists each poster once, in order of their first post", () => {
  expect(postersIn(summaries)).toEqual([
    { name: "Person 10", forumUserId: 10 },
    { name: "Person 20", forumUserId: 20 },
    { name: "Person 30", forumUserId: 30 },
  ]);
});
