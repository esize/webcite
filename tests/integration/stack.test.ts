import { search } from "@paradedb/drizzle-paradedb";
import { and, desc, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase } from "./database";
import { searchFixture } from "./fixture/schema";

describe("pinned Drizzle and ParadeDB versions", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeAll(async () => {
    database = await createTestDatabase();
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    await migrate(database.db, {
      migrationsFolder: "./tests/integration/fixture/migrations",
      migrationsTable: "__fixture_migrations",
    });
  });

  afterAll(async () => {
    await database?.drop();
  });

  beforeEach(async () => {
    await database.db.delete(searchFixture);
    await database.db.insert(searchFixture).values([
      {
        id: 1,
        title: "Sample Contracts Act",
        body: "A contract requires an offer and acceptance.",
        court: "none",
      },
      {
        id: 2,
        title: "Alpha v. Beta",
        body: "The contract was breached. The breach of contract caused damages.",
        court: "DCR",
      },
      {
        id: 3,
        title: "Gamma v. Delta",
        body: "The defendant did not trespass.",
        court: "FCR",
      },
    ]);
  });

  const idsMatching = async (condition: ReturnType<typeof search.matchAll>) => {
    const rows = await database.db
      .select({ id: searchFixture.id })
      .from(searchFixture)
      .where(condition)
      .orderBy(searchFixture.id);
    return rows.map((row) => row.id);
  };

  it("enables the pinned pg_search version and can rerun migrations", async () => {
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    const rows = await database.db.execute<{ extversion: string }>(
      sql`SELECT extversion FROM pg_extension WHERE extname = 'pg_search'`,
    );
    expect(rows[0]?.extversion).toBe("0.27.1");
  });

  it("ranks and highlights keyword matches", async () => {
    const rows = await database.db
      .select({
        id: searchFixture.id,
        score: search.score(searchFixture.id),
        excerpt: search.snippet(searchFixture.body),
      })
      .from(searchFixture)
      .where(search.matchAll(searchFixture.body, "contract"))
      .orderBy(desc(search.score(searchFixture.id)));

    expect(rows.map((row) => row.id).sort()).toEqual([1, 2]);
    expect(rows[0].score).toBeGreaterThan(0);
    expect(rows[0].score).toBeGreaterThanOrEqual(rows[1].score);
    expect(rows[0].excerpt).toContain("<b>contract</b>");
  });

  it("supports exact phrases, typos and filters", async () => {
    expect(
      await idsMatching(search.phrase(searchFixture.body, "breach of contract")),
    ).toEqual([2]);
    expect(
      await idsMatching(search.phrase(searchFixture.body, "contract of breach")),
    ).toEqual([]);
    expect(await idsMatching(search.matchAll(searchFixture.body, "trespss"))).toEqual([]);
    expect(
      await idsMatching(
        search.matchAll(searchFixture.body, search.fuzzy("trespss", 1)),
      ),
    ).toEqual([3]);

    const filtered = await database.db
      .select({ id: searchFixture.id })
      .from(searchFixture)
      .where(
        and(
          search.matchAll(searchFixture.body, "contract"),
          eq(searchFixture.court, "DCR"),
        ),
      );
    expect(filtered).toEqual([{ id: 2 }]);
  });

  it("treats search input as data", async () => {
    const input = "'; DROP TABLE search_fixture; --";
    await idsMatching(search.matchAll(searchFixture.body, input));
    expect(await database.db.$count(searchFixture)).toBe(3);
  });

  it("updates the index within a transaction and restores it on rollback", async () => {
    const rollback = new Error("rollback");
    const matches = search.matchAll(searchFixture.body, "trespass");

    await expect(
      database.db.transaction(async (tx) => {
        await tx.delete(searchFixture).where(eq(searchFixture.id, 3));
        const rows = await tx
          .select({ id: searchFixture.id })
          .from(searchFixture)
          .where(matches);
        expect(rows).toEqual([]);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    expect(await idsMatching(matches)).toEqual([3]);

    await database.db.delete(searchFixture).where(eq(searchFixture.id, 3));
    expect(await idsMatching(matches)).toEqual([]);
  });
});
