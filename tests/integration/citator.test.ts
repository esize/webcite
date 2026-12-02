import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import { corrections } from "@/db/schema";
import { createFileStore } from "@/sync/files";
import type { SyncScope } from "@/sync/scope";
import { runSync } from "@/sync/sync";
import { createXenForoClient } from "@/xenforo/client";
import { createTestDatabase } from "./database";
import { API_KEY, createFakeForum, USER_ID } from "./fake-forum";

const current = vi.hoisted(() => ({ db: undefined as Db | undefined }));
vi.mock("@/db/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/db/client")>()),
  getDb: () => current.db,
}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/auth/access", () => ({ requireReader: async () => ({ isAdmin: false }) }));

const { loadAmendedBy, loadCitingDocuments, loadDocuments } = await import("@/content/citator");
const { loadThread } = await import("@/content/documents");

const scope: SyncScope = {
  forums: new Map([
    [36, "legislation"],
    [2003, "legislation"],
    [141, "court"],
  ]),
  threads: new Map(),
};
const actUrl = "https://www.democracycraft.net/threads/sample-harbour-act.1/";

describe("Citator", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let directory: string;
  let time = Date.parse("2030-01-01T00:00:00Z");

  beforeAll(async () => {
    database = await createTestDatabase();
    current.db = database.db;
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    directory = await mkdtemp(path.join(tmpdir(), "webcite-citator-"));

    const forum = createFakeForum();
    forum.addThread({ id: 1, nodeId: 36, title: "Sample Harbour Act" });
    forum.addPost({ id: 10, threadId: 1, message: "1 - Fees\n(1) Boats pay a harbour fee." });
    forum.addThread({ id: 2, nodeId: 36, title: "Sample Lighthouse Act" });
    forum.addPost({ id: 20, threadId: 2, message: "1 - Lights\n(1) Lighthouses stay lit." });
    forum.addThread({ id: 3, nodeId: 2003, title: "Sample Harbour Fees Amendment Act" });
    forum.addPost({ id: 30, threadId: 3, message: `1 - Amendment\n(1) The [URL='${actUrl}']Sample Harbour Act[/URL] is amended.` });
    forum.addThread({ id: 4, nodeId: 141, title: "Alpha v. Beta [2031] FCR 7" });
    forum.addPost({ id: 40, threadId: 4, message: `[case]Beta broke the [URL='${actUrl}']Sample Harbour Act[/URL].[/case]` });
    forum.addPost({ id: 41, threadId: 4, message: `[verdict]Under the [URL='${actUrl}']Sample Harbour Act[/URL], Beta must pay.[/verdict]` });
    forum.addThread({ id: 5, nodeId: 141, title: "Gamma v. Delta [2031] FCR 9" });
    forum.addPost({ id: 50, threadId: 5, message: "[case]As in [2031] FCR 7 and [2031] FCR 8, Delta must pay.[/case]" });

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

  const correctAmends = (threadIds: number[]) =>
    database.db.insert(corrections).values({
      threadId: 3,
      field: "amends",
      value: { threadIds },
      createdByDiscordId: "1",
      createdByName: "Admin",
      createdAt: new Date(),
    });

  it("marks citing filings that are Decisions", async () => {
    const citing = await loadCitingDocuments(1, "Sample Harbour Act");
    const sampleCase = citing.find((document) => document.threadId === 4);
    expect(sampleCase?.court).toBe("Federal Court");
    expect(sampleCase?.filings.map((filing) => [filing.postId, filing.isDecision])).toEqual([
      [41, true],
      [40, false],
    ]);
  });

  it("links case numbers in posts to the one Case that uses them", async () => {
    const result = await loadThread(5);
    if (result.status !== "ok") throw new Error("missing");
    expect(result.internalLinks.caseNumbers).toEqual(new Map([["[2031] FCR 7", "/threads/4"]]));
  });

  it("finds amendment bills from their links, and follows an admin's Amends list", async () => {
    const amendedBy = async (threadId: number) =>
      (await loadAmendedBy(threadId, await loadCitingDocuments(threadId, ""))).map((item) => item.threadId);
    expect(await amendedBy(1)).toEqual([3]);
    expect(await amendedBy(2)).toEqual([]);

    await correctAmends([2]);
    expect(await amendedBy(1)).toEqual([]);
    expect(await amendedBy(2)).toEqual([3]);
    expect(await loadDocuments([2, 1])).toEqual([
      { threadId: 2, title: "Sample Lighthouse Act" },
      { threadId: 1, title: "Sample Harbour Act" },
    ]);
  });
});
