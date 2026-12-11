import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { authAccounts, authSessions, authUsers, memberAccess, usageEvents } from "@/db/schema";
import { exportUsage, listUsers, loadUsage, recordUsage } from "@/usage/store";
import { createTestDatabase } from "./database";

const NOW = new Date("2030-06-01T00:00:00Z");

describe("usage", () => {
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
    const people = [
      ["alice", "1", true],
      ["bob", "2", false],
    ] as const;
    for (const [id, discordId, isAdmin] of people) {
      await db().insert(authUsers).values({ id, name: id, email: `${id}@invalid`, createdAt: NOW, updatedAt: NOW });
      await db().insert(authAccounts).values({ id: `${id}-account`, accountId: discordId, providerId: "discord", userId: id, createdAt: NOW, updatedAt: NOW });
      await db().insert(memberAccess).values({ discordId, isReader: true, isAdmin, mfaEnabled: true, checkedAt: NOW });
    }
  });

  it("counts actions by category, overall and for each Reader", async () => {
    await recordUsage(db(), "alice", "search", "court");
    await recordUsage(db(), "alice", "search", null);
    await recordUsage(db(), "alice", "draft_started", "bill");
    await recordUsage(db(), "bob", "draft_started", "motion");
    await recordUsage(db(), "bob", "draft_started");
    await recordUsage(db(), "bob", "citation_saved");
    await recordUsage(db(), "bob", "citation_copied", "markdown");

    const usage = await loadUsage(db(), null);
    expect(usage.activeUsers).toBe(2);
    expect(usage.totals).toMatchObject({ search: 2, legislation: 1, filing: 1, blank: 1, citation: 1, copied: 1, bookmark: 0 });
    expect(usage.byUser.get("alice")).toMatchObject({ search: 2, legislation: 1, filing: 0 });
    expect(usage.byUser.get("bob")).toMatchObject({ filing: 1, blank: 1, citation: 1 });
    expect(usage.searchKinds).toEqual(expect.arrayContaining([{ kind: "court", count: 1 }, { kind: null, count: 1 }]));
  });

  it("leaves out actions before the period", async () => {
    await db().insert(usageEvents).values({ userId: "alice", action: "search", createdAt: new Date("2020-01-01T00:00:00Z") });
    await recordUsage(db(), "bob", "search");
    const usage = await loadUsage(db(), 1);
    expect(usage.totals.search).toBe(1);
    expect([...usage.byUser.keys()]).toEqual(["bob"]);
  });

  it("lists Readers with their access and when they were last active", async () => {
    await db().update(memberAccess).set({ isReader: false }).where(eq(memberAccess.discordId, "2"));
    await db().insert(authSessions).values({ id: "s", userId: "bob", token: "t", expiresAt: NOW, createdAt: NOW, updatedAt: NOW });
    await recordUsage(db(), "alice", "search");

    const users = await listUsers(db());
    // Bob's session is dated in the future, so he sorts first.
    expect(users.map((user) => [user.userId, user.status])).toEqual([
      ["bob", "no_access"],
      ["alice", "admin"],
    ]);
    expect(users[0].lastActiveAt).toEqual(NOW);
    expect(users[1].lastActiveAt).not.toBeNull();
  });

  it("exports only the Reader's own events, and deletes them with the Reader", async () => {
    await recordUsage(db(), "alice", "bookmark_added");
    await recordUsage(db(), "bob", "search");
    expect(await exportUsage(db(), "alice")).toMatchObject([{ action: "bookmark_added", detail: null }]);
    await db().delete(authUsers);
    expect(await db().select().from(usageEvents)).toEqual([]);
  });
});
