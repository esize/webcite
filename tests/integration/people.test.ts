import { asc } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { people, personAliases } from "@/db/schema";
import { ensureForumPeople } from "@/sync/people";
import { createTestDatabase } from "./database";

describe("people from the forum", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeAll(async () => {
    database = await createTestDatabase();
    await migrate(database.db, { migrationsFolder: "./drizzle" });
  });

  afterAll(async () => {
    await database.drop();
  });

  it("gives each forum author one Person and keeps every name they posted under", async () => {
    const { db } = database;
    await ensureForumPeople(db, [
      { authorId: 7, authorName: "Alpha" },
      { authorId: 8, authorName: "Beta" },
      { authorId: 7, authorName: "Alpha" },
      { authorId: 0, authorName: "Guest" },
    ]);
    await ensureForumPeople(db, [{ authorId: 7, authorName: "Alpha Renamed" }]);

    const persons = await db.select().from(people).orderBy(asc(people.personId));
    expect(persons.map((person) => person.displayName)).toEqual(["Alpha", "Beta"]);
    const aliases = await db.select().from(personAliases).orderBy(asc(personAliases.aliasId));
    expect(aliases.map(({ personId, platform, name, forumUserId }) => ({ personId, platform, name, forumUserId }))).toEqual([
      { personId: persons[0].personId, platform: "forum", name: "Alpha", forumUserId: 7 },
      { personId: persons[1].personId, platform: "forum", name: "Beta", forumUserId: 8 },
      { personId: persons[0].personId, platform: "forum", name: "Alpha Renamed", forumUserId: 7 },
    ]);
  });
});
