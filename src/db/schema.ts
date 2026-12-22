import { indexing } from "@paradedb/drizzle-paradedb";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  bytea,
  index,
  integer,
  jsonb,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const time = () => timestamp({ withTimezone: true });

const removalColumns = () => ({
  hiddenAt: time(),
  removalConfirmedAt: time(),
});

export const threads = snakeCase.table("threads", {
  threadId: integer().primaryKey(),
  nodeId: integer().notNull(),
  title: text().notNull(),
  prefix: text(),
  authorId: integer().notNull(),
  authorName: text().notNull(),
  postedAt: time().notNull(),
  lastPostAt: time().notNull(),
  lastPostId: integer().notNull(),
  firstPostId: integer().notNull(),
  replyCount: integer().notNull(),
  needsScopeReview: boolean().notNull().default(false),
  checkedAt: time().notNull(),
  ...removalColumns(),
});

export const posts = snakeCase.table(
  "posts",
  {
    postId: integer().primaryKey(),
    threadId: integer()
      .notNull()
      .references(() => threads.threadId, { onDelete: "cascade" }),
    position: integer().notNull(),
    authorId: integer().notNull(),
    authorName: text().notNull(),
    postedAt: time().notNull(),
    editedAt: time(),
    checkedAt: time().notNull(),
    ...removalColumns(),
  },
  (table) => [index().on(table.threadId, table.position)],
);

export const postVersions = snakeCase.table(
  "post_versions",
  {
    versionId: integer().primaryKey().generatedAlwaysAsIdentity(),
    postId: integer()
      .notNull()
      .references(() => posts.postId, { onDelete: "cascade" }),
    message: text().notNull(),
    firstSeenAt: time().notNull(),
    lastSeenAt: time().notNull(),
  },
  (table) => [index().on(table.postId, table.versionId)],
);

/** Passages keep their IDs, so citation links always point to the same text. */
export const passages = snakeCase.table(
  "passages",
  {
    passageId: integer().primaryKey().generatedAlwaysAsIdentity(),
    versionId: integer()
      .notNull()
      .references(() => postVersions.versionId, { onDelete: "cascade" }),
    ordinal: integer().notNull(),
    label: text(),
    textHash: text().notNull(),
  },
  (table) => [uniqueIndex().on(table.versionId, table.ordinal)],
);

export const attachments = snakeCase.table(
  "attachments",
  {
    attachmentId: integer().primaryKey(),
    postId: integer()
      .notNull()
      .references(() => posts.postId, { onDelete: "cascade" }),
    filename: text().notNull(),
    fileSize: integer().notNull(),
    fileStatus: text({
      enum: ["pending", "stored", "too_large", "unavailable"],
    })
      .notNull()
      .default("pending"),
    ...removalColumns(),
  },
  (table) => [index().on(table.postId)],
);

/**
 * The latest visible text of each thread, one entry per title or passage.
 * Primary entries are searched by default: legislation text, Executive
 * Orders, Court Rules and Decisions. Other posts are searched on request.
 */
export const searchEntries = snakeCase.table(
  "search_entries",
  {
    entryId: integer().primaryKey().generatedAlwaysAsIdentity(),
    threadId: integer()
      .notNull()
      .references(() => threads.threadId, { onDelete: "cascade" }),
    postId: integer(),
    passageId: integer(),
    kind: text({ enum: ["passage", "title"] }).notNull(),
    isPrimary: boolean().notNull(),
    text: text().notNull(),
  },
  (table) => [
    index().on(table.threadId),
    indexing.paradedbIndex("search_entries_text_idx").on(table.entryId, table.text),
  ],
);

/**
 * Each Case's type as shown, rebuilt with its search entries, so search can
 * filter by it. Case pages work it out again from the posts.
 */
export const caseDetails = snakeCase.table("case_details", {
  threadId: integer()
    .primaryKey()
    .references(() => threads.threadId, { onDelete: "cascade" }),
  caseType: text().notNull(),
  outcome: text().notNull().default("pending"),
  filedAt: time(),
  decidedAt: time(),
  /** For an appeal, the Case it challenges, by link or by case number. */
  appealOfThreadId: integer(),
  appealOfPostId: integer(),
  appealOfCaseNumber: text(),
});

/**
 * What each Case filing, or each document's own text, cites: forum threads or
 * posts it links to, and case numbers it names. Rebuilt with its search
 * entries; the data for the Citator.
 */
export const filingCitations = snakeCase.table(
  "filing_citations",
  {
    citationId: integer().primaryKey().generatedAlwaysAsIdentity(),
    threadId: integer()
      .notNull()
      .references(() => threads.threadId, { onDelete: "cascade" }),
    postId: integer()
      .notNull()
      .references(() => posts.postId, { onDelete: "cascade" }),
    citedThreadId: integer(),
    citedPostId: integer(),
    caseNumber: text(),
  },
  (table) => [index().on(table.threadId), index().on(table.citedThreadId), index().on(table.citedPostId), index().on(table.caseNumber)],
);

/** Each Case post's filing type and side as shown, rebuilt with its search entries. */
export const filings = snakeCase.table(
  "filings",
  {
    postId: integer()
      .primaryKey()
      .references(() => posts.postId, { onDelete: "cascade" }),
    threadId: integer()
      .notNull()
      .references(() => threads.threadId, { onDelete: "cascade" }),
    type: text().notNull(),
    detail: text(),
    side: text(),
    /** The motion or objection this post answers. */
    answersPostId: integer(),
    /** For a motion or objection, the Result of the latest Order on it. */
    result: text(),
  },
  (table) => [index().on(table.threadId), index().on(table.type)],
);

/** Keeps only IDs, so old links can show a removal notice. */
export const removedItems = snakeCase.table(
  "removed_items",
  {
    kind: text({ enum: ["attachment", "post", "thread"] }).notNull(),
    itemId: integer().notNull(),
    deletedAt: time().notNull(),
  },
  (table) => [primaryKey({ columns: [table.kind, table.itemId] })],
);

export const syncRuns = snakeCase.table(
  "sync_runs",
  {
    runId: integer().primaryKey().generatedAlwaysAsIdentity(),
    kind: text({ enum: ["full", "recent", "selected"] }).notNull(),
    status: text({ enum: ["completed", "running", "stopped"] }).notNull(),
    stopReason: text(),
    startedAt: time().notNull(),
    finishedAt: time(),
  },
  (table) => [index().on(table.kind, table.runId)],
);

// ---- Login (Better Auth) ----
// Sessions keep no IP address or browser details, and Discord tokens are encrypted.

export const authUsers = snakeCase.table("auth_user", {
  id: text().primaryKey(),
  name: text().notNull(),
  /** A placeholder that cannot receive mail. WebCite never asks for email. */
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  createdAt: time().notNull(),
  updatedAt: time().notNull(),
});

export const authSessions = snakeCase.table(
  "auth_session",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    token: text().notNull().unique(),
    expiresAt: time().notNull(),
    ipAddress: text(),
    userAgent: text(),
    createdAt: time().notNull(),
    updatedAt: time().notNull(),
  },
  (table) => [index().on(table.userId)],
);

export const authAccounts = snakeCase.table(
  "auth_account",
  {
    id: text().primaryKey(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: text()
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: time(),
    refreshTokenExpiresAt: time(),
    scope: text(),
    password: text(),
    createdAt: time().notNull(),
    updatedAt: time().notNull(),
  },
  (table) => [index().on(table.userId)],
);

export const authVerifications = snakeCase.table(
  "auth_verification",
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: time().notNull(),
    createdAt: time().notNull(),
    updatedAt: time().notNull(),
  },
  (table) => [index().on(table.identifier)],
);

/** The latest Discord role check for each Discord user. */
export const memberAccess = snakeCase.table("member_access", {
  discordId: text().primaryKey(),
  isReader: boolean().notNull(),
  isAdmin: boolean().notNull(),
  mfaEnabled: boolean().notNull(),
  checkedAt: time().notNull(),
});

// ---- Admin Corrections ----

/**
 * A change an admin made to how WebCite describes forum content. Forum text
 * is never edited. The latest Correction for a field wins, and undo marks a
 * Correction as reverted instead of deleting it, so the history stays.
 */
export const corrections = snakeCase.table(
  "corrections",
  {
    correctionId: integer().primaryKey().generatedAlwaysAsIdentity(),
    threadId: integer()
      .notNull()
      .references(() => threads.threadId, { onDelete: "cascade" }),
    postId: integer().references(() => posts.postId, { onDelete: "cascade" }),
    field: text({ enum: ["title", "status", "roles", "case_type", "filing_type", "answers", "outcome", "appeal_of", "decision", "post_role", "amends", "short_titles"] }).notNull(),
    value: jsonb().notNull(),
    createdByDiscordId: text().notNull(),
    createdByName: text().notNull(),
    createdAt: time().notNull(),
    revertedAt: time(),
    revertedByDiscordId: text(),
  },
  (table) => [index().on(table.threadId)],
);

/**
 * A forum thread outside the forums WebCite reads, which an Admin added and
 * listed with a Town, in a legislation or Executive Order forum, or as a
 * court guide when it has neither.
 */
export const addedDocuments = snakeCase.table("added_documents", {
  threadId: integer().primaryKey(),
  /** The forum it must stay in, set by the worker when it first reads the thread. */
  nodeId: integer(),
  /** When the forum last failed to return the thread. */
  unavailableAt: time(),
  town: text(),
  /** The forum it is listed in, as if it were posted there. */
  forum: integer(),
  /** What it is called after the Town's name, such as "Building Regulations", or a court guide's label. */
  label: text(),
  addedByDiscordId: text().notNull(),
  addedByName: text().notNull(),
  createdAt: time().notNull(),
});

/** A run-once job the worker did after the release that added it, such as rebuilding search. */
export const deployTasks = snakeCase.table("deploy_tasks", {
  name: text().primaryKey(),
  finishedAt: time().notNull(),
});

// ---- People ----

/**
 * A legal entity that can hold Roles in Cases: an individual or an
 * organization. Never deleted; a merged Person points to the one it was
 * merged into, so old Corrections and links still resolve.
 */
export const people = snakeCase.table("people", {
  personId: integer().primaryKey().generatedAlwaysAsIdentity(),
  kind: text({ enum: ["individual", "organization"] }).notNull(),
  displayName: text().notNull(),
  mergedIntoId: integer().references((): AnyPgColumn => people.personId),
  /** Set when this name stood for several Persons at once, such as two parties on one caption line. */
  splitIntoIds: integer().array(),
  createdAt: time().notNull(),
});

/**
 * A name a Person goes by on one platform. Forum Aliases come from posts and
 * carry the forum user ID; every name seen for one forum user ID belongs to
 * the same Person.
 */
export const personAliases = snakeCase.table(
  "person_aliases",
  {
    aliasId: integer().primaryKey().generatedAlwaysAsIdentity(),
    personId: integer()
      .notNull()
      .references(() => people.personId),
    platform: text({ enum: ["forum", "discord", "in_game", "legal", "other"] }).notNull(),
    name: text().notNull(),
    forumUserId: integer(),
  },
  (table) => [
    index().on(table.personId),
    index("person_aliases_lower_name_index").on(sql`lower(${table.name})`),
    uniqueIndex("person_aliases_forum_name_index").on(table.forumUserId, table.name).where(sql`${table.forumUserId} is not null`),
  ],
);

/**
 * Who holds which Role in each Case, as shown, rebuilt with its search
 * entries, so a Person's page can list their Cases. Unlinked names have no
 * Person.
 */
export const caseRoles = snakeCase.table(
  "case_roles",
  {
    caseRoleId: integer().primaryKey().generatedAlwaysAsIdentity(),
    threadId: integer()
      .notNull()
      .references(() => threads.threadId, { onDelete: "cascade" }),
    personId: integer().references(() => people.personId),
    name: text().notNull(),
    role: text().notNull(),
  },
  (table) => [index().on(table.threadId), index().on(table.personId), index("case_roles_lower_name_index").on(sql`lower(${table.name})`)],
);

/** What admins changed about people and Aliases, and who changed it. */
export const personChanges = snakeCase.table(
  "person_changes",
  {
    changeId: integer().primaryKey().generatedAlwaysAsIdentity(),
    personId: integer()
      .notNull()
      .references(() => people.personId),
    action: text({ enum: ["create", "rename", "set_kind", "add_alias", "remove_alias", "move_alias", "merge", "split", "unsplit"] }).notNull(),
    detail: jsonb().notNull(),
    createdByDiscordId: text().notNull(),
    createdByName: text().notNull(),
    createdAt: time().notNull(),
  },
  (table) => [index().on(table.personId)],
);

// ---- Reader content ----
// Private to each Reader. Deleted with their login records 30 days after they
// lose access, and with the thread when its removal is confirmed (ADR 0005).

const readerId = () =>
  text()
    .notNull()
    .references(() => authUsers.id, { onDelete: "cascade" });

const savedThreadId = () =>
  integer()
    .notNull()
    .references(() => threads.threadId, { onDelete: "cascade" });

export const readerSettings = snakeCase.table("reader_settings", {
  userId: text()
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  /** The Reader's in-game name, used to fill in filings. */
  filingName: text(),
  updatedAt: time().notNull(),
});

export const bookmarks = snakeCase.table(
  "bookmarks",
  {
    userId: readerId(),
    threadId: savedThreadId(),
    note: text().notNull().default(""),
    savedAt: time().notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.threadId] })],
);

export const savedCitations = snakeCase.table(
  "saved_citations",
  {
    savedCitationId: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: readerId(),
    threadId: savedThreadId(),
    /** The citation as formatted when saved: `{ bbcode, plain, markdown }`. */
    citation: jsonb().notNull(),
    /** Reopens the passage and version that was cited. */
    href: text().notNull(),
    note: text().notNull().default(""),
    savedAt: time().notNull(),
  },
  (table) => [index().on(table.userId, table.savedAt)],
);

/**
 * A Reader's own filing or bill in progress. Its editors change a shared Yjs
 * document live through the collab server, which keeps `ydoc` and writes the
 * title and the editor's JSON from it for everything else to read. The JSON is
 * turned into BBCode only when copied.
 */
export const drafts = snakeCase.table(
  "drafts",
  {
    draftId: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: readerId(),
    title: text().notNull(),
    content: jsonb().notNull(),
    /** A Filing type or kind of legislation, from the template it started from. */
    kind: text(),
    templateId: integer().references(() => templates.templateId, { onDelete: "set null" }),
    /** The Case this filing is for, when started from a Case page. */
    caseThreadId: integer().references(() => threads.threadId, { onDelete: "set null" }),
    /** The shared document, which the collab server keeps. */
    ydoc: bytea().notNull(),
    /** Set when the Reader marks the Draft as filed on the forum. */
    filedAt: time(),
    /** Set while the Reader shares the Draft by link, which anyone can open without logging in (ADR 0007). */
    shareToken: text().unique(),
    /** Set while signed-in Readers can join the Draft as editors by its edit link (ADR 0010). */
    editToken: text().unique(),
    createdAt: time().notNull(),
    updatedAt: time().notNull(),
  },
  (table) => [index().on(table.userId, table.updatedAt)],
);

/**
 * A Reader who joined a Draft by its edit link and edits it with its owner.
 * They lose it when the owner removes them, or when either loses their account.
 */
export const draftEditors = snakeCase.table(
  "draft_editors",
  {
    draftId: integer()
      .notNull()
      .references(() => drafts.draftId, { onDelete: "cascade" }),
    userId: readerId(),
    joinedAt: time().notNull(),
  },
  (table) => [primaryKey({ columns: [table.draftId, table.userId] }), index().on(table.userId)],
);

/**
 * An image pasted into a Draft as an exhibit. Kept privately for the Draft and
 * deleted with it, or with the account of the Draft's owner (ADR 0005). It
 * belongs to the Draft, so `userId` is always the Draft's owner, whoever
 * pasted it, and moves with the Draft when ownership changes.
 */
export const draftImages = snakeCase.table(
  "draft_images",
  {
    imageId: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: readerId(),
    draftId: integer()
      .notNull()
      .references(() => drafts.draftId, { onDelete: "cascade" }),
    contentType: text().notNull(),
    data: bytea().notNull(),
    byteSize: integer().notNull(),
    createdAt: time().notNull(),
  },
  (table) => [index().on(table.draftId)],
);

// ---- Templates ----

/**
 * A starting point for Drafts, such as a motion or a bill, edited by admins.
 * A Draft copies its template when created, so later edits never change it.
 */
export const templates = snakeCase.table("templates", {
  templateId: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull(),
  description: text().notNull().default(""),
  kind: text().notNull(),
  /** The court card it is wrapped in, such as `motion`. */
  cardTag: text(),
  /** Forums whose Cases offer this template. Empty means every court. */
  forumIds: jsonb().$type<number[]>().notNull().default([]),
  content: jsonb().notNull(),
  isActive: boolean().notNull().default(true),
  updatedAt: time().notNull(),
});

/** A template a Reader marked as a favorite, listed first in their New draft menu (ADR 0005). */
export const favoriteTemplates = snakeCase.table(
  "favorite_templates",
  {
    userId: readerId(),
    templateId: integer()
      .notNull()
      .references(() => templates.templateId, { onDelete: "cascade" }),
    savedAt: time().notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.templateId] })],
);

/** Every saved state of a template, so admins can see who changed what and go back. */
export const templateVersions = snakeCase.table(
  "template_versions",
  {
    versionId: integer().primaryKey().generatedAlwaysAsIdentity(),
    templateId: integer()
      .notNull()
      .references(() => templates.templateId, { onDelete: "cascade" }),
    snapshot: jsonb().notNull(),
    /** Set when this version restored an earlier one. */
    restoredVersionId: integer(),
    createdByDiscordId: text().notNull(),
    createdByName: text().notNull(),
    createdAt: time().notNull(),
  },
  (table) => [index().on(table.templateId, table.versionId)],
);

/** Small pieces of site state, such as which Templates guide version admins last checked. */
export const siteSettings = snakeCase.table("site_settings", {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedAt: time().notNull(),
});

// ---- Usage ----

/**
 * One thing a Reader did, such as a search or starting a Draft, for the admin
 * usage page. Keeps the kind of action and of document only, never what was
 * searched or written (ADR 0008). Deleted with the Reader's login records.
 */
export const usageEvents = snakeCase.table(
  "usage_events",
  {
    eventId: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: readerId(),
    action: text({ enum: ["search", "draft_started", "draft_filed", "draft_shared", "citation_saved", "citation_copied", "bookmark_added"] }).notNull(),
    /** The search type, Draft kind or citation format, such as `court`, `bill` or `bbcode`. */
    detail: text(),
    createdAt: time().notNull(),
  },
  (table) => [index().on(table.createdAt), index().on(table.userId, table.createdAt)],
);
