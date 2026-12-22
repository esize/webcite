import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { authAccounts, authUsers, bookmarks, draftImages, drafts as draftRows, favoriteTemplates, memberAccess, savedCitations, templates, threads } from "@/db/schema";
import * as editors from "@/drafting/editors";
import { readImage, saveImage } from "@/drafting/images";
import * as drafts from "@/drafting/store";
import { decodeDraft, encodeDraft } from "@/drafting/ydoc";
import * as store from "@/reader/store";
import { DELETE_AFTER_MS, deleteFormerMembers } from "@/sync/store";
import { createTestDatabase } from "./database";

const NOW = new Date("2030-06-01T00:00:00Z");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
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
    await db().delete(templates);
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

  it("puts back a removed bookmark or citation with its note and place", async () => {
    await store.toggleBookmark(db(), "alice", 1);
    await store.setBookmarkNote(db(), "alice", 1, "Check section 2");
    await store.saveCitation(db(), "alice", { threadId: 1, citation, href: "/threads/1#p1" });
    await store.saveCitation(db(), "alice", { threadId: 2, citation, href: "/threads/2" });
    const before = await store.listSavedCitations(db(), "alice");
    const [bookmarkBefore] = await store.listBookmarks(db(), "alice");

    const bookmark = await store.removeBookmark(db(), "alice", 1);
    const removed = await store.removeCitation(db(), "alice", before[1].id);
    expect(await store.listBookmarks(db(), "alice")).toEqual([]);
    expect(await store.listSavedCitations(db(), "alice")).toHaveLength(1);

    await store.restoreBookmark(db(), "alice", bookmark!);
    await store.restoreCitation(db(), "alice", removed!);
    expect(await store.listBookmarks(db(), "alice")).toEqual([bookmarkBefore]);
    const after = await store.listSavedCitations(db(), "alice");
    expect(after).toEqual(before.map((item) => ({ ...item, id: expect.any(Number) })));
  });

  it("removes only the Reader's own items", async () => {
    await store.toggleBookmark(db(), "alice", 1);
    expect(await store.removeBookmark(db(), "bob", 1)).toBeNull();
    expect(await store.listBookmarks(db(), "alice")).toHaveLength(1);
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
    await store.setFavoriteTemplate(db(), "alice", await addTemplate("Motion"), true);
    expect(await store.getFilingName(db(), "alice")).toBe("Alice_MC");

    const lostAccess = new Date(NOW.getTime() - 31 * 24 * 60 * 60 * 1000);
    await db().update(memberAccess).set({ isReader: false, checkedAt: lostAccess }).where(eq(memberAccess.discordId, "1"));
    await deleteFormerMembers(db(), NOW);

    expect(await db().select().from(bookmarks)).toEqual([]);
    expect(await db().select().from(savedCitations)).toEqual([]);
    expect(await db().select().from(favoriteTemplates)).toEqual([]);
    expect(await store.getFilingName(db(), "alice")).toBeNull();
  });

  const addTemplate = async (name: string, isActive = true) => {
    const [row] = await db()
      .insert(templates)
      .values({ name, kind: "motion", content: { type: "doc", content: [{ type: "paragraph" }] }, isActive, updatedAt: NOW })
      .returning({ id: templates.templateId });
    return row.id;
  };

  it("keeps each Reader's favorite templates, in the order chosen, and only active ones", async () => {
    const motion = await addTemplate("Motion");
    const bill = await addTemplate("Bill");
    const archived = await addTemplate("Old Bill", false);
    expect(await store.setFavoriteTemplate(db(), "alice", motion, true)).toBe(true);
    expect(await store.setFavoriteTemplate(db(), "alice", bill, true)).toBe(true);
    expect(await store.setFavoriteTemplate(db(), "alice", bill, true)).toBe(true);
    expect(await store.setFavoriteTemplate(db(), "alice", archived, true)).toBe(false);
    expect((await store.listFavoriteTemplates(db(), "alice")).map((item) => item.name)).toEqual(["Motion", "Bill"]);
    expect(await store.listFavoriteTemplates(db(), "bob")).toEqual([]);

    expect(await store.setFavoriteTemplate(db(), "alice", bill, false)).toBe(false);
    expect((await store.listFavoriteTemplates(db(), "alice")).map((item) => item.name)).toEqual(["Motion"]);
    await db().update(templates).set({ isActive: false }).where(eq(templates.templateId, motion));
    expect(await store.listFavoriteTemplates(db(), "alice")).toEqual([]);

    await db().delete(templates).where(eq(templates.templateId, motion));
    expect(await db().select().from(favoriteTemplates)).toEqual([]);
  });

  it("exports everything one Reader saved", async () => {
    await store.toggleBookmark(db(), "alice", 2);
    await store.setFilingName(db(), "alice", "Alice_MC");
    await store.setFavoriteTemplate(db(), "alice", await addTemplate("Motion"), true);
    const data = await store.exportReaderData(db(), "alice");
    expect(data).toMatchObject({ version: 4, filingName: "Alice_MC", bookmarks: [{ threadId: 2 }], citations: [], favoriteTemplates: [{ name: "Motion" }] });
  });

  describe("Drafts", () => {
    const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }] };

    it("starts with a shared document holding its title and text", async () => {
      const id = await drafts.createDraft(db(), "alice", "  Motion ", content);
      const shared = await drafts.getDraftDoc(db(), id);
      expect(shared?.userId).toBe("alice");
      expect(decodeDraft(shared!.ydoc)).toMatchObject({ title: "Motion", content });
    });

    it("keeps what the collab server stores, with the title and JSON read from it", async () => {
      const id = await drafts.createDraft(db(), "alice", "Motion");
      const ydoc = encodeDraft("Renamed", content);
      expect(await drafts.storeDraftDoc(db(), id, ydoc, decodeDraft(ydoc))).toBe(true);
      expect(await drafts.getDraft(db(), "alice", id)).toMatchObject({ title: "Renamed", content });
      expect(decodeDraft((await drafts.getDraftDoc(db(), id))!.ydoc).title).toBe("Renamed");
    });

    it("refuses content the editor can't open", async () => {
      const id = await drafts.createDraft(db(), "alice", "Motion", content);
      const bad = { type: "doc", content: [{ type: "script", text: "x" }] };
      expect(await drafts.storeDraftDoc(db(), id, encodeDraft("x", { type: "doc", content: [] }), { title: "x", content: bad })).toBe(false);
      expect(await drafts.getDraft(db(), "alice", id)).toMatchObject({ title: "Motion", content });
      expect(drafts.isValidContent({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x".repeat(600_000) }] }] })).toBe(false);
    });

    it("keeps each Reader's Drafts private", async () => {
      const id = await drafts.createDraft(db(), "alice", "Motion");
      expect(await drafts.getDraft(db(), "bob", id)).toBeNull();
      expect(await drafts.duplicateDraft(db(), "bob", id)).toBeNull();
      await drafts.deleteDraft(db(), "bob", id);
      await drafts.setFiled(db(), "bob", id, true);
      expect(await drafts.listDrafts(db(), "alice")).toMatchObject([{ id, filedAt: null }]);
    });

    it("duplicates, files and deletes, and exports with BBCode", async () => {
      const id = await drafts.createDraft(db(), "alice", "Motion", content);
      const copy = await drafts.duplicateDraft(db(), "alice", id);
      await drafts.setFiled(db(), "alice", id, true);
      await drafts.deleteDraft(db(), "alice", copy!);
      const [only] = await drafts.listDrafts(db(), "alice");
      expect(only.filedAt).not.toBeNull();
      expect((await store.exportReaderData(db(), "alice")).drafts).toMatchObject([{ title: "Motion", bbcode: "Hello" }]);
    });

    it("shares by a link that stops working when sharing stops or access is lost", async () => {
      const id = await drafts.createDraft(db(), "alice", "Motion", content);
      expect(await drafts.setShared(db(), "bob", id, true)).toBeNull();
      const token = await drafts.setShared(db(), "alice", id, true);
      expect(token).toMatch(/^[\w-]{32}$/);
      expect(await drafts.getSharedDraft(db(), token!)).toMatchObject({ id, title: "Motion", content });
      expect(await drafts.getDraft(db(), "alice", id)).toMatchObject({ shareToken: token });

      const again = await drafts.setShared(db(), "alice", id, true);
      expect(again).not.toBe(token);
      expect(await drafts.getSharedDraft(db(), token!)).toBeNull();

      await db().update(memberAccess).set({ isReader: false }).where(eq(memberAccess.discordId, "1"));
      expect(await drafts.getSharedDraft(db(), again!)).toBeNull();
      await db().update(memberAccess).set({ isReader: true }).where(eq(memberAccess.discordId, "1"));
      expect(await drafts.getSharedDraft(db(), again!)).toMatchObject({ id });

      expect(await drafts.setShared(db(), "alice", id, false)).toBeNull();
      expect(await drafts.getSharedDraft(db(), again!)).toBeNull();
      expect(await drafts.getSharedDraft(db(), "not-a-token")).toBeNull();
    });

    it("copies a shared Draft for another Reader, with its own images", async () => {
      const id = await drafts.createDraft(db(), "alice", "Motion");
      const other = await drafts.createDraft(db(), "alice", "Other");
      const shown = await saveImage(db(), "alice", id, PNG);
      const elsewhere = await saveImage(db(), "alice", other, PNG);
      if (!("imageId" in shown) || !("imageId" in elsewhere)) throw new Error("Image not saved");
      const image = (imageId: number) => ({ type: "draftImage", attrs: { imageId, alt: "" } });
      const withImages = { type: "doc", content: [image(shown.imageId), image(elsewhere.imageId)] };
      await drafts.storeDraftDoc(db(), id, encodeDraft("Motion", withImages), { title: "Motion", content: withImages });
      const token = await drafts.setShared(db(), "alice", id, true);

      const copyId = await drafts.copySharedDraft(db(), "bob", token!);
      const copy = await drafts.getDraft(db(), "bob", copyId!);
      expect(copy).toMatchObject({ title: "Copy of Motion", shareToken: null });
      // Only the image the shared page shows is copied; the other Draft's isn't.
      const [copied, dropped] = copy!.content.content!;
      expect(dropped.attrs?.imageId).toBeNull();
      // The copy's shared document points at its own copy of the image too.
      expect(decodeDraft((await drafts.getDraftDoc(db(), copyId!))!.ydoc).content.content![0].attrs?.imageId).toBe(copied.attrs?.imageId);
      const [row] = await db().select().from(draftImages).where(eq(draftImages.imageId, copied.attrs?.imageId));
      expect(row).toMatchObject({ userId: "bob", draftId: copyId });

      await drafts.deleteDraft(db(), "alice", id);
      expect(await db().select().from(draftImages).where(eq(draftImages.draftId, copyId!))).toHaveLength(1);
      expect(await drafts.copySharedDraft(db(), "bob", token!)).toBeNull();
    });

    it("are deleted with the Reader's login records", async () => {
      await drafts.createDraft(db(), "alice", "Motion");
      await db().delete(authUsers).where(eq(authUsers.id, "alice"));
      expect(await db().select().from(draftRows)).toEqual([]);
    });
  });

  describe("Draft editors", () => {
    /** A Draft of Alice's that Bob joined by its edit link. */
    async function sharedDraft() {
      const id = await drafts.createDraft(db(), "alice", "Motion");
      const token = await editors.setEditable(db(), "alice", id, true);
      expect(await editors.joinDraft(db(), "bob", token!)).toEqual({ draftId: id });
      return { id, token: token! };
    }

    /** The Drafts whose access changed, as the collab server hears of it. */
    async function listenForAccess() {
      const heard: string[] = [];
      const listening = await db().$client.listen("draft_access", (id) => heard.push(id));
      return { heard, stop: () => listening.unlisten() };
    }

    const until = async (check: () => boolean) => {
      for (let tries = 0; tries < 100 && !check(); tries += 1) await new Promise((resolve) => setTimeout(resolve, 20));
      expect(check()).toBe(true);
    };

    it("lets Readers join by the edit link, until the owner turns it off or makes a new one", async () => {
      const id = await drafts.createDraft(db(), "alice", "Motion");
      expect(await editors.setEditable(db(), "bob", id, true)).toBeNull();
      const token = await editors.setEditable(db(), "alice", id, true);
      expect(token).toMatch(/^[\w-]{32}$/);
      expect(await editors.getJoinable(db(), token!)).toMatchObject({ id, title: "Motion", owner: { id: "alice", name: "alice" } });

      // The owner opening their own link changes nothing.
      expect(await editors.joinDraft(db(), "alice", token!)).toEqual({ draftId: id });
      expect(await editors.listEditors(db(), id)).toEqual([]);

      expect(await editors.joinDraft(db(), "bob", token!)).toEqual({ draftId: id });
      expect(await editors.joinDraft(db(), "bob", token!)).toEqual({ draftId: id });
      expect(await editors.listEditors(db(), id)).toEqual([{ id: "bob", name: "bob", image: null }]);
      expect(await drafts.getDraft(db(), "bob", id)).toMatchObject({ role: "editor", owner: { id: "alice" }, editToken: null, shareToken: null });
      expect(await drafts.getDraft(db(), "alice", id)).toMatchObject({ role: "owner", editToken: token });
      expect(await editors.listSharedDrafts(db(), "bob")).toMatchObject([{ id, title: "Motion", owner: "alice" }]);
      expect(await editors.listSharedDrafts(db(), "alice")).toEqual([]);

      // A new link stops joins by the old one, but Bob keeps editing.
      const renewed = await editors.setEditable(db(), "alice", id, true);
      expect(await editors.joinDraft(db(), "bob", token!)).toHaveProperty("error");
      expect(await drafts.draftRole(db(), "bob", id)).toBe("editor");
      expect(await editors.setEditable(db(), "alice", id, false)).toBeNull();
      expect(await editors.getJoinable(db(), renewed!)).toBeNull();
      expect(await editors.getJoinable(db(), "not-a-token")).toBeNull();
    });

    it("stops joins at 20 editors", async () => {
      const id = await drafts.createDraft(db(), "alice", "Motion");
      const token = await editors.setEditable(db(), "alice", id, true);
      for (let n = 0; n < editors.EDITORS_MAX; n += 1) {
        await db().insert(authUsers).values({ id: `reader${n}`, name: `Reader ${n}`, email: `reader${n}@invalid`, createdAt: NOW, updatedAt: NOW });
        expect(await editors.joinDraft(db(), `reader${n}`, token!)).toEqual({ draftId: id });
      }
      expect(await editors.joinDraft(db(), "bob", token!)).toEqual({ error: "A draft can have up to 20 editors." });
    });

    it("lets editors add images and copy the Draft, but only the owner manages it", async () => {
      const { id } = await sharedDraft();
      const pasted = await saveImage(db(), "bob", id, PNG);
      if (!("imageId" in pasted)) throw new Error("Image not saved");
      // The image belongs to the Draft, so it is the owner's, and both can see it.
      const [row] = await db().select().from(draftImages).where(eq(draftImages.imageId, pasted.imageId));
      expect(row).toMatchObject({ userId: "alice", draftId: id });
      expect(await readImage(db(), "alice", pasted.imageId)).not.toBeNull();
      expect(await readImage(db(), "bob", pasted.imageId)).not.toBeNull();
      expect(await readImage(db(), "carol", pasted.imageId)).toBeNull();

      const withImage = { type: "doc", content: [{ type: "draftImage", attrs: { imageId: pasted.imageId, alt: "" } }] };
      await drafts.storeDraftDoc(db(), id, encodeDraft("Motion", withImage), { title: "Motion", content: withImage });
      const copyId = await drafts.duplicateDraft(db(), "bob", id);
      const copy = await drafts.getDraft(db(), "bob", copyId!);
      expect(copy).toMatchObject({ title: "Copy of Motion", role: "owner" });
      const [copied] = await db().select().from(draftImages).where(eq(draftImages.draftId, copyId!));
      expect(copied).toMatchObject({ userId: "bob", imageId: copy!.content.content![0].attrs?.imageId });

      await drafts.setFiled(db(), "bob", id, true);
      expect(await drafts.setShared(db(), "bob", id, true)).toBeNull();
      expect(await editors.setEditable(db(), "bob", id, true)).toBeNull();
      expect(await editors.transferOwnership(db(), "bob", id, "bob")).toBe(false);
      await drafts.deleteDraft(db(), "bob", id);
      expect(await drafts.getDraft(db(), "alice", id)).toMatchObject({ filedAt: null, shareToken: null });
    });

    it("removes editors, and lets them leave, telling the collab server each time", async () => {
      const access = await listenForAccess();
      try {
        const { id, token } = await sharedDraft();
        expect(await editors.removeEditor(db(), "bob", id, "bob")).toBe(false);
        expect(await editors.removeEditor(db(), "alice", id, "bob")).toBe(true);
        expect(await drafts.getDraft(db(), "bob", id)).toBeNull();
        await until(() => access.heard.length === 1);

        await editors.joinDraft(db(), "bob", token);
        expect(await editors.leaveDraft(db(), "bob", id)).toBe(true);
        expect(await drafts.draftRole(db(), "bob", id)).toBeNull();
        await until(() => access.heard.length === 2);

        await drafts.deleteDraft(db(), "alice", id);
        await until(() => access.heard.length === 3);
        expect(access.heard).toEqual([String(id), String(id), String(id)]);
      } finally {
        await access.stop();
      }
    });

    it("hands the Draft and its images to an editor, keeping the old owner as an editor", async () => {
      const { id } = await sharedDraft();
      await saveImage(db(), "alice", id, PNG);
      expect(await editors.transferOwnership(db(), "alice", id, "carol")).toBe(false);
      expect(await editors.transferOwnership(db(), "alice", id, "bob")).toBe(true);
      expect(await drafts.getDraft(db(), "bob", id)).toMatchObject({ role: "owner" });
      expect(await drafts.getDraft(db(), "alice", id)).toMatchObject({ role: "editor", owner: { id: "bob" } });
      expect(await editors.listEditors(db(), id)).toMatchObject([{ id: "alice" }]);
      expect(await db().select({ userId: draftImages.userId }).from(draftImages).where(eq(draftImages.draftId, id))).toEqual([{ userId: "bob" }]);
    });

    it("tells editors when the Draft will be deleted, once its owner loses access", async () => {
      const { id, token } = await sharedDraft();
      expect((await drafts.getDraft(db(), "bob", id))?.deletedOn).toBeNull();
      const lostAccess = new Date("2030-06-10T00:00:00Z");
      await db().update(memberAccess).set({ isReader: false, checkedAt: lostAccess }).where(eq(memberAccess.discordId, "1"));
      expect((await drafts.getDraft(db(), "bob", id))?.deletedOn).toEqual(new Date(lostAccess.getTime() + DELETE_AFTER_MS));
      expect(await editors.getJoinable(db(), token)).toBeNull();
    });
  });
});
