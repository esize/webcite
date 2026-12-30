import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { authUsers, drafts, posts, postVersions, siteSettings, templates as templateRows, threads } from "@/db/schema";
import { toBbCode } from "@/drafting/bbcode";
import { getDraft } from "@/drafting/store";
import * as templates from "@/drafting/templates";
import { STARTER_TEMPLATES } from "@/drafting/starter-templates";
import { createTestDatabase } from "./database";

const NOW = new Date("2030-06-01T00:00:00Z");
const ADMIN = { discordId: "9", name: "Admin" };
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const input = (name: string, text: string) => ({
  name,
  description: "",
  kind: "motion",
  cardTag: "motion",
  forumIds: [],
  content: doc(text),
  isActive: true,
});

describe("templates", () => {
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
    await db().delete(drafts);
    await db().delete(templateRows);
    await db().delete(siteSettings);
    await db().delete(threads);
    await db().delete(authUsers);
    await db().insert(authUsers).values({ id: "alice", name: "alice", email: "alice@invalid", createdAt: NOW, updatedAt: NOW });
  });

  it("loads the starting templates once", async () => {
    await templates.ensureStarterTemplates(db());
    await templates.ensureStarterTemplates(db());
    const all = await templates.listTemplates(db());
    expect(all.map((template) => template.name)).toEqual(STARTER_TEMPLATES.map((template) => template.name));
    expect(await templates.listVersions(db(), all[0].id)).toMatchObject([{ createdByName: "WebCite" }]);
  });

  it("adds starting templates WebCite gained since, but not ones admins renamed or archived", async () => {
    const [first, ...added] = STARTER_TEMPLATES;
    await templates.saveTemplate(db(), ADMIN, null, { ...input(first.name, "Owned by admins"), isActive: false });
    await templates.ensureStarterTemplates(db());
    const all = await templates.listTemplates(db(), { includeArchived: true });
    expect(all.map((template) => template.name)).toEqual([first.name, ...added.map((template) => template.name)]);

    const willow = all.find((template) => template.name === "Willow Bill")!;
    await templates.saveTemplate(db(), ADMIN, willow.id, { ...willow, name: "Willow Act" });
    await templates.ensureStarterTemplates(db());
    expect(await templates.listTemplates(db(), { includeArchived: true })).toHaveLength(all.length);
  });

  it("gives complaints saved before charge, claim and sentence fields theirs, once, in their history", async () => {
    const ids: number[] = [];
    const starters = ["Criminal Action", "Civil Action"].map((name) => STARTER_TEMPLATES.find((template) => template.name === name)!);
    for (const starter of starters) {
      const old = JSON.parse(JSON.stringify(starter.content).replace(/"key":"(charge|claim|sentence)"/g, '"key":"text"'));
      const saved = await templates.saveTemplate(db(), ADMIN, null, { ...starter, forumIds: [], isActive: true, content: old });
      if (!("id" in saved) || !saved.id) throw new Error("not saved");
      ids.push(saved.id);
    }
    await templates.saveTemplate(db(), ADMIN, null, input("Motion", "Left alone"));

    expect(await templates.addClaimFields(db())).toBe(2);
    expect(await templates.addClaimFields(db())).toBe(0);
    for (const [index, starter] of starters.entries()) {
      expect((await templates.getTemplate(db(), ids[index]))?.content).toEqual(starter.content);
      expect(await templates.listVersions(db(), ids[index])).toMatchObject([{ createdByName: "WebCite" }, { createdByName: "Admin" }]);
    }
  });

  it("keeps a history and restores earlier versions as new ones", async () => {
    const created = await templates.saveTemplate(db(), ADMIN, null, input("Motion", "First"));
    if (!("id" in created) || !created.id) throw new Error("not saved");
    await templates.saveTemplate(db(), ADMIN, created.id, input("Motion", "Second"));
    const [latest, first] = await templates.listVersions(db(), created.id);
    expect(toBbCode((await templates.getTemplate(db(), created.id))!.content)).toBe("Second");

    await templates.restoreVersion(db(), ADMIN, created.id, first.versionId);
    expect(toBbCode((await templates.getTemplate(db(), created.id))!.content)).toBe("First");
    const history = await templates.listVersions(db(), created.id);
    expect(history).toHaveLength(3);
    expect(history[0]).toMatchObject({ restoredVersionId: first.versionId, createdByName: "Admin" });
    expect(latest.restoredVersionId).toBeNull();
  });

  it("refuses templates that aren't valid", async () => {
    expect(await templates.saveTemplate(db(), ADMIN, null, { ...input("x", "y"), kind: "spell" })).toHaveProperty("error");
    expect(await templates.saveTemplate(db(), ADMIN, null, { ...input("x", "y"), cardTag: "script" })).toHaveProperty("error");
    expect(await templates.saveTemplate(db(), ADMIN, null, { ...input("x", "y"), content: { type: "nope" } })).toHaveProperty("error");
  });

  it("starts a Draft that keeps its own copy of the template", async () => {
    await templates.ensureStarterTemplates(db());
    const motion = (await templates.listTemplates(db())).find((template) => template.name === "Motion")!;
    const caseDetails = { threadId: 5, title: "Sample v. Example", nodeId: 141, values: { court: "FEDERAL" }, lists: { facts: [], charges: [] } };
    await db().insert(threads).values({
      threadId: 5, nodeId: 141, title: "Sample v. Example", authorId: 1, authorName: "x", postedAt: NOW,
      lastPostAt: NOW, lastPostId: 1, firstPostId: 1, replyCount: 0, checkedAt: NOW,
    });
    const started = await templates.startDraft(db(), "alice", motion.id, { filerName: "Alice_MC", caseDetails });
    const draftId = started?.draftId;
    const draft = (await getDraft(db(), "alice", draftId!))!;
    expect(draft).toMatchObject({ title: "Motion: Sample v. Example", kind: "motion" });
    expect(toBbCode(draft.content)).toMatch(/^\[motion\]\nIN THE FEDERAL COURT OF THE COMMONWEALTH OF REDMONT\nMOTION TO \(DISMISS\)/);

    await templates.saveTemplate(db(), ADMIN, motion.id, input("Motion", "Changed"));
    expect((await getDraft(db(), "alice", draftId!))!.content).toEqual(draft.content);

    await templates.saveTemplate(db(), ADMIN, motion.id, { ...input("Motion", "Changed"), isActive: false });
    expect(await templates.startDraft(db(), "alice", motion.id, { filerName: null, caseDetails: null })).toBeNull();
  });

  it("warns once the Templates guide gets a version admins haven't checked", async () => {
    await db().insert(threads).values({
      threadId: templates.TEMPLATES_GUIDE_THREAD, nodeId: 19, title: "Templates", authorId: 1, authorName: "x",
      postedAt: NOW, lastPostAt: NOW, lastPostId: 1, firstPostId: 1, replyCount: 0, checkedAt: NOW,
    });
    await db().insert(posts).values({
      postId: 1, threadId: templates.TEMPLATES_GUIDE_THREAD, position: 0, authorId: 1, authorName: "x", postedAt: NOW, checkedAt: NOW,
    });
    const addVersion = (message: string) =>
      db().insert(postVersions).values({ postId: 1, message, firstSeenAt: NOW, lastSeenAt: NOW }).returning();
    await addVersion("first");
    expect(await templates.guideChange(db())).toBeNull();

    const [second] = await addVersion("second");
    expect(await templates.guideChange(db())).toMatchObject({ versionId: second.versionId });
    await templates.markGuideReviewed(db(), second.versionId);
    expect(await templates.guideChange(db())).toBeNull();
    await db().delete(threads).where(eq(threads.threadId, templates.TEMPLATES_GUIDE_THREAD));
  });
});
