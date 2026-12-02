import type { ForumThread } from "@/xenforo/schemas";

export type ForumKind =
  | "archive"
  | "court"
  | "executive_order"
  | "executive_order_archive"
  | "legislation";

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
  ]),
};

const EXCLUDED_PREFIX = /\b(pending|rejected|vetoed)\b/i;

const LABELLED_KINDS = new Set<ForumKind>([
  "archive",
  "executive_order",
  "executive_order_archive",
  "legislation",
]);
const CONSTITUTION_THREAD = 6;

/** Section labels such as "§ 3(1)" only make sense for legislation. */
export function usesSectionLabels(
  scope: SyncScope,
  thread: Pick<ForumThread, "nodeId" | "threadId">,
): boolean {
  if (thread.threadId === CONSTITUTION_THREAD) return true;
  const kind = scope.forums.get(thread.nodeId);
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
  return "included";
}
