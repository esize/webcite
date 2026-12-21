import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type BrowseFilters, browseDocuments, browseFacets } from "@/content/browse";
import { corrections } from "@/db/schema";
import { createFileStore } from "@/sync/files";
import type { SyncScope } from "@/sync/scope";
import { runSync } from "@/sync/sync";
import { createXenForoClient } from "@/xenforo/client";
import { createTestDatabase } from "./database";
import { API_KEY, createFakeForum, USER_ID } from "./fake-forum";

const scope: SyncScope = {
  forums: new Map([
    [36, "legislation"],
    [2003, "legislation"],
    [79, "executive_order"],
    [141, "court"],
    [140, "court"],
    [2059, "court"],
    [2072, "town"],
    [2123, "town"],
  ]),
  threads: new Map([[8800, 116]]),
};
const actUrl = "https://www.democracycraft.net/threads/sample-harbour-act.1/";

describe("browse", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let directory: string;
  let time = Date.parse("2029-12-01T00:00:00Z");

  const browse = (filters: BrowseFilters) => browseDocuments(database.db, filters);
  const ids = async (filters: BrowseFilters) =>
    (await browse(filters)).rows.map((row) => row.threadId);

  beforeAll(async () => {
    database = await createTestDatabase();
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    directory = await mkdtemp(path.join(tmpdir(), "webcite-browse-"));

    const forum = createFakeForum();
    forum.addThread({ id: 1, nodeId: 36, title: "Sample Harbour Act", prefix: "Act of Congress" });
    forum.addPost({ id: 10, threadId: 1, message: "1 - Fees\n(1) Boats pay a fee." });
    forum.addThread({ id: 2, nodeId: 36, title: "Sample Lighthouse Act", prefix: "Repealed" });
    forum.addPost({ id: 20, threadId: 2, message: "1 - Lights\n(1) Lights stay on." });
    forum.addThread({ id: 3, nodeId: 2003, title: "Sample Harbour Fees Amendment Act", prefix: "Act of Congress" });
    forum.addPost({ id: 30, threadId: 3, message: `1 - Amendment\n(1) The [URL='${actUrl}']Sample Harbour Act[/URL] is amended.` });
    forum.addThread({ id: 4, nodeId: 141, title: "Alpha v. Beta [2031] FCR 7" });
    forum.addPost({ id: 40, threadId: 4, message: `[case]Beta broke the [URL='${actUrl}']Sample Harbour Act[/URL].[/case]` });
    forum.addPost({ id: 41, threadId: 4, message: "[verdict]The court finds for the plaintiff.[/verdict]" });
    forum.addThread({ id: 5, nodeId: 140, title: "Gamma v. Delta [2031] SCR 2" });
    forum.addPost({ id: 50, threadId: 5, message: "[case]As in [2031] FCR 7, Delta must pay.[/case]" });
    forum.addThread({ id: 6, nodeId: 2059, title: "Appeal of Alpha v. Beta [2031] FCR 7" });
    forum.addPost({ id: 60, threadId: 6, message: "[appeal]Beta appeals [2031] FCR 7.[/appeal]" });
    forum.addThread({ id: 7, nodeId: 79, title: "Sample Executive Order", prefix: "Active" });
    forum.addPost({ id: 70, threadId: 7, message: "1 - Order\n(1) Ports open." });
    forum.addThread({ id: 8, nodeId: 2072, title: "Example Gardens Act", prefix: "Act of Council" });
    forum.addPost({ id: 80, threadId: 8, message: "1 - Gardens\n(1) Gardens stay green." });
    forum.addThread({ id: 9, nodeId: 2123, title: "Example Bells Act", prefix: "Act of Council" });
    forum.addPost({ id: 90, threadId: 9, message: "1 - Bells\n(1) Bells ring at noon." });
    forum.addThread({ id: 8800, nodeId: 116, title: "Example Town Bylaws", prefix: "Bylaws" });
    forum.addPost({ id: 880, threadId: 8800, message: "Residents keep their lawns tidy." });

    await runSync(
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
  });

  afterAll(async () => {
    await database?.drop();
    await rm(directory, { recursive: true, force: true });
  });

  it("sorts newest first by default, and also oldest, A to Z and most cited", async () => {
    expect(await ids({ collection: "legislation" })).toEqual([3, 2, 1]);
    expect(await ids({ collection: "legislation", sort: "oldest" })).toEqual([1, 2, 3]);
    expect(await ids({ collection: "legislation", sort: "title" })).toEqual([1, 3, 2]);
    const cited = await browse({ collection: "legislation", sort: "cited" });
    expect(cited.rows.map((row) => [row.threadId, row.citedBy])).toEqual([
      [1, 2],
      [3, 0],
      [2, 0],
    ]);
    // A Case named by its case number counts. An appeal's title repeats that number, but doesn't use it.
    const cases = await browse({ collection: "court", sort: "cited" });
    expect(cases.rows.map((row) => [row.threadId, row.citedBy])).toEqual([
      [4, 1],
      [6, 0],
      [5, 0],
    ]);
  });

  it("filters by title, year, forum and status, with a total", async () => {
    const harbour = await browse({ collection: "legislation", title: "harbour" });
    expect(harbour.total).toBe(2);
    expect(await ids({ collection: "legislation", title: "100%" })).toEqual([]);
    expect(await ids({ collection: "legislation", year: 2019 })).toEqual([]);
    expect((await ids({ collection: "legislation", year: 2020 })).length).toBe(3);
    expect(await ids({ collection: "legislation", forum: 2003 })).toEqual([3]);
    expect(await ids({ collection: "legislation", status: "Repealed" })).toEqual([2]);
    expect(await ids({ collection: "executive_order", status: "Active" })).toEqual([7]);
  });

  it("uses an admin's status and title", async () => {
    await database.db.insert(corrections).values([
      { threadId: 1, field: "status", value: { status: "Repealed" }, createdByDiscordId: "1", createdByName: "Admin", createdAt: new Date() },
      { threadId: 1, field: "title", value: { title: "Zebra Act", forumTitle: "Sample Harbour Act" }, createdByDiscordId: "1", createdByName: "Admin", createdAt: new Date() },
    ]);
    expect(await ids({ collection: "legislation", status: "Repealed" })).toEqual([2, 1]);
    expect(await ids({ collection: "legislation", sort: "title" })).toEqual([3, 2, 1]);
    const facets = await browseFacets(database.db, { collection: "legislation" }, ["status", "year", "forum"]);
    expect(facets.status).toEqual(new Map([["Repealed", 2], ["Act of Congress", 1]]));
    expect(facets.year).toEqual(new Map([["2020", 3]]));
    expect(facets.forum).toEqual(new Map([["36", 2], ["2003", 1]]));
  });

  it("lists every collection together, counting each against the others' filters", async () => {
    expect((await ids({})).toSorted((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 8800]);
    expect(await ids({ title: "sample", sort: "title" })).toEqual([7, 3, 2]);
    const facets = await browseFacets(database.db, { collection: "court", court: "Supreme Court", title: "v." }, ["collection", "court", "appealed"]);
    // Collections count the title only; each Case filter counts against the rest.
    expect(facets.collection).toEqual(new Map([["court", 3]]));
    expect(facets.court).toEqual(new Map([["Federal Court", 1], ["Supreme Court", 2]]));
    expect(facets.appealed).toEqual(new Map([["no", 2]]));
  });

  it("lists each Town's Acts of Council with its bylaws, filtered by Town", async () => {
    expect((await ids({ collection: "town" })).toSorted((a, b) => a - b)).toEqual([8, 9, 8800]);
    expect((await ids({ collection: "town", town: "oakridge" })).toSorted((a, b) => a - b)).toEqual([8, 8800]);
    const facets = await browseFacets(database.db, { collection: "town" }, ["collection", "town"]);
    expect(facets.collection?.get("town")).toBe(3);
    expect(facets.town).toEqual(new Map([["oakridge", 2], ["aventura", 1]]));
  });

  it("filters Cases by court, type, outcome and appealed", async () => {
    expect(await ids({ collection: "court", court: "Supreme Court" })).toEqual([6, 5]);
    expect(await ids({ collection: "court", caseType: "appeal" })).toEqual([6]);
    expect(await ids({ collection: "court", outcome: "plaintiff" })).toEqual([4]);
    expect(await ids({ collection: "court", appealed: true })).toEqual([4]);
    expect(await ids({ collection: "court", appealed: false })).toEqual([6, 5]);
  });
});
