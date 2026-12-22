import { APPROVED_SCOPE, type ForumKind } from "@/sync/scope";
import { addedDocument, COURT_GUIDE_LABEL, listedNode } from "./added";
import { isTownKey, TOWN_REFERENCES, TOWNS, type TownKey, townOf } from "./towns";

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
  town: "Act of Council",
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
  ...Object.fromEntries(COURT_GUIDES.map((threadId) => [threadId, COURT_GUIDE_LABEL])),
  ...Object.fromEntries(TOWN_REFERENCES.map(([threadId, { town, label }]) => [threadId, `${TOWNS[town].name} ${label}`])),
};

const KNOWN_ARCHIVE_STATUS = /^(repealed|rescinded|redundant)$/i;

/** The label of a reference thread, such as "Constitution" or "Oakridge Bylaws". */
function singleLabel(threadId: number): string | undefined {
  const added = addedDocument(threadId);
  if (!added) return SINGLE_THREAD_LABELS[threadId];
  if (isTownKey(added.town)) return `${TOWNS[added.town].name} ${added.label ?? KIND_LABELS.town}`;
  return added.forum === null ? (added.label ?? COURT_GUIDE_LABEL) : undefined;
}

export function kindOf(thread: { threadId: number; nodeId: number }): ForumKind | "single" {
  const added = addedDocument(thread.threadId);
  if (added) return (added.forum !== null && APPROVED_SCOPE.forums.get(added.forum)) || "single";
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
      body: "This item is in a forum archive without a status WebCite recognizes.",
    });
  }
  if (kind === "archive" && /^redundant$/i.test(thread.prefix ?? "")) {
    notices.push({
      title: "Redundant",
      body: "The Legislative Standards Act §16(3) says redundant bills remain law until they are formally rescinded. WebCite does not decide whether this one is still in force.",
    });
  }

  const town = townOf(thread);
  return {
    kind,
    kindLabel: singleLabel(thread.threadId) ?? (kind === "town" && town ? `${TOWNS[town].name} ${KIND_LABELS.town}` : KIND_LABELS[kind]),
    town,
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
 * Whether an amendment bill can amend a document. A bill for Congress amends
 * an Act of Congress that is not archived; amendment bills and resolutions
 * are left out, as the Acts they change are amended instead. A town's bill
 * amends any of that town's documents, since some towns keep their laws in
 * their bylaws and constitution rather than in each Act.
 */
export function isAmendable(thread: { threadId: number; nodeId: number; prefix: string | null }, town: TownKey | null = null): boolean {
  if (town) return townOf(thread) === town;
  const node = listedNode(thread);
  return (
    kindOf(thread) === "legislation" &&
    // An Admin listed an Added Document as legislation, whatever its prefix says.
    (addedDocument(thread.threadId) !== null || /^act of congress$/i.test(thread.prefix ?? "")) &&
    node !== AMENDMENTS_FORUM &&
    node !== RESOLUTIONS_FORUM
  );
}
