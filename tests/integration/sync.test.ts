import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { desc, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  attachments,
  authAccounts,
  authUsers,
  memberAccess,
  passages,
  posts,
  postVersions,
  removedItems,
  searchEntries,
  syncRuns,
  threads,
} from "@/db/schema";
import { createFileStore } from "@/sync/files";
import { withSyncLock } from "@/sync/lock";
import type { SyncScope } from "@/sync/scope";
import { runSync, type SyncDeps } from "@/sync/sync";
import { createXenForoClient } from "@/xenforo/client";
import { createTestDatabase } from "./database";
import { API_KEY, createFakeForum, SECRET, USER_ID } from "./fake-forum";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const scope: SyncScope = {
  forums: new Map([
    [36, "legislation"],
    [37, "archive"],
    [79, "executive_order"],
    [2112, "executive_order_archive"],
    [140, "court"],
  ]),
  threads: new Map([[6, 55]]),
};

describe("sync", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let forum: ReturnType<typeof createFakeForum>;
  let directory: string;
  let time: number;
  const logged: string[] = [];

  beforeAll(async () => {
    database = await createTestDatabase();
    await migrate(database.db, { migrationsFolder: "./drizzle" });
  });

  afterAll(async () => {
    await database?.drop();
  });

  beforeEach(async () => {
    await database.db.execute(
      sql`TRUNCATE threads, posts, post_versions, passages, search_entries, search_vectors, filings, filing_citations, case_details, corrections, attachments, removed_items, sync_runs, auth_user, member_access CASCADE`,
    );
    directory = await mkdtemp(path.join(tmpdir(), "webcite-files-"));
    time = Date.parse("2026-01-01T00:00:00Z");
    forum = createFakeForum();
    forum.addThread({ id: 6, nodeId: 55 });
    forum.addPost({ id: 60, threadId: 6 });

    logged.length = 0;
    for (const method of ["debug", "error", "info", "log", "warn"] as const) {
      vi.spyOn(console, method).mockImplementation((...values) => {
        logged.push(values.map(String).join(" "));
      });
    }
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(directory, { recursive: true, force: true });
    expect(logged.join("\n")).not.toContain(SECRET);
    expect(await databaseText()).not.toContain(SECRET);
  });

  async function databaseText() {
    const tables = [
      threads,
      posts,
      postVersions,
      passages,
      searchEntries,
      attachments,
      removedItems,
      syncRuns,
    ];
    const rows = await Promise.all(
      tables.map((table) => database.db.select().from(table)),
    );
    return JSON.stringify(rows);
  }

  function deps(overrides: Partial<SyncDeps> = {}): SyncDeps {
    return {
      db: database.db,
      client: createXenForoClient({
        apiKey: API_KEY,
        userId: USER_ID,
        fetch: forum.fetch,
        sleep: async () => undefined,
      }),
      scope,
      files: createFileStore(directory),
      attachments: { enabled: false, maxBytes: 1_000 },
      now: () => new Date(time),
      ...overrides,
    };
  }

  const sync = (
    kind: "full" | "recent" = "full",
    overrides: Partial<SyncDeps> = {},
  ) => runSync(deps(overrides), kind);

  const getThread = async (id: number) =>
    (await database.db.select().from(threads).where(eq(threads.threadId, id)))[0];
  const getPost = async (id: number) =>
    (await database.db.select().from(posts).where(eq(posts.postId, id)))[0];
  const getAttachment = async (id: number) =>
    (
      await database.db
        .select()
        .from(attachments)
        .where(eq(attachments.attachmentId, id))
    )[0];
  const getVersions = (postId: number) =>
    database.db
      .select()
      .from(postVersions)
      .where(eq(postVersions.postId, postId))
      .orderBy(postVersions.versionId);
  const storedIds = async () =>
    (await database.db.select().from(threads).orderBy(threads.threadId)).map(
      (thread) => thread.threadId,
    );

  it("never saves content that is not visible", async () => {
    const hidden = { title: SECRET, prefix: SECRET };
    forum.addThread({ id: 1, nodeId: 140 });
    forum.addThread({ id: 2, nodeId: 140, state: "deleted", ...hidden });
    forum.addThread({ id: 3, nodeId: 140, state: "moderated", ...hidden });
    forum.addThread({ id: 4, nodeId: 140, state: "something_new", ...hidden });
    for (const threadId of [2, 3, 4]) {
      forum.addPost({ id: threadId * 10, threadId, message: SECRET });
    }

    const attachment = { id: 900, filename: SECRET, data: SECRET };
    forum.addPost({ id: 10, threadId: 1 });
    ["deleted", "moderated", "something_new"].forEach((state, index) => {
      forum.addPost({
        id: 11 + index,
        threadId: 1,
        state,
        message: SECRET,
        attachments: [{ ...attachment, id: 900 + index }],
      });
    });
    forum.addPost({ id: 14, threadId: 1 });

    const result = await sync("full", {
      attachments: { enabled: true, maxBytes: 1_000 },
    });

    expect(result).toEqual({ status: "completed" });
    expect(await storedIds()).toEqual([1, 6]);
    const saved = await database.db.select().from(posts).orderBy(posts.postId);
    expect(saved.map((post) => post.postId)).toEqual([10, 14, 60]);
    expect(forum.paths.some((item) => item.startsWith("attachments/"))).toBe(false);
    expect(await readdir(directory)).toEqual([]);
  });

  it("applies the approved forum and prefix rules", async () => {
    forum.addThread({ id: 1, nodeId: 36, prefix: "Act of Congress" });
    forum.addThread({ id: 2, nodeId: 37, prefix: "Bill: Rejected", title: SECRET });
    forum.addThread({ id: 3, nodeId: 37, prefix: "Vetoed", title: SECRET });
    forum.addThread({ id: 4, nodeId: 37, prefix: "Redundant" });
    forum.addThread({ id: 5, nodeId: 37 });
    forum.addThread({ id: 7, nodeId: 140, prefix: "Lawsuit: Pending" });
    forum.addThread({ id: 8, nodeId: 999, title: SECRET });
    forum.addThread({ id: 9, nodeId: 55, title: SECRET });

    await sync();
    await runSync(deps(), "selected", [2, 8, 9]);

    expect(await storedIds()).toEqual([1, 4, 5, 6, 7]);
  });

  it("keeps tracked items with an excluded prefix for review", async () => {
    forum.addThread({ id: 1, nodeId: 36, prefix: "Act of Congress" });
    forum.addPost({ id: 10, threadId: 1 });
    forum.addThread({ id: 2, nodeId: 79, prefix: "Executive Order" });
    forum.addPost({ id: 20, threadId: 2 });
    forum.addThread({ id: 3, nodeId: 2112, prefix: "Vetoed", title: SECRET });
    await sync();

    Object.assign(forum.threads.get(1)!, { nodeId: 37, prefix: "Vetoed" });
    Object.assign(forum.threads.get(2)!, { nodeId: 2112, prefix: "Vetoed" });
    time += HOUR;
    await sync("recent");
    expect(await getThread(2)).toMatchObject({
      nodeId: 2112,
      needsScopeReview: true,
      hiddenAt: null,
    });

    expect(await getThread(1)).toMatchObject({
      nodeId: 37,
      needsScopeReview: true,
      hiddenAt: null,
    });
  });

  it("saves a version for each change, including a change back", async () => {
    forum.addThread({ id: 1, nodeId: 36 });
    forum.addPost({ id: 10, threadId: 1, message: "[B]First[/B]" });
    await sync();

    for (const message of ["[B]First[/B]", "Second", "[B]First[/B]"]) {
      time += DAY;
      forum.posts.get(10)!.message = message;
      await sync();
    }

    const versions = await getVersions(10);
    expect(versions.map((version) => version.message)).toEqual([
      "[B]First[/B]",
      "Second",
      "[B]First[/B]",
    ]);
    expect(versions[0].lastSeenAt.getTime() - versions[0].firstSeenAt.getTime()).toBe(DAY);
  });

  it("rereads the whole thread after a reply, and finds silent edits in a full check", async () => {
    forum.addThread({ id: 1, nodeId: 36 });
    for (const id of [10, 11, 12]) forum.addPost({ id, threadId: 1 });
    await sync();

    time += HOUR;
    forum.posts.get(10)!.message = "Updated by a clerk";
    await sync("recent");
    expect(await getVersions(10)).toHaveLength(1);

    forum.addPost({ id: 13, threadId: 1 });
    forum.threads.get(1)!.lastPostDate += 100;
    await sync("recent");
    expect(await getVersions(10)).toHaveLength(2);

    time += DAY;
    forum.posts.get(11)!.message = "Silent edit";
    await sync();
    expect(await getVersions(11)).toHaveLength(2);
  });

  it("saves passages for each version, with section labels only for legislation", async () => {
    const act = "[B]Sample Act[/B]\n1 - Terms\n(1) First rule.\n(a) Detail.";
    forum.addThread({ id: 1, nodeId: 36 });
    forum.addPost({ id: 10, threadId: 1, message: act });
    forum.addThread({ id: 2, nodeId: 140 });
    forum.addPost({ id: 20, threadId: 2, message: "1 - Background\n(1) A finding." });
    await sync();

    const labelsFor = async (postId: number) => {
      const [version] = await getVersions(postId);
      const rows = await database.db
        .select()
        .from(passages)
        .where(eq(passages.versionId, version.versionId))
        .orderBy(passages.ordinal);
      return rows.map((row) => row.label);
    };
    expect(await labelsFor(10)).toEqual([null, "§ 1", "§ 1(1)", "§ 1(1)(a)"]);
    expect(await labelsFor(20)).toEqual([null, null]);

    forum.posts.get(10)!.message = act + "\n(b) Added.";
    time += DAY;
    await sync();
    expect(await labelsFor(10)).toEqual([null, "§ 1", "§ 1(1)", "§ 1(1)(a)"]);
    const [, latest] = await getVersions(10);
    expect(
      await database.db.$count(passages, eq(passages.versionId, latest.versionId)),
    ).toBe(5);
  });

  it("hides removed posts at once, confirms later and deletes after 30 days", async () => {
    forum.addThread({ id: 1, nodeId: 140 });
    for (const id of [10, 11, 12]) forum.addPost({ id, threadId: 1 });
    await sync();

    forum.posts.get(11)!.state = "deleted";
    forum.posts.delete(12);
    time += DAY;
    const hiddenAt = new Date(time);
    await sync();
    for (const id of [11, 12]) {
      expect(await getPost(id)).toMatchObject({ hiddenAt, removalConfirmedAt: null });
    }

    time += 10 * 60 * 1000;
    await runSync(deps(), "selected", [1]);
    expect((await getPost(11)).removalConfirmedAt).toBeNull();

    time += DAY;
    const removalConfirmedAt = new Date(time);
    await sync();
    for (const id of [11, 12]) {
      expect(await getPost(id)).toMatchObject({ hiddenAt, removalConfirmedAt });
    }

    time += 30 * DAY - 1;
    await sync();
    expect(await getPost(11)).toBeDefined();

    time += 1;
    await sync();
    expect(await getPost(11)).toBeUndefined();
    expect(await getPost(12)).toBeUndefined();
    expect(await getVersions(11)).toEqual([]);
    const remaining = await database.db.select({ id: passages.versionId }).from(passages);
    const versionIds = new Set((await database.db.select().from(postVersions)).map((v) => v.versionId));
    expect(remaining.every((row) => versionIds.has(row.id))).toBe(true);
    expect(await getPost(10)).toMatchObject({ hiddenAt: null });
    expect(await database.db.select().from(removedItems)).toEqual([
      { kind: "post", itemId: 11, deletedAt: new Date(time) },
      { kind: "post", itemId: 12, deletedAt: new Date(time) },
    ]);
  });

  it.each([
    ["deleted", () => void (forum.threads.get(1)!.state = "deleted")],
    ["missing", () => void forum.threads.delete(1)],
    ["moved out of scope", () => void (forum.threads.get(1)!.nodeId = 999)],
    [
      "forbidden",
      () =>
        forum.setIntercept((item) =>
          item.startsWith("threads/1/") ? forum.itemError(403) : undefined,
        ),
    ],
  ])("hides a thread that is %s, and restores it if it returns", async (_name, remove) => {
    forum.addThread({ id: 1, nodeId: 140 });
    forum.addPost({ id: 10, threadId: 1 });
    await sync();
    const original = { ...forum.threads.get(1)! };

    remove();
    time += DAY;
    await sync();
    expect((await getThread(1)).hiddenAt).toEqual(new Date(time));

    forum.setIntercept(() => undefined);
    forum.threads.set(1, original);
    time += DAY;
    await sync();
    expect(await getThread(1)).toMatchObject({
      hiddenAt: null,
      removalConfirmedAt: null,
    });
    expect(await getVersions(10)).toHaveLength(1);
  });

  it("hides a single approved thread that leaves its forum", async () => {
    await sync();
    forum.threads.get(6)!.nodeId = 56;
    time += HOUR;
    await sync("recent");
    expect((await getThread(6)).hiddenAt).not.toBeNull();
  });

  it("keeps threads and posts that move within approved forums", async () => {
    forum.addThread({ id: 1, nodeId: 36 });
    forum.addThread({ id: 2, nodeId: 140 });
    forum.addThread({ id: 3, nodeId: 140 });
    for (const [id, threadId] of [[10, 1], [20, 2], [21, 2], [30, 3]]) {
      forum.addPost({ id, threadId });
    }
    await sync();

    Object.assign(forum.threads.get(1)!, { nodeId: 37, prefix: "Repealed" });
    forum.posts.get(21)!.threadId = 3;
    time += DAY;
    await sync();

    expect(await getThread(1)).toMatchObject({ nodeId: 37, hiddenAt: null });
    expect(await getPost(21)).toMatchObject({ threadId: 3, hiddenAt: null });
    expect(await getVersions(21)).toHaveLength(1);
  });

  it("hides a post moved to a thread outside the approved forums", async () => {
    forum.addThread({ id: 1, nodeId: 140 });
    forum.addThread({ id: 2, nodeId: 999, title: SECRET });
    for (const id of [10, 11]) forum.addPost({ id, threadId: 1 });
    await sync();

    Object.assign(forum.posts.get(11)!, { threadId: 2, message: SECRET });
    time += DAY;
    await sync();
    expect((await getPost(11)).hiddenAt).not.toBeNull();
  });

  it.each([
    ["revoked key", 401, "wrong_key"],
    ["outage", 503, "forum_unavailable"],
    ["rate limit", 429, "forum_unavailable"],
    ["block page", 403, "unexpected_response"],
    ["redirect", 302, "unexpected_response"],
  ])("does not treat a %s as a removal", async (_name, status, reason) => {
    forum.addThread({ id: 1, nodeId: 140 });
    forum.addPost({ id: 10, threadId: 1 });
    await sync();

    forum.setIntercept((item) =>
      item.startsWith("index") ? undefined : new Response(SECRET, { status }),
    );
    time += DAY;
    expect(await sync()).toEqual({ status: "stopped", reason });
    expect((await getThread(1)).hiddenAt).toBeNull();
    expect((await getPost(10)).hiddenAt).toBeNull();
  });

  it("does not hide items if the key stops working during a check", async () => {
    forum.addThread({ id: 1, nodeId: 140 });
    forum.addPost({ id: 10, threadId: 1 });
    await sync();

    forum.setIntercept((item) => {
      if (!item.startsWith("threads/")) return undefined;
      forum.setKey({ scopes: {} });
      return forum.itemError(403);
    });
    time += DAY;
    expect(await sync()).toEqual({ status: "stopped", reason: "wrong_key" });
    expect((await getThread(1)).hiddenAt).toBeNull();
  });

  it.each([
    ["different account", { user_id: USER_ID + 1 }],
    ["super user key", { type: "super" }],
    ["guest key", { type: "guest", user_id: null }],
    ["access to all scopes", { allow_all_scopes: true }],
    [
      "extra scope",
      { scopes: ["attachment:read", "node:read", "thread:read", "thread:write"] },
    ],
  ])("reads nothing with a %s", async (_name, changes) => {
    forum.setKey(changes);
    expect(await sync()).toEqual({ status: "stopped", reason: "wrong_key" });
    expect(forum.paths).toEqual(["index/"]);
  });

  it("stops without saving or logging forum text when data is invalid", async () => {
    forum.setIntercept((item) =>
      item.startsWith("forums/")
        ? forum.json({ threads: [{ discussion_state: "visible", title: SECRET }] })
        : undefined,
    );
    expect(await sync()).toEqual({
      status: "stopped",
      reason: "unexpected_response",
    });
  });

  it("continues a paused full check without rereading finished threads", async () => {
    for (const id of [1, 2, 3]) {
      forum.addThread({ id, nodeId: 140 });
      forum.addPost({ id: id * 10, threadId: id });
    }
    const reads = (id: number) =>
      forum.paths.filter((item) => item.startsWith(`threads/${id}/`)).length;

    const paused = await sync("full", { shouldStop: () => reads(2) > 0 });
    expect(paused).toEqual({ status: "stopped", reason: "paused" });
    expect(await storedIds()).toEqual([1, 2]);

    time += HOUR;
    expect(await sync()).toEqual({ status: "completed" });
    expect([reads(1), reads(2), reads(3)]).toEqual([1, 1, 1]);
    const runs = await database.db.select().from(syncRuns);
    expect(runs).toHaveLength(1);
    expect(runs[0].status).toBe("completed");
  });

  it("starts again if a paused full check is a day old", async () => {
    await sync("full", { shouldStop: () => true });
    time += DAY;
    await sync();
    const [latest] = await database.db
      .select()
      .from(syncRuns)
      .orderBy(desc(syncRuns.runId));
    expect(latest.startedAt).toEqual(new Date(time));
  });

  it("allows only one sync at a time", async () => {
    const result = await withSyncLock(database.db, () => sync());
    expect(result).toEqual({ status: "busy" });
    expect(forum.paths).toEqual([]);
    expect(await sync()).toEqual({ status: "completed" });
  });

  it("only downloads attachments when enabled and within the size limit", async () => {
    forum.addThread({ id: 1, nodeId: 140 });
    forum.addPost({
      id: 10,
      threadId: 1,
      attachments: [
        { id: 100, filename: "../../evidence.png", data: "image" },
        { id: 101, filename: "large.png", data: "x".repeat(50) },
      ],
    });
    const downloads = () =>
      forum.paths.filter((item) => item.startsWith("attachments/"));

    await sync();
    expect(downloads()).toEqual([]);
    expect(await getAttachment(100)).toMatchObject({ fileStatus: "pending" });

    time += DAY;
    await sync("full", { attachments: { enabled: true, maxBytes: 20 } });
    expect(downloads()).toEqual(["attachments/100/data"]);
    expect(await readdir(directory)).toEqual(["100"]);
    expect(await readFile(path.join(directory, "100"), "utf8")).toBe("image");
    expect(await getAttachment(100)).toMatchObject({ fileStatus: "stored" });
    expect(await getAttachment(101)).toMatchObject({ fileStatus: "too_large" });
  });

  it("deletes login records 30 days after someone loses access", async () => {
    const at = new Date(time);
    for (const [id, isReader] of [["9001", false], ["9002", true]] as const) {
      await database.db.insert(authUsers).values({ id: `u${id}`, name: id, email: `${id}@x.invalid`, createdAt: at, updatedAt: at });
      await database.db.insert(authAccounts).values({
        id: `a${id}`, accountId: id, providerId: "discord", userId: `u${id}`, createdAt: at, updatedAt: at,
      });
      await database.db.insert(memberAccess).values({ discordId: id, isReader, isAdmin: false, mfaEnabled: false, checkedAt: at });
    }

    time += 30 * DAY - 1;
    await sync();
    expect(await database.db.$count(authUsers)).toBe(2);

    time += 2;
    await sync();
    expect((await database.db.select().from(authUsers)).map((user) => user.id)).toEqual(["u9002"]);
    expect((await database.db.select().from(memberAccess)).map((row) => row.discordId)).toEqual(["9002"]);
  });

  it("deletes removed files on time, even when the forum is down", async () => {
    const enabled = { attachments: { enabled: true, maxBytes: 1_000 } };
    forum.addThread({ id: 1, nodeId: 140 });
    forum.addThread({ id: 2, nodeId: 140 });
    forum.addPost({
      id: 10,
      threadId: 1,
      attachments: [{ id: 100, filename: "a.png", data: "a" }],
    });
    forum.addPost({
      id: 20,
      threadId: 2,
      attachments: [
        { id: 200, filename: "b.png", data: "b" },
        { id: 201, filename: "c.png", data: "c" },
      ],
    });
    await sync("full", enabled);
    expect((await readdir(directory)).sort()).toEqual(["100", "200", "201"]);

    forum.threads.get(1)!.state = "deleted";
    forum.posts.get(20)!.attachments.shift();
    for (let check = 0; check < 2; check += 1) {
      time += DAY;
      await sync("full", enabled);
    }

    forum.setIntercept(() => new Response(null, { status: 503 }));
    time += 30 * DAY;
    expect(await sync("full", enabled)).toMatchObject({ status: "stopped" });

    expect(await readdir(directory)).toEqual(["201"]);
    expect(await storedIds()).toEqual([2, 6]);
    const notices = await database.db.select().from(removedItems);
    expect(notices.map((item) => `${item.kind}:${item.itemId}`).sort()).toEqual([
      "attachment:100",
      "attachment:200",
      "post:10",
      "thread:1",
    ]);
  });
});
