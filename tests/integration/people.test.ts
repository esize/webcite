import { and, asc, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { caseRoles, people, personAliases, posts, postVersions, searchEntries, threads } from "@/db/schema";
import { addAlias, casesFor, createPerson, mergePeople, moveAlias, removeAlias, renamePerson, searchPeople } from "@/admin/people";
import { loadPeople } from "@/content/load-people";
import { personById, personByName } from "@/content/people";
import { ensureForumPeople } from "@/sync/people";
import { indexThread } from "@/sync/search-index";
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

  it("moves forum accounts whole, and merges with a redirect", async () => {
    const { db } = database;
    const admin = { discordId: "1", name: "Admin" };
    const [alpha] = await searchPeople(db, "Alpha Renamed");
    const [beta] = await searchPeople(db, "Beta");
    const alphaAliases = await db.select().from(personAliases).where(eq(personAliases.personId, alpha.personId));
    const forum = alphaAliases.find((alias) => alias.name === "Alpha")!;
    const discord = alphaAliases.find((alias) => alias.platform === "discord")!;

    expect(await removeAlias(db, forum.aliasId, admin)).toEqual({ error: expect.stringMatching(/Forum names/) });
    const moved = await moveAlias(db, forum.aliasId, null, admin);
    expect(moved).toMatchObject({ ok: true });
    const left = await db.select().from(personAliases).where(eq(personAliases.personId, alpha.personId));
    // Both forum names left together, so only the Discord name stays.
    expect(left.map((alias) => alias.name)).toEqual(["alpha_dc"]);
    const [renamed] = await db.select().from(people).where(eq(people.personId, alpha.personId));
    expect(renamed.displayName).toBe(discord.name);

    expect(await renamePerson(db, beta.personId, "Nobody", admin)).toEqual({ error: "Choose one of their names." });
    expect(await mergePeople(db, alpha.personId, beta.personId, admin)).toEqual({ ok: true });
    const directory = await loadPeople(db, { personIds: [alpha.personId] });
    expect(personById(directory, alpha.personId)?.personId).toBe(beta.personId);
    expect(personByName(directory, "alpha_dc")?.personId).toBe(beta.personId);
  });

  it("indexes a Case's Roles, and finds it by any name its people go by", async () => {
    const { db } = database;
    const admin = { discordId: "1", name: "Admin" };
    const now = new Date(Date.UTC(2031, 0, 1));
    await db.insert(threads).values({
      threadId: 50, nodeId: 141, title: "SampleOwner v. SampleNeighbour [2031] FCR 1", authorId: 10, authorName: "SampleLawyer",
      postedAt: now, lastPostAt: now, lastPostId: 500, firstPostId: 500, replyCount: 0, checkedAt: now,
    });
    await db.insert(posts).values({ postId: 500, threadId: 50, position: 0, authorId: 10, authorName: "SampleLawyer", postedAt: now, checkedAt: now });
    await db.insert(postVersions).values({
      postId: 500, message: "CIVIL ACTION\nSampleOwner\nPlaintiff\nv.\nSampleNeighbour\nDefendant", firstSeenAt: now, lastSeenAt: now,
    });
    await db.transaction((tx) => indexThread(tx, 50, true));

    const roles = await db.select().from(caseRoles).where(eq(caseRoles.threadId, 50)).orderBy(asc(caseRoles.caseRoleId));
    expect(roles.map((row) => [row.name, row.role, row.personId !== null])).toEqual([
      ["SampleOwner", "plaintiff", false],
      ["SampleNeighbour", "defendant", false],
      ["SampleLawyer", "plaintiff_counsel", true],
    ]);

    const lawyer = roles[2].personId!;
    await addAlias(db, lawyer, "discord", "lawyer_dc", admin);
    expect(await casesFor(db, { personIds: [lawyer] })).toEqual([50]);
    expect(await casesFor(db, { names: ["sampleowner"] })).toEqual([50]);
    await db.transaction((tx) => indexThread(tx, 50, true));
    const [title] = await db.select().from(searchEntries).where(and(eq(searchEntries.threadId, 50), eq(searchEntries.kind, "title")));
    expect(title.text).toContain("lawyer_dc");
  });
});
