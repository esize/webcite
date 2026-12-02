import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { authAccounts, authUsers, bookmarks, memberAccess, savedCitations, threads } from "@/db/schema";
import * as store from "@/reader/store";
import { deleteFormerMembers } from "@/sync/store";
import { createTestDatabase } from "./database";

const NOW = new Date("2030-06-01T00:00:00Z");
const citation = { bbcode: "[URL=x]Sample Act[/URL]", plain: "Sample Act", markdown: "[Sample Act](x)" };

describe("Reader content", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  const db = () => database.db;

  beforeAll(async () => {
    database = await createTestDatabase();
    await migrate(database.db, { migrationsFolder: "./drizzle" });
  });

  afterAll(async () => {
    await database?.drop();
  });

  beforeEach(async () => {
    await db().delete(authUsers);
    await db().delete(memberAccess);
    await db().delete(threads);
    for (const [id, discordId] of [["alice", "1"], ["bob", "2"]]) {
      await db().insert(authUsers).values({ id, name: id, email: `${id}@invalid`, createdAt: NOW, updatedAt: NOW });
      await db().insert(authAccounts).values({
        id: `${id}-account`,
        accountId: discordId,
        providerId: "discord",
        userId: id,
        createdAt: NOW,
        updatedAt: NOW,
      });
      await db().insert(memberAccess).values({ discordId, isReader: true, isAdmin: false, mfaEnabled: false, checkedAt: NOW });
    }
    for (const threadId of [1, 2]) {
      await db().insert(threads).values({
        threadId,
        nodeId: 36,
        title: `Sample Act ${threadId}`,
        authorId: 1,
        authorName: "Someone",
        postedAt: NOW,
        lastPostAt: NOW,
        lastPostId: threadId,
        firstPostId: threadId,
        replyCount: 0,
        checkedAt: NOW,
      });
    }
  });

  it("keeps each Reader's items private", async () => {
    await store.toggleBookmark(db(), "alice", 1);
    await store.saveCitation(db(), "alice", { threadId: 1, citation, href: "/threads/1#p1" });

    expect(await store.listBookmarks(db(), "alice")).toHaveLength(1);
    expect(await store.listBookmarks(db(), "bob")).toEqual([]);
    expect(await store.listSavedCitations(db(), "bob")).toEqual([]);

    const [saved] = await store.listSavedCitations(db(), "alice");
    await store.removeCitation(db(), "bob", saved.id);
    await store.setCitationNote(db(), "bob", saved.id, "not mine");
    const [after] = await store.listSavedCitations(db(), "alice");
    expect(after).toMatchObject({ title: "Sample Act 1", note: "", citation });
  });

  it("toggles bookmarks and refuses hidden threads", async () => {
    expect(await store.toggleBookmark(db(), "alice", 1)).toBe(true);
    expect(await store.toggleBookmark(db(), "alice", 1)).toBe(false);

    await db().update(threads).set({ hiddenAt: NOW }).where(eq(threads.threadId, 2));
    expect(await store.toggleBookmark(db(), "alice", 2)).toBe(false);
    expect(await store.saveCitation(db(), "alice", { threadId: 2, citation, href: "/threads/2" })).toBe(false);
  });

  it("hides items when their thread is hidden, and deletes them with it", async () => {
    await store.toggleBookmark(db(), "alice", 1);
    await db().update(threads).set({ hiddenAt: NOW }).where(eq(threads.threadId, 1));
    expect(await store.listBookmarks(db(), "alice")).toEqual([]);

    await db().delete(threads).where(eq(threads.threadId, 1));
    expect(await db().select().from(bookmarks)).toEqual([]);
  });

  it("deletes a Reader's items 30 days after they lose access", async () => {
    await store.toggleBookmark(db(), "alice", 1);
    await store.saveCitation(db(), "alice", { threadId: 1, citation, href: "/threads/1" });
    await store.setFilingName(db(), "alice", "  Alice_MC ");
    expect(await store.getFilingName(db(), "alice")).toBe("Alice_MC");

    const lostAccess = new Date(NOW.getTime() - 31 * 24 * 60 * 60 * 1000);
    await db().update(memberAccess).set({ isReader: false, checkedAt: lostAccess }).where(eq(memberAccess.discordId, "1"));
    await deleteFormerMembers(db(), NOW);

    expect(await db().select().from(bookmarks)).toEqual([]);
    expect(await db().select().from(savedCitations)).toEqual([]);
    expect(await store.getFilingName(db(), "alice")).toBeNull();
  });

  it("exports everything one Reader saved", async () => {
    await store.toggleBookmark(db(), "alice", 2);
    await store.setFilingName(db(), "alice", "Alice_MC");
    const data = await store.exportReaderData(db(), "alice");
    expect(data).toMatchObject({ version: 2, filingName: "Alice_MC", bookmarks: [{ threadId: 2 }], citations: [] });
  });
});
