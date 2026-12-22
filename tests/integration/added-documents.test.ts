import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setAddedDocuments } from "@/content/added";
import { listAddedDocuments, loadAddedDocuments, pinAddedDocuments } from "@/content/added-documents";
import { browseDocuments, browseFacets } from "@/content/browse";
import { describeThread, isAmendable } from "@/content/describe";
import { searchDocuments } from "@/content/search";
import { addedDocuments, passages, posts, postVersions } from "@/db/schema";
import { createFileStore } from "@/sync/files";
import { type SyncScope, withAddedDocuments } from "@/sync/scope";
import { relabelThread } from "@/sync/store";
import { runSync } from "@/sync/sync";
import { createXenForoClient } from "@/xenforo/client";
import { createTestDatabase } from "./database";
import { API_KEY, createFakeForum, USER_ID } from "./fake-forum";

const base: SyncScope = {
  forums: new Map([
    [36, "legislation"],
    [2006, "legislation"],
    [2072, "town"],
  ]),
  threads: new Map(),
};
const admin = { addedByDiscordId: "1", addedByName: "Admin", createdAt: new Date("2030-01-01T00:00:00Z") };

describe("added documents", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let directory: string;
  let time = Date.parse("2030-01-01T00:00:00Z");
  const forum = createFakeForum();
  const client = createXenForoClient({ apiKey: API_KEY, userId: USER_ID, fetch: forum.fetch, sleep: async () => undefined });

  const ids = async (filters: Parameters<typeof browseDocuments>[1]) =>
    (await browseDocuments(database.db, filters)).rows.map((row) => row.threadId).toSorted((a, b) => a - b);

  const labels = async (threadId: number) =>
    (
      await database.db
        .select({ label: passages.label })
        .from(passages)
        .innerJoin(postVersions, eq(postVersions.versionId, passages.versionId))
        .innerJoin(posts, and(eq(posts.postId, postVersions.postId), eq(posts.threadId, threadId)))
    )
      .map((row) => row.label)
      .filter(Boolean);

  async function sync() {
    await pinAddedDocuments(database.db, client);
    const scope = withAddedDocuments(base, await loadAddedDocuments(database.db));
    return runSync(
      {
        db: database.db,
        client,
        scope,
        files: createFileStore(directory),
        attachments: { enabled: false, maxBytes: 0 },
        now: () => new Date((time += 24 * 60 * 60 * 1000)),
      },
      "full",
    );
  }

  beforeAll(async () => {
    database = await createTestDatabase();
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    directory = await mkdtemp(path.join(tmpdir(), "webcite-added-"));

    forum.addThread({ id: 1, nodeId: 36, title: "Sample Harbour Act", prefix: "Act of Congress" });
    forum.addPost({ id: 10, threadId: 1, message: "1 - Fees\n(1) Boats pay a fee." });
    forum.addThread({ id: 2, nodeId: 2072, title: "Example Gardens Act", prefix: "Act of Council" });
    forum.addPost({ id: 20, threadId: 2, message: "1 - Gardens\n(1) Gardens stay green." });
    // Posted in forums WebCite doesn't read.
    forum.addThread({ id: 501, nodeId: 300, title: "Example Building Rules", prefix: "Regulation" });
    forum.addPost({ id: 5010, threadId: 501, message: "ARTICLE I. Plots\n(1) Plots keep a fence." });
    forum.addThread({ id: 502, nodeId: 300, title: "Sample Permits Act" });
    forum.addPost({ id: 5020, threadId: 502, message: "1 - Permits\n(1) Builders hold a permit." });
    forum.addThread({ id: 503, nodeId: 301, title: "Example Filing Guide" });
    forum.addPost({ id: 5030, threadId: 503, message: "File each motion in its own post." });
    forum.addThread({ id: 504, nodeId: 300, title: "Example Bins Act" });
    forum.addPost({ id: 5040, threadId: 504, message: "1 - Bins\n(1) Bins go out on Mondays." });

    await database.db.insert(addedDocuments).values([
      { threadId: 501, town: "oakridge", label: "Building Regulations", ...admin },
      { threadId: 502, forum: 2006, ...admin },
      { threadId: 503, label: "Filing Guide", ...admin },
      { threadId: 504, town: "oakridge", label: "Act of Council", ...admin },
      { threadId: 599, town: "oakridge", label: "Missing Rules", ...admin },
    ]);
    await sync();
  });

  afterAll(async () => {
    setAddedDocuments([]);
    await database?.drop();
    await rm(directory, { recursive: true, force: true });
  });

  it("keeps each to the forum it was first read in, and notes the ones the forum doesn't return", async () => {
    const rows = new Map((await listAddedDocuments(database.db)).map((row) => [row.threadId, row]));
    expect(rows.get(501)).toMatchObject({ nodeId: 300, title: "Example Building Rules", unavailableAt: null });
    expect(rows.get(503)).toMatchObject({ nodeId: 301 });
    expect(rows.get(599)).toMatchObject({ nodeId: null, title: null });
    expect(rows.get(599)?.unavailableAt).toBeInstanceOf(Date);
  });

  it("lists them in Browse where an Admin chose", async () => {
    expect(await ids({ collection: "town", town: "oakridge" })).toEqual([2, 501, 504]);
    expect(await ids({ collection: "legislation" })).toEqual([1, 502]);
    expect(await ids({ collection: "legislation", forum: 2006 })).toEqual([502]);
    // A court guide is in no collection.
    expect(await ids({})).toEqual([1, 2, 501, 502, 504]);
    const facets = await browseFacets(database.db, { collection: "legislation" }, ["forum"]);
    expect(facets.forum).toEqual(new Map([["36", 1], ["2006", 1]]));
  });

  it("finds them by search type", async () => {
    const find = async (query: string, kind: Parameters<typeof searchDocuments>[1]["kind"]) =>
      (await searchDocuments(database.db, { query, kind })).hits.map((hit) => hit.threadId);
    expect(await find("fence", "town")).toEqual([501]);
    expect(await find("permit", "legislation")).toEqual([502]);
    expect(await find("motion", "reference")).toEqual([503]);
    expect(await find("permit", "town")).toEqual([]);
  });

  it("labels them and numbers sections only in Acts", async () => {
    expect(describeThread({ threadId: 501, nodeId: 300, prefix: "Regulation" })).toMatchObject({ kindLabel: "Oakridge Building Regulations", town: "oakridge" });
    expect(describeThread({ threadId: 502, nodeId: 300, prefix: null })).toMatchObject({ kind: "legislation", kindLabel: "Legislation", town: null });
    expect(describeThread({ threadId: 503, nodeId: 301, prefix: null })).toMatchObject({ kind: "single", kindLabel: "Filing Guide" });
    expect(describeThread({ threadId: 504, nodeId: 300, prefix: null }).kindLabel).toBe("Oakridge Act of Council");
    expect(isAmendable({ threadId: 502, nodeId: 300, prefix: null })).toBe(true);
    expect(isAmendable({ threadId: 501, nodeId: 300, prefix: null }, "oakridge")).toBe(true);
    expect(isAmendable({ threadId: 501, nodeId: 300, prefix: null }, "willow")).toBe(false);

    expect(await labels(504)).toContain("§ 1(1)");
    expect(await labels(501)).toEqual([]);
  });

  it("relabels saved sections when an Admin changes the listing", async () => {
    await database.db.update(addedDocuments).set({ label: "Bin Rules" }).where(eq(addedDocuments.threadId, 504));
    await loadAddedDocuments(database.db);
    await database.db.transaction((tx) => relabelThread(tx, 504));
    expect(await labels(504)).toEqual([]);
  });

  it("stops reading one an Admin removed", async () => {
    await database.db.delete(addedDocuments).where(eq(addedDocuments.threadId, 502));
    await sync();
    expect(await ids({ collection: "legislation" })).toEqual([1]);
  });
});
