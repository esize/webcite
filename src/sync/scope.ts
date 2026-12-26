import { ACT_OF_COUNCIL_LABEL, type AddedDocument, addedDocument } from "@/content/added";
import { TOWN_REFERENCES, TOWNS } from "@/content/towns";
import type { ForumThread } from "@/xenforo/schemas";

export type ForumKind =
  | "archive"
  | "court"
  | "executive_order"
  | "executive_order_archive"
  | "legislation"
  | "town";

export type SyncScope = {
  forums: ReadonlyMap<number, ForumKind>;
  /** Single approved threads and the forum each one must stay in. */
  threads: ReadonlyMap<number, number>;
};

export const APPROVED_SCOPE: SyncScope = {
  forums: new Map<number, ForumKind>([
    [36, "legislation"], // Acts of Congress
    [132, "legislation"], // Constitutional Law
    [2001, "legislation"], // Budgets
    [2002, "legislation"], // Property
    [2003, "legislation"], // Amendments
    [2004, "legislation"], // Economic and Business
    [2005, "legislation"], // Breach of Peace
    [2006, "legislation"], // Administrative
    [2007, "legislation"], // Miscellaneous
    [2008, "legislation"], // Resolutions
    [37, "archive"], // Congress Archive
    [79, "executive_order"], // Executive Orders
    [2112, "executive_order_archive"], // Executive Orders Archive
    [139, "court"], // District Court
    [140, "court"], // Supreme Court
    [141, "court"], // Federal Court
    [2059, "court"], // Supreme Court appeals
    [2060, "court"], // Federal Court appeals
    [2061, "court"], // Federal Court petitions
    [2063, "court"], // Federal Court archive
    [2064, "court"], // Supreme Court archive
    [2065, "court"], // District Court archive
    // Acts of Council of each town.
    ...Object.values(TOWNS).map(({ actsForum }): [number, ForumKind] => [actsForum, "town"]),
  ]),
  threads: new Map([
    [6, 55], // Constitution
    // Court guides, all in the Courts information forum.
    [118, 19], // Court Rules and Procedures
    [38598, 19], // Court Rules and Procedures [Deprecated], which older Cases follow
    [6629, 19], // Introduction to the Courts
    [384, 19], // Court Orders
    [8846, 19], // Objections
    [11455, 19], // Motions
    [21773, 19], // Templates
    [25629, 19], // Legal Research Guide
    [34202, 19], // Judicial Code of Ethics
    [19321, 19], // Public Defence Policy
    // Each town's charter or constitution, bylaws, bill format and standing rules.
    ...TOWN_REFERENCES.map(([threadId, { forum }]): [number, number] => [threadId, forum]),
  ]),
};

/** The scope with each Added Document the worker has read, kept to the forum it was first read in. */
export function withAddedDocuments(scope: SyncScope, documents: readonly AddedDocument[]): SyncScope {
  const threads = new Map(scope.threads);
  for (const { threadId, nodeId } of documents) if (nodeId !== null) threads.set(threadId, nodeId);
  return { forums: scope.forums, threads };
}

const EXCLUDED_PREFIX = /\b(pending|rejected|vetoed)\b/i;

const LABELLED_KINDS = new Set<ForumKind>([
  "archive",
  "executive_order",
  "executive_order_archive",
  "legislation",
  "town",
]);
const CONSTITUTION_THREAD = 6;
// Charters, constitutions and bylaws number their articles in ways the labels would misread, so only Acts and numbered references get labels.
const TOWN_ACT_THREADS = new Set(
  TOWN_REFERENCES.filter(([, { label, numbered }]) => numbered || label === ACT_OF_COUNCIL_LABEL).map(([threadId]) => threadId),
);

/** Section labels such as "§ 3(1)" only make sense for legislation. */
export function usesSectionLabels(
  scope: SyncScope,
  thread: Pick<ForumThread, "nodeId" | "threadId">,
): boolean {
  if (thread.threadId === CONSTITUTION_THREAD || TOWN_ACT_THREADS.has(thread.threadId)) return true;
  const added = addedDocument(thread.threadId);
  if (added?.town) return added.label === ACT_OF_COUNCIL_LABEL;
  if (added && added.forum === null) return false;
  const kind = scope.forums.get(added?.forum ?? thread.nodeId);
  return kind !== undefined && LABELLED_KINDS.has(kind);
}

export type ScopeResult = "excluded_prefix" | "included" | "outside";

export function checkScope(
  scope: SyncScope,
  thread: Pick<ForumThread, "nodeId" | "prefix" | "threadId">,
): ScopeResult {
  if (scope.threads.get(thread.threadId) === thread.nodeId) return "included";

  const kind = scope.forums.get(thread.nodeId);
  if (!kind) return "outside";

  if (kind !== "court" && EXCLUDED_PREFIX.test(thread.prefix ?? "")) {
    return "excluded_prefix";
  }
  // Town forums hold the odd unlabelled test post among their Acts of Council.
  if (kind === "town" && !thread.prefix?.trim()) return "excluded_prefix";
  return "included";
}
