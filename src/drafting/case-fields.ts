import { caseNumber } from "@/content/citations";
import { COURTS, describeThread } from "@/content/describe";
import { loadThread } from "@/content/documents";
import { describeCaseData, describePosts } from "@/content/history";
import type { CaseRole } from "@/content/people";
import { isCounselRole, roleSide } from "@/content/roles";
import { parseBbCode } from "@/bbcode/parse";
import { detectFacts } from "@/content/claims";
import { filingLabel } from "@/content/filings";
import type { CaseLists, FieldValues } from "./fields";

/** A filing a Draft responds to, quoted at its top. */
export type RespondingTo = { postId: number; postNumber: number; author: string; memberId: number; label: string; bbcode: string; excerpt: string };

export type CaseDetails = {
  threadId: number;
  title: string;
  nodeId: number;
  values: FieldValues;
  lists: CaseLists;
  respondingTo?: RespondingTo | null;
};

/** The parties on one side, by the names they use in filings. */
const names = (roles: CaseRole[], side: "plaintiff" | "defendant") =>
  roles
    .filter((item) => roleSide(item.role) === side && !isCounselRole(item.role))
    .map((item) => item.person?.legalName ?? item.name)
    .join(", ");

/** Fill-in values a Case provides: its court, number, name and parties. */
export function caseFieldValues(
  thread: { title: string; nodeId: number },
  roles: CaseRole[],
): FieldValues {
  const court = COURTS[thread.nodeId];
  const plaintiff = names(roles, "plaintiff");
  const defendant = names(roles, "defendant");
  return {
    court: court?.replace(/ Court$/, "").toUpperCase(),
    court_name: court,
    case_number: caseNumber(thread.title) ?? undefined,
    case_name: plaintiff && defendant ? `${plaintiff} v. ${defendant}` : thread.title.replace(/\s*\[\d{4}\].*$/, ""),
    plaintiff: plaintiff || undefined,
    defendant: defendant || undefined,
  };
}

/**
 * The Case a filing is drafted for, or null if the thread isn't a visible
 * Case. `respondTo` names a post in the Case that the filing answers.
 */
export async function loadCaseDetails(threadId: number, respondTo: number | null = null): Promise<CaseDetails | null> {
  const result = await loadThread(threadId);
  if (result.status !== "ok" || !describeThread(result.thread).isCourt) return null;
  const { summaries } = describePosts(result);
  const caseInfo = describeCaseData(result);
  const complaint = result.posts.find((post) => caseInfo.filings.get(post.postId)?.type === "complaint");
  const claims = caseInfo.claims;
  const answered = respondTo === null ? undefined : result.posts.find((post) => post.postId === respondTo);
  const answeredFiling = answered ? caseInfo.filings.get(answered.postId) : undefined;
  const respondingTo: RespondingTo | null = answered
    ? {
        postId: answered.postId,
        postNumber: answered.position + 1,
        author: answered.authorName,
        memberId: answered.authorId,
        label: answeredFiling ? filingLabel(answeredFiling) : `Post #${answered.position + 1}`,
        bbcode: answered.message,
        excerpt: summaries.find((summary) => summary.post.postId === answered.postId)?.excerpt ?? "",
      }
    : null;
  return {
    threadId,
    title: result.thread.title,
    nodeId: result.thread.nodeId,
    values: {
      ...caseFieldValues(result.thread, caseInfo.roles),
      filing: respondingTo && answeredFiling ? respondingTo.label.toUpperCase() : undefined,
    },
    respondingTo,
    lists: {
      facts: complaint ? detectFacts(parseBbCode(complaint.message)) : [],
      charges: claims?.kind === "charges" ? claims.claims.map((claim) => claim.text) : [],
    },
  };
}
