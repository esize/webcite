import { asc } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { people, personAliases } from "@/db/schema";
import { addAlias, createPerson, searchPeople } from "@/admin/people";
import { loadPeople } from "@/content/load-people";
import { personByName } from "@/content/people";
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

  it("finds people by any Alias and links new names to them", async () => {
    const { db } = database;
    const admin = { discordId: "1", name: "Admin" };
    const state = await createPerson(db, { name: "Commonwealth of Sample", platform: "legal", kind: "organization" }, admin);
    expect((await searchPeople(db, "alpha r")).map((person) => person.displayName)).toEqual(["Alpha"]);
    expect((await searchPeople(db, "50%")).length).toBe(0);

    const [alpha] = await searchPeople(db, "Alpha");
    expect(await addAlias(db, alpha.personId, "discord", "alpha_dc", admin)).toBe(true);
    expect(await addAlias(db, alpha.personId, "other", "ALPHA", admin, true)).toBe(false);
    expect((await searchPeople(db, "alpha_dc"))[0].aliases.map((alias) => alias.platform)).toEqual(["forum", "forum", "discord"]);

    const directory = await loadPeople(db, { names: ["alpha_dc", "commonwealth of sample"], forumUserIds: [8] });
    expect(personByName(directory, "Alpha_DC")?.personId).toBe(alpha.personId);
    expect(personByName(directory, "Commonwealth of Sample")).toMatchObject({ personId: state.personId, kind: "organization", legalName: "Commonwealth of Sample" });
    expect(directory.byForumId.get(8)).toBeDefined();
  });
});
