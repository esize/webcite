import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { searchDocuments } from "@/content/search";
import { searchVectors } from "@/db/schema";
import { createFileStore } from "@/sync/files";
import type { SyncScope } from "@/sync/scope";
import { runSync } from "@/sync/sync";
import { createXenForoClient } from "@/xenforo/client";
import { createTestDatabase } from "./database";
import { API_KEY, createFakeForum, USER_ID } from "./fake-forum";

const scope: SyncScope = {
  forums: new Map([
    [36, "legislation"],
    [141, "court"],
    [140, "court"],
  ]),
  threads: new Map(),
};

describe("search", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let forum: ReturnType<typeof createFakeForum>;
  let directory: string;
  let time = Date.parse("2030-01-01T00:00:00Z");

  const sync = () =>
    runSync(
      {
        db: database.db,
        client: createXenForoClient({ apiKey: API_KEY, userId: USER_ID, fetch: forum.fetch, sleep: async () => undefined }),
        scope,
        files: createFileStore(directory),
        attachments: { enabled: false, maxBytes: 0 },
        now: () => new Date((time += 24 * 60 * 60 * 1000)),
      },
      "full",
    );
  const find = (query: string, filters: Partial<Parameters<typeof searchDocuments>[1]> = {}) =>
    searchDocuments(database.db, { query, ...filters });
  const ids = (hits: { threadId: number }[]) => hits.map((hit) => hit.threadId);

  beforeAll(async () => {
    database = await createTestDatabase();
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    directory = await mkdtemp(path.join(tmpdir(), "webcite-search-"));
  });

  afterAll(async () => {
    await database?.drop();
    await rm(directory, { recursive: true, force: true });
  });

  beforeEach(async () => {
    forum = createFakeForum();
    forum.addThread({ id: 1, nodeId: 36, title: "Sample Fishing Licence Act" });
    forum.addPost({ id: 10, threadId: 1, message: "1 - Licences\n(1) A person must hold a fishing licence near the harbour." });
    forum.addPost({ id: 11, threadId: 1, message: "I think the harbour rule is unfair." });
    forum.addThread({ id: 2, nodeId: 141, title: "Alpha v. Beta [2031] FCR 7" });
    forum.addPost({ id: 20, threadId: 2, message: "[case]The defendant fished in the harbour without a licence.[/case]" });
    forum.addPost({ id: 21, threadId: 2, message: "[verdict]The court finds the harbour licence rule applies.[/verdict]" });
    forum.addThread({ id: 3, nodeId: 140, title: "Gamma v. Delta [2031] FCR 7" });
    forum.addPost({ id: 30, threadId: 3, message: "[motion]A motion about mining permits.[/motion]" });
    await sync();
  });

  it("searches legislation text and Decisions by default, not other posts", async () => {
    const result = await find("harbour");
    expect(ids(result.hits).sort()).toEqual([1, 2]);
    expect(result.hits.find((hit) => hit.threadId === 2)?.matchedIn).toBe("decision");

    const unfair = await find("unfair");
    expect(unfair.hits).toEqual([]);
    expect(ids((await find("unfair", { allPosts: true })).hits)).toEqual([1]);
  });

  it("ranks title matches first and links passages with plain-text highlights", async () => {
    const result = await find("fishing licence");
    expect(result.hits[0]).toMatchObject({ threadId: 1, matchedIn: "title" });

    const passage = (await find("defendant", { allPosts: true })).hits[0];
    expect(passage.passageId).toEqual(expect.any(Number));
    expect(passage.excerpt.some((part) => part.isMatch && /defendant/i.test(part.text))).toBe(true);
    expect(passage.excerpt.map((part) => part.text).join("")).not.toMatch(/[<>]/);
  });

  it("requires exact phrases, and lists typo matches separately", async () => {
    expect(ids((await find('"hold a fishing licence"')).hits)).toEqual([1]);
    expect((await find('"licence fishing hold"')).hits).toEqual([]);

    const typo = await find("harbuor");
    expect(typo.hits).toEqual([]);
    expect(ids(typo.similar).sort()).toEqual([1, 2]);
    expect(typo.similar.every((hit) => hit.isFuzzy)).toBe(true);
  });

  it("matches the start of longer words of three letters or more", async () => {
    const start = await find("Gam");
    expect(ids(start.hits)).toEqual([3]);
    expect(start.hits[0]).toMatchObject({ matchedIn: "title", isFuzzy: false });
    expect(ids((await find("gamm delt")).hits)).toEqual([3]);
    expect(ids((await find("harb")).hits).sort()).toEqual([1, 2]);
    expect((await find("ga")).hits).toEqual([]);
  });

  it("finds every Case that shares a case number, and warns", async () => {
    const result = await find("[2031] FCR 7");
    expect(result.duplicateCitation).toBe(true);
    expect(ids(result.hits.filter((hit) => hit.matchedIn === "citation")).sort()).toEqual([2, 3]);
    expect(result.similar).toEqual([]);
    expect((await find("[2031] FCR 70")).hits.filter((hit) => hit.matchedIn === "citation")).toEqual([]);
  });

  it("filters by type, court and Decision", async () => {
    expect(ids((await find("harbour", { kind: "legislation" })).hits)).toEqual([1]);
    expect(ids((await find("mining", { allPosts: true, court: "Supreme Court" })).hits)).toEqual([3]);
    expect((await find("mining", { allPosts: true, court: "Federal Court" })).hits).toEqual([]);
    expect(ids((await find("[2031] FCR 7", { hasDecision: true })).hits)).toEqual([2]);
    expect(ids((await find("[2031] FCR 7", { hasDecision: false })).hits)).toEqual([3]);
  });

  it("filters Cases by case type and filing type, and finds them by their people", async () => {
    forum.addThread({ id: 4, nodeId: 141, title: "Epsilon v. Zeta [2031] FCR 9" });
    forum.addPost({ id: 40, threadId: 4, message: "CIVIL ACTION\nEpsilon\nPlaintiff\nv.\nZeta\nDefendant\nZeta dredged the harbour." });
    await sync();

    expect(ids((await find("Epsilon", { caseType: "civil" })).hits)).toEqual([4]);
    expect(ids((await find("Epsilon", { outcome: "pending" })).hits)).toEqual([4]);
    expect((await find("Epsilon", { outcome: "dismissed" })).hits).toEqual([]);
    expect((await find("Epsilon", { caseType: "criminal" })).hits).toEqual([]);

    expect(ids((await find("mining", { filing: "motion" })).hits)).toEqual([3]);
    expect((await find("mining", { filing: "complaint" })).hits).toEqual([]);
    expect(ids((await find("harbour", { filing: "complaint" })).hits).sort()).toEqual([2, 4]);

    // "Author" filed each Case, so is listed as counsel, though not in any title.
    expect(ids((await find("Author", { kind: "court" })).hits).sort()).toEqual([2, 3, 4]);
  });

  it("filters motions and objections by their Result", async () => {
    forum.addThread({ id: 5, nodeId: 141, title: "Eta v. Theta [2031] FCR 11" });
    forum.addPost({ id: 50, threadId: 5, message: "CIVIL ACTION\nEta\nPlaintiff\nv.\nTheta\nDefendant" });
    forum.addPost({ id: 51, threadId: 5, message: "MOTION TO DISMISS\nThe lighthouse claim is frivolous." });
    forum.addPost({ id: 52, threadId: 5, message: "Denied." });
    await sync();

    expect(ids((await find("lighthouse", { filing: "motion", result: "Denied" })).hits)).toEqual([5]);
    expect((await find("lighthouse", { filing: "motion", result: "Granted" })).hits).toEqual([]);
  });

  describe("searching by meaning", () => {
    /** A stand-in embedding: a unit vector pointing along one axis. */
    const axis = (index: number) => Array.from({ length: 1024 }, (_, position) => (position === index ? 1 : 0));
    /** Points each stored section along its own axis, and the fishing licence section along axis 0. */
    const embedSections = async () => {
      for (const row of await database.db.select().from(searchVectors)) {
        const index = row.body.includes("fishing licence near the harbour") ? 0 : 10 + (row.vectorId % 900);
        await database.db.update(searchVectors).set({ embedding: axis(index), model: "voyage-4-large" }).where(eq(searchVectors.vectorId, row.vectorId));
      }
    };
    const pointsAtLicence = async () => axis(0);

    it("finds sections by meaning when no words match, linking to the section", async () => {
      await embedSections();
      const result = await searchDocuments(database.db, { query: "where may vessels moor at night" }, { embedQuery: pointsAtLicence });
      expect(result.hits[0]).toMatchObject({ threadId: 1, matchedIn: "meaning", passageId: expect.any(Number) });
      // The excerpt is the section's start, without the title it was embedded with.
      expect(result.hits[0].excerpt.map((part) => part.text).join("")).toMatch(/^1 - Licences/);
      expect(result.hits[0].excerpt.every((part) => !part.isMatch)).toBe(true);
    });

    it("keeps case numbers first, applies filters, and falls back to keywords", async () => {
      await embedSections();
      const byNumber = await searchDocuments(database.db, { query: "[2031] FCR 7" }, { embedQuery: pointsAtLicence });
      expect(byNumber.hits.slice(0, 2).map((hit) => hit.matchedIn)).toEqual(["citation", "citation"]);

      const courtOnly = await searchDocuments(database.db, { query: "where may vessels moor", kind: "court" }, { embedQuery: pointsAtLicence });
      expect(courtOnly.hits.some((hit) => hit.threadId === 1)).toBe(false);

      const unavailable = await searchDocuments(database.db, { query: "harbour" }, { embedQuery: async () => null });
      expect(unavailable.hits.some((hit) => hit.matchedIn === "meaning")).toBe(false);
      expect(ids(unavailable.hits).sort()).toEqual([1, 2]);
    });

    it("keeps embeddings for unchanged sections and re-embeds changed ones", async () => {
      await embedSections();
      const embedded = async () =>
        (await database.db.select({ body: searchVectors.body, has: sql<boolean>`${searchVectors.embedding} is not null` }).from(searchVectors)).map(
          (row) => [row.body.split("\n").at(-1), row.has],
        );
      time += 24 * 60 * 60 * 1000;
      await sync();
      expect((await embedded()).every(([, has]) => has)).toBe(true);

      forum.posts.get(10)!.message = "1 - Licences\n(1) A person must hold a fishing permit near the harbour.";
      forum.threads.get(1)!.lastPostDate = 1_800_000_000;
      time += 24 * 60 * 60 * 1000;
      await sync();
      expect(await embedded()).toContainEqual(["(1) A person must hold a fishing permit near the harbour.", false]);
      expect((await embedded()).filter(([, has]) => has).length).toBeGreaterThan(0);
    });
  });

  it("treats search input as text", async () => {
    await expect(find("'; drop table threads; --")).resolves.toMatchObject({ total: 0 });
    expect((await find("harbour")).total).toBe(2);
  });

  it("drops hidden threads and posts from search at the next sync", async () => {
    forum.threads.get(2)!.state = "deleted";
    forum.posts.get(10)!.state = "deleted";
    await sync();

    expect((await find("harbour")).hits).toEqual([]);
    expect(ids((await find("Fishing")).hits)).toEqual([1]);
    expect((await find("defendant", { allPosts: true })).hits).toEqual([]);
  });
});
