import { z } from "zod";

const id = z.number().int().positive();
const count = z.number().int().nonnegative();
const unixTime = count.transform((seconds) => new Date(seconds * 1000));
const record = z.record(z.string(), z.unknown());

// Zod drops every field that is not listed here.
const threadSchema = z
  .object({
    thread_id: id,
    node_id: id,
    title: z.string(),
    prefix: z.string().nullish(),
    user_id: count,
    username: z.string(),
    post_date: unixTime,
    last_post_date: unixTime,
    last_post_id: count,
    first_post_id: id,
    reply_count: count,
  })
  .transform((thread) => ({
    threadId: thread.thread_id,
    nodeId: thread.node_id,
    title: thread.title,
    prefix: thread.prefix || null,
    authorId: thread.user_id,
    authorName: thread.username,
    postedAt: thread.post_date,
    lastPostAt: thread.last_post_date,
    lastPostId: thread.last_post_id,
    firstPostId: thread.first_post_id,
    replyCount: thread.reply_count,
  }));

const attachmentSchema = z
  .object({ attachment_id: id, filename: z.string(), file_size: count })
  .transform((attachment) => ({
    attachmentId: attachment.attachment_id,
    filename: attachment.filename,
    fileSize: attachment.file_size,
  }));

const postSchema = z
  .object({
    post_id: id,
    thread_id: id,
    position: count,
    user_id: count,
    username: z.string(),
    post_date: unixTime,
    last_edit_date: count,
    message: z.string(),
    Attachments: z.array(attachmentSchema).optional(),
  })
  .transform((post) => ({
    postId: post.post_id,
    threadId: post.thread_id,
    position: post.position,
    authorId: post.user_id,
    authorName: post.username,
    postedAt: post.post_date,
    editedAt: post.last_edit_date ? new Date(post.last_edit_date * 1000) : null,
    message: post.message,
    attachments: post.Attachments ?? [],
  }));

export type ForumThread = z.output<typeof threadSchema>;
export type ForumPost = z.output<typeof postSchema>;
export type ForumAttachment = z.output<typeof attachmentSchema>;

export type VisibleItems<T> = { visible: T[]; notVisibleIds: number[] };

function visibleItems<T>(
  items: unknown[],
  stateKey: string,
  idKey: string,
  schema: z.ZodType<T>,
): VisibleItems<T> {
  const result: VisibleItems<T> = { visible: [], notVisibleIds: [] };

  for (const item of items) {
    const fields = record.parse(item);
    if (fields[stateKey] === "visible") {
      result.visible.push(schema.parse(fields));
    } else {
      result.notVisibleIds.push(id.parse(fields[idKey]));
    }
  }

  return result;
}

const visibleThreads = (items: unknown[]) =>
  visibleItems(items, "discussion_state", "thread_id", threadSchema);

const visiblePosts = (items: unknown[]) =>
  visibleItems(items, "message_state", "post_id", postSchema);

const paginationSchema = z.object({ current_page: count, last_page: count });

function lastPage(value: unknown, requestedPage: number): number {
  const pagination = paginationSchema.parse(value);
  const isEmpty = pagination.last_page === 0;
  if (!isEmpty && pagination.current_page !== requestedPage) {
    throw new Error("The forum returned a different page");
  }
  return pagination.last_page;
}

export function parseThreadList(body: unknown, page: number) {
  const list = z
    .object({
      threads: z.array(z.unknown()),
      sticky: z.array(z.unknown()).optional(),
      pagination: z.unknown(),
    })
    .parse(body);

  return {
    threads: visibleThreads(list.threads),
    sticky: visibleThreads(list.sticky ?? []),
    lastPage: lastPage(list.pagination, page),
  };
}

export function parseThread(body: unknown): ForumThread | null {
  const { thread } = z.object({ thread: z.unknown() }).parse(body);
  return visibleThreads([thread]).visible[0] ?? null;
}

export function parseThreadPage(body: unknown, page: number) {
  const thread = parseThread(body);
  if (!thread) return null;

  const { posts, pagination } = z
    .object({ posts: z.array(z.unknown()), pagination: z.unknown() })
    .parse(body);

  return {
    thread,
    posts: visiblePosts(posts),
    lastPage: lastPage(pagination, page),
  };
}

export function parsePost(body: unknown): ForumPost | null {
  const { post } = z.object({ post: z.unknown() }).parse(body);
  return visiblePosts([post]).visible[0] ?? null;
}

export function parseKey(body: unknown) {
  const { key } = z
    .object({
      key: z.object({
        type: z.string(),
        user_id: z.number().int().nullable(),
        allow_all_scopes: z.boolean(),
        scopes: z.union([
          z.array(z.string()),
          z.record(z.string(), z.unknown()),
        ]),
      }),
    })
    .parse(body);

  const scopes = Array.isArray(key.scopes)
    ? key.scopes
    : Object.entries(key.scopes)
        .filter(([, granted]) => Boolean(granted))
        .map(([scope]) => scope);

  return {
    type: key.type,
    userId: key.user_id,
    allowAllScopes: key.allow_all_scopes,
    scopes,
  };
}
