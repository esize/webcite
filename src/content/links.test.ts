import { expect, it } from "vitest";
import { parseBbCode } from "@/bbcode/parse";
import { detectFilings } from "./filings";
import { linkFilings, quotedPosts } from "./links";

const JUDGE = 90;
const thread = (items: [number, number, string][]) => {
  const posts = items.map(([postId, authorId, message]) => ({ postId, authorId, authorName: `Person ${authorId}`, nodes: parseBbCode(message) }));
  const filings = detectFilings(posts, "case", new Set([JUDGE]));
  const side = (authorId: number) => (authorId === JUDGE ? "court" : authorId === 1 ? "plaintiff" : "defendant");
  return { posts: posts.map((post, index) => ({ ...post, side: side(items[index][1]) })), filings };
};

it("reads quoted post IDs", () => {
  expect(quotedPosts(parseBbCode('[QUOTE="Sample, post: 12, member: 3"]text[/QUOTE] reply'))).toEqual([12]);
});

it("links quoted replies, then the most recent open request that fits", () => {
  const { posts, filings } = thread([
    [1, 2, "MOTION TO DISMISS\nThe complaint fails to state a claim."],
    [2, 1, "OBJECTION - RELEVANCE\nThe sample exhibit is irrelevant."],
    [3, 1, "RESPONSE TO MOTION TO DISMISS\nThe claim is stated in part II."],
    [4, JUDGE, "Sustained."],
    [5, JUDGE, '[QUOTE="Person 2, post: 1, member: 2"]MOTION TO DISMISS[/QUOTE]\nThe motion is denied.'],
  ]);
  const links = linkFilings(posts, filings);
  expect([...links.answers]).toEqual([
    [3, 1],
    [4, 2],
    [5, 1],
  ]);
  expect(links.results.get(1)).toEqual({ result: "Denied", orderId: 5 });
  expect(links.results.get(2)).toEqual({ result: "Sustained", orderId: 4 });
});

it("leaves replies about other things unlinked", () => {
  const { posts, filings } = thread([
    [1, 2, "MOTION TO COMPEL\nPlease order the sample logs."],
    [2, JUDGE, "Extension granted."],
    [3, JUDGE, "I will be granting the request for more time to answer, as the sample party was away."],
  ]);
  expect(linkFilings(posts, filings).answers.size).toBe(0);
});

it("applies a plural ruling to every open objection", () => {
  const { posts, filings } = thread([
    [1, 2, "OBJECTION - HEARSAY\nThe witness repeats a rumour."],
    [2, 2, "OBJECTION - SPECULATION\nThe witness guesses."],
    [3, JUDGE, "The objections are overruled. The testimony stands."],
  ]);
  const { results } = linkFilings(posts, filings);
  expect([...results.keys()].sort()).toEqual([1, 2]);
  expect(results.get(1)?.result).toBe("Overruled");
});

it("lets admin Corrections relink or unlink a reply", () => {
  const { posts, filings } = thread([
    [1, 2, "MOTION TO STRIKE\nStrike the sample statement."],
    [2, 1, "OBJECTION - PERJURY\nThat is false."],
    [3, JUDGE, "Granted."],
  ]);
  expect(linkFilings(posts, filings).answers.get(3)).toBe(2);
  expect(linkFilings(posts, filings, new Map([[3, 1]])).results.get(1)?.result).toBe("Granted");
  expect(linkFilings(posts, filings, new Map([[3, null]])).answers.size).toBe(0);
});
