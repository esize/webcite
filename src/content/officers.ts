import type { Officer, ThreadCorrections } from "@/admin/corrections";
import type { PostSummary } from "./history";

const RULING = /\b(dismiss(ed|al)?|grant(ed)?|den(y|ied)|judg(e)?ment|order(ed)?|rul(e|ed|ing)|sustain(ed)?|overrul(e|ed)|adjourn(ed)?|verdict|sentenc(e|ed))\b/i;

/** Confirmed officers, or people who posted verdicts as suggestions. */
export function officersFor(corrections: ThreadCorrections, summaries: PostSummary[]) {
  if (corrections.officers) return { officers: corrections.officers, isSuggested: false };
  const seen = new Map<number, Officer>();
  for (const { post, isDecision } of summaries) {
    if (isDecision && !seen.has(post.authorId)) {
      seen.set(post.authorId, { name: post.authorName, forumUserId: post.authorId || null });
    }
  }
  return { officers: [...seen.values()], isSuggested: true };
}

/**
 * Posts by confirmed officers that read like rulings but are not Decisions.
 * Shown to admins only, so they can confirm or ignore them.
 */
export function possibleDecisions(corrections: ThreadCorrections, summaries: PostSummary[]) {
  const ids = new Set((corrections.officers ?? []).map((officer) => officer.forumUserId).filter(Boolean));
  return new Set(
    summaries
      .filter(
        ({ post, isDecision, excerpt }) =>
          !isDecision &&
          ids.has(post.authorId) &&
          !corrections.decisions.has(post.postId) &&
          RULING.test(excerpt),
      )
      .map(({ post }) => post.postId),
  );
}

/** Everyone who posted in the thread, in order of their first post. */
export function postersIn(summaries: PostSummary[]): Officer[] {
  const seen = new Map<string, Officer>();
  for (const { post } of summaries) {
    const key = post.authorId ? `id:${post.authorId}` : `name:${post.authorName}`;
    if (!seen.has(key)) seen.set(key, { name: post.authorName, forumUserId: post.authorId || null });
  }
  return [...seen.values()];
}
