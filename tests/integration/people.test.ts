import { and, asc, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { caseRoles, people, personAliases, posts, postVersions, searchEntries, threads } from "@/db/schema";
import {
  addAlias,
  casesFor,
  createPerson,
  mergePeople,
  moveAlias,
  removeAlias,
  renamePerson,
  searchPeople,
  splitPerson,
  unsplitPerson,
} from "@/admin/people";
import { loadPeople } from "@/content/load-people";
import { listPeople, listUnlinkedNames } from "@/content/people-list";
import { personById, personByName } from "@/content/people";
import { createOrganizations } from "@/sync/organizations";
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

  it("lists everyone not merged away, with their Cases and other names", async () => {
    const { db } = database;
    const all = await listPeople(db, {});
    expect(all.total).toBe(all.rows.length);
    expect(all.rows[0]).toMatchObject({ displayName: "SampleLawyer", kind: "individual", cases: 1, otherNames: ["lawyer_dc"] });
    expect(all.rows.filter((row) => row.displayName === "Alpha")).toHaveLength(1);

    const byName = await listPeople(db, { sort: "name" });
    const names = byName.rows.map((row) => row.displayName.toLowerCase());
    expect(names).toEqual([...names].sort());

    expect((await listPeople(db, { kind: "organization" })).rows.map((row) => row.displayName)).toEqual(["Commonwealth of Sample"]);
    expect((await listPeople(db, { name: "LAWYER_D" })).rows.map((row) => row.displayName)).toEqual(["SampleLawyer"]);
    expect(await listPeople(db, { name: "50%" })).toEqual({ rows: [], total: 0 });
  });

  it("makes organization Persons from unlinked Case names and lists the names left", async () => {
    const { db } = database;
    const now = new Date(Date.UTC(2031, 1, 1));
    const cases = [
      { threadId: 51, postId: 510, plaintiff: "The Sample Bank, Inc", defendant: "Sampleton Law Firm" },
      { threadId: 52, postId: 520, plaintiff: "Sample Bank", defendant: "SampleOwner" },
    ];
    for (const item of cases) {
      await db.insert(threads).values({
        threadId: item.threadId, nodeId: 141, title: `${item.plaintiff} v. ${item.defendant} [2031] FCR ${item.threadId}`, authorId: 10,
        authorName: "SampleLawyer", postedAt: now, lastPostAt: now, lastPostId: item.postId, firstPostId: item.postId, replyCount: 0, checkedAt: now,
      });
      await db.insert(posts).values({ postId: item.postId, threadId: item.threadId, position: 0, authorId: 10, authorName: "SampleLawyer", postedAt: now, checkedAt: now });
      await db.insert(postVersions).values({
        postId: item.postId, message: `CIVIL ACTION\n${item.plaintiff}\nPlaintiff\nv.\n${item.defendant}\nDefendant`, firstSeenAt: now, lastSeenAt: now,
      });
      await db.transaction((tx) => indexThread(tx, item.threadId, true));
    }

    expect((await createOrganizations(db)).sort()).toEqual(["Sample Bank", "Sampleton Law Firm"]);
    expect(await createOrganizations(db)).toEqual([]);

    const organizations = await listPeople(db, { kind: "organization" });
    expect(organizations.rows.map(({ displayName, cases, otherNames }) => ({ displayName, cases, otherNames }))).toEqual([
      { displayName: "Sample Bank", cases: 2, otherNames: ["The Sample Bank, Inc"] },
      { displayName: "Sampleton Law Firm", cases: 1, otherNames: [] },
      { displayName: "Commonwealth of Sample", cases: 0, otherNames: [] },
    ]);

    const unlinked = await listUnlinkedNames(db, {});
    expect(unlinked).toEqual({ rows: [{ name: "SampleOwner", cases: 2 }, { name: "SampleNeighbour", cases: 1 }], total: 2 });
    expect((await listUnlinkedNames(db, { name: "neigh", sort: "name" })).rows.map((row) => row.name)).toEqual(["SampleNeighbour"]);
  });

  it("splits a name that covers two parties, and undoes it", async () => {
    const { db } = database;
    const admin = { discordId: "1", name: "Admin" };
    const now = new Date(Date.UTC(2031, 2, 1));
    await db.insert(threads).values({
      threadId: 53, nodeId: 141, title: "SampleOwner v. Town of Sample and Sample Bank [2031] FCR 53", authorId: 10,
      authorName: "SampleLawyer", postedAt: now, lastPostAt: now, lastPostId: 530, firstPostId: 530, replyCount: 0, checkedAt: now,
    });
    await db.insert(posts).values({ postId: 530, threadId: 53, position: 0, authorId: 10, authorName: "SampleLawyer", postedAt: now, checkedAt: now });
    await db.insert(postVersions).values({
      postId: 530, message: "CIVIL ACTION\nSampleOwner\nPlaintiff\nv.\nTown of Sample and Sample Bank\nDefendant", firstSeenAt: now, lastSeenAt: now,
    });
    await db.transaction((tx) => indexThread(tx, 53, true));
    expect(await createOrganizations(db)).toEqual(["Town of Sample and Sample Bank"]);

    const [joint] = await searchPeople(db, "Town of Sample and Sample Bank");
    const [bank] = await searchPeople(db, "Sample Bank");
    const town = await createPerson(db, { name: "Town of Sample", platform: "legal", kind: "organization" }, admin);
    const defendants = async () =>
      (await db.select().from(caseRoles).where(and(eq(caseRoles.threadId, 53), eq(caseRoles.role, "defendant"))).orderBy(asc(caseRoles.caseRoleId))).map(
        (row) => row.personId,
      );
    const rebuild = async (personIds: number[]) => {
      for (const threadId of await casesFor(db, { personIds })) await db.transaction((tx) => indexThread(tx, threadId, true));
    };
    expect(await defendants()).toEqual([joint.personId]);

    expect(await splitPerson(db, joint.personId, [bank.personId], admin)).toEqual({ error: "Choose at least two Persons." });
    const cases = await casesFor(db, { personIds: [joint.personId] });
    expect(await splitPerson(db, joint.personId, [town.personId, bank.personId], admin)).toEqual({ ok: true });
    for (const threadId of cases) await db.transaction((tx) => indexThread(tx, threadId, true));
    expect(await defendants()).toEqual([town.personId, bank.personId]);
    expect((await listPeople(db, { name: "Town of Sample and" })).rows).toEqual([]);
    expect(await searchPeople(db, "Town of Sample and")).toEqual([]);
    expect(await mergePeople(db, joint.personId, bank.personId, admin)).toEqual({ error: "That Person isn't available." });

    expect(await unsplitPerson(db, joint.personId, admin)).toEqual({ ok: true });
    await rebuild([town.personId]);
    expect(await defendants()).toEqual([joint.personId]);
    expect(await unsplitPerson(db, joint.personId, admin)).toEqual({ error: "That Person isn't split." });
  });
});
