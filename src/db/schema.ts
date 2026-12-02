import { indexing } from "@paradedb/drizzle-paradedb";
import {
  boolean,
  index,
  integer,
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
