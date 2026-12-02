import { APPROVED_SCOPE, type ForumKind } from "@/sync/scope";

const FORUM = "https://www.democracycraft.net";

/** Where Congress posts amendment bills, each in its own thread. */
export const AMENDMENTS_FORUM = 2003;
/** Where Congress posts resolutions, which are not Acts. */
export const RESOLUTIONS_FORUM = 2008;

export const KIND_LABELS: Record<ForumKind | "single", string> = {
  legislation: "Legislation",
  archive: "Archived legislation",
  executive_order: "Executive Order",
  executive_order_archive: "Archived Executive Order",
  court: "Case",
  single: "Reference",
};

export const COURTS: Record<number, string> = {
  139: "District Court",
  2065: "District Court",
  141: "Federal Court",
  2060: "Federal Court",
  2061: "Federal Court",
  2063: "Federal Court",
  140: "Supreme Court",
  2059: "Supreme Court",
  2064: "Supreme Court",
};

/** The forums legislation is posted in, by forum ID. */
export const LEGISLATION_FORUMS: Record<number, string> = {
  36: "Acts of Congress",
  132: "Constitutional Law",
  2001: "Budgets",
  2002: "Property",
  2003: "Amendments",
  2004: "Economic and Business",
  2005: "Breach of Peace",
  2006: "Administrative",
  2007: "Miscellaneous",
  2008: "Resolutions",
};

const COURT_GUIDES = [38598, 6629, 384, 8846, 11455, 21773, 25629, 34202, 19321];

const SINGLE_THREAD_LABELS: Record<number, string> = {
  6: "Constitution",
  118: "Court Rules",
  ...Object.fromEntries(COURT_GUIDES.map((threadId) => [threadId, "Court Guide"])),
};

const KNOWN_ARCHIVE_STATUS = /^(repealed|rescinded|redundant)$/i;

export function kindOf(thread: { threadId: number; nodeId: number }): ForumKind | "single" {
  if (APPROVED_SCOPE.threads.get(thread.threadId) === thread.nodeId) return "single";
  return APPROVED_SCOPE.forums.get(thread.nodeId) ?? "single";
}

export type ThreadNotice = { title: string; body: string };

/** Badges and notes that describe a document's forum status. */
export function describeThread(thread: { threadId: number; nodeId: number; prefix: string | null }) {
  const kind = kindOf(thread);
  const isArchived = kind === "archive" || kind === "executive_order_archive";
  const notices: ThreadNotice[] = [];

  if (isArchived && !KNOWN_ARCHIVE_STATUS.test(thread.prefix ?? "")) {
    notices.push({
      title: "Archived, legal status unconfirmed",
      body: "This item is in a forum archive without a status Webcite recognizes.",
    });
  }
  if (kind === "archive" && /^redundant$/i.test(thread.prefix ?? "")) {
    notices.push({
      title: "Redundant",
      body: "The Legislative Standards Act §16(3) says redundant bills remain law until they are formally rescinded. Webcite does not decide whether this one is still in force.",
    });
  }

  return {
    kind,
    kindLabel: SINGLE_THREAD_LABELS[thread.threadId] ?? KIND_LABELS[kind],
    court: COURTS[thread.nodeId] ?? null,
    isArchived,
    isCourt: kind === "court",
    notices,
  };
}

export const threadUrl = (threadId: number) => `${FORUM}/threads/${threadId}/`;
export const postUrl = (postId: number) => `${FORUM}/posts/${postId}/`;

export function formatTime(date: Date): string {
  return `${date.toLocaleString("en-US", {
    timeZone: "UTC",
    dateStyle: "medium",
    timeStyle: "short",
  })} UTC`;
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString("en-US", { timeZone: "UTC", dateStyle: "medium" });
}

/**
 * Whether an amendment bill can amend a document: an Act of Congress that
 * is not archived. Amendment bills and resolutions are left out, as the Acts
 * they change are amended instead.
 */
export function isAmendable(thread: { threadId: number; nodeId: number; prefix: string | null }): boolean {
  return (
    kindOf(thread) === "legislation" &&
    /^act of congress$/i.test(thread.prefix ?? "") &&
    thread.nodeId !== AMENDMENTS_FORUM &&
    thread.nodeId !== RESOLUTIONS_FORUM
  );
}
