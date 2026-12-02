import { type BbNode, plainText } from "@/bbcode/parse";
import type { Filing, Result } from "./filings";
import { MOTIONS, OBJECTIONS, resultOf } from "./filings";

/** Motions and objections ask the court for something, so responses and Orders answer them. */
export const isRequest = (filing: Filing) => filing.type === "motion" || filing.type === "objection";
const isReply = (filing: Filing) => filing.type === "response" || resultOf(filing) !== null;

export type LinkPost = { postId: number; nodes: BbNode[]; side: string | null };

export type CaseLinks = {
  /** The motion or objection each response or Order answers. */
  answers: Map<number, number>;
  /** Each motion or objection's latest Result, and the Order that gave it. */
  results: Map<number, { result: Result; orderId: number }>;
};

/** Post IDs this post quotes, from XenForo quotes such as [QUOTE="Name, post: 123, member: 4"]. */
export function quotedPosts(nodes: BbNode[]): number[] {
  return nodes.flatMap((node) => {
    if (node.type !== "tag") return [];
    const quoted = node.name === "quote" ? /\bpost:\s*(\d+)/i.exec(node.option ?? "")?.[1] : undefined;
    return [...(quoted ? [Number(quoted)] : []), ...quotedPosts(node.children)];
  });
}

const PLURAL_OBJECTIONS = /\b(all (of )?the|both|the) objections\b/i;
const simple = (text: string) => text.toLowerCase().replace(/judgment/g, "judgement");
const REQUEST_WORDS = new RegExp(
  `\\b(motion|objection|injunction|${[...MOTIONS, ...OBJECTIONS].map((name) => simple(name).replace(/[^a-z ]/g, "")).join("|")})`,
  "i",
);

/**
 * Picks the request a reply answers from its wording: the kind it names,
 * such as "the objection" or "motion to strike", and the other side's
 * requests for a party's response. Bare replies such as "Granted." take the
 * most recent. Replies about other things, such as extensions, link to nothing.
 */
function bestMatch(
  candidates: number[],
  filings: Map<number, Filing>,
  text: string,
  side: string | null,
  sides: Map<number, string | null>,
): number | null {
  const lower = simple(text);
  const isBare = lower.trim().length <= 40 && !/\b(extension|extend|continuance|recess|deadline|hours?|days?)\b/.test(lower);
  if (!isBare && !REQUEST_WORDS.test(lower)) return null;

  const wording = (postId: number) => {
    const filing = filings.get(postId)!;
    const detail = filing.detail ? simple(filing.detail).replace(/^(motion (to|for) |objection: )/, "") : "";
    return (lower.includes(filing.type) ? 2 : 0) + (detail && lower.includes(detail) ? 3 : 0);
  };
  // A party responds to the other side's request.
  const sideFits = (postId: number) => {
    const requestSide = sides.get(postId);
    return side && requestSide && (side === "court" || side !== requestSide) ? 1 : 0;
  };
  // Latest first, so ties go to the most recent request.
  const ranked = candidates.toReversed();
  const best = ranked.reduce((top, postId) =>
    wording(postId) + sideFits(postId) > wording(top) + sideFits(top) ? postId : top,
  );
  return isBare || wording(best) > 0 ? best : null;
}

/**
 * Links each response and each Order with a Result to the motion or
 * objection it answers: the one it quotes, else the most recent open one
 * that fits. Admin Corrections in `corrected` take priority; null means
 * the post answers nothing.
 */
export function linkFilings(
  posts: LinkPost[],
  filings: Map<number, Filing>,
  corrected: Map<number, number | null> = new Map(),
): CaseLinks {
  const answers = new Map<number, number>();
  const results = new Map<number, { result: Result; orderId: number }>();
  const sides = new Map(posts.map((post) => [post.postId, post.side]));
  const requests: number[] = [];
  const open: number[] = [];

  for (const post of posts) {
    const filing = filings.get(post.postId)!;
    if (isRequest(filing)) {
      requests.push(post.postId);
      open.push(post.postId);
      continue;
    }

    let target: number | null | undefined;
    if (corrected.has(post.postId)) {
      const chosen = corrected.get(post.postId)!;
      target = chosen !== null && requests.includes(chosen) ? chosen : null;
    } else if (isReply(filing)) {
      const quoted = quotedPosts(post.nodes).filter((postId) => requests.includes(postId));
      const pool = open.length ? open : requests;
      target = quoted.at(-1) ?? (pool.length ? bestMatch(pool, filings, plainText(post.nodes).slice(0, 400), post.side, sides) : null);
    }
    if (target === null || target === undefined) continue;

    answers.set(post.postId, target);
    const result = resultOf(filing);
    if (!result) continue;
    // "The objections are overruled" decides every open objection, not just one.
    const decided = !corrected.has(post.postId) && PLURAL_OBJECTIONS.test(plainText(post.nodes).slice(0, 400))
      ? open.filter((postId) => filings.get(postId)!.type === "objection")
      : [target];
    for (const postId of new Set([target, ...decided])) {
      results.set(postId, { result, orderId: post.postId });
      const index = open.indexOf(postId);
      if (index !== -1) open.splice(index, 1);
    }
  }
  return { answers, results };
}
