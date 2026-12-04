import type { ThreadCorrections } from "@/admin/corrections";
import type { PostSummary } from "./history";

const RULING = /\b(dismiss(ed|al)?|grant(ed)?|den(y|ied)|judg(e)?ment|order(ed)?|rul(e|ed|ing)|sustain(ed)?|overrul(e|ed)|adjourn(ed)?|verdict|sentenc(e|ed))\b/i;

/**
 * Posts by confirmed Judicial Officers that read like rulings but are not
 * Decisions. Shown to admins only, so they can confirm or ignore them.
 */
export function possibleDecisions(corrections: ThreadCorrections, summaries: PostSummary[], officerIds: Set<number>) {
  return new Set(
    summaries
      .filter(
        ({ post, isDecision, excerpt }) =>
          !isDecision &&
          officerIds.has(post.authorId) &&
          !corrections.decisions.has(post.postId) &&
          RULING.test(excerpt),
      )
      .map(({ post }) => post.postId),
  );
}
