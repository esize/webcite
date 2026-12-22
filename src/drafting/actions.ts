"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireReader } from "@/auth/access";
import { COURTS } from "@/content/describe";
import { searchDocuments } from "@/content/search";
import { getDb } from "@/db/client";
import { getFilingName, listFavoriteTemplates } from "@/reader/store";
import { recordUsage } from "@/usage/store";
import { loadCaseDetails } from "./case-fields";
import { type RepealedCitation, repealedCitations } from "./checks";
import type { TemplateKind } from "./kinds";
import * as editors from "./editors";
import { draftTown } from "./legislation";
import { type MenuGroup, menuGroup } from "./menu";
import * as store from "./store";
import { ensureStarterTemplates, listTemplates, startDraft } from "./templates";

const id = z.number().int().positive();
const token = z.string().max(64);
const userId = z.string().min(1).max(200);

export async function createDraft() {
  const viewer = await requireReader();
  const db = getDb();
  const draftId = await store.createDraft(db, viewer.userId, "Untitled draft");
  await recordUsage(db, viewer.userId, "draft_started");
  redirect(`/drafts/${draftId}`);
}

/** Takes the content as JSON text, because the editor's objects can't be sent to the server as they are. */
export async function startFromTemplate(templateId: number, caseThreadId: number | null, respondTo: number | null = null) {
  const viewer = await requireReader();
  const db = getDb();
  const answered = respondTo === null ? null : id.parse(respondTo);
  const caseDetails = caseThreadId === null ? null : await loadCaseDetails(id.parse(caseThreadId), answered);
  const filerName = await getFilingName(db, viewer.userId);
  const started = await startDraft(db, viewer.userId, id.parse(templateId), { filerName, caseDetails });
  if (!started) throw new Error("That template isn't available.");
  await recordUsage(db, viewer.userId, "draft_started", started.kind);
  redirect(`/drafts/${started.draftId}`);
}

export async function duplicateDraft(draftId: number) {
  const viewer = await requireReader();
  const copyId = await store.duplicateDraft(getDb(), viewer.userId, id.parse(draftId));
  revalidatePath("/drafts");
  if (copyId) redirect(`/drafts/${copyId}`);
}

/** Copies a Draft shared by link into the Reader's own Drafts to edit. */
export async function copySharedDraft(shareTokenText: string) {
  const viewer = await requireReader();
  const shareToken = token.parse(shareTokenText);
  const copyId = await store.copySharedDraft(getDb(), viewer.userId, shareToken);
  revalidatePath("/drafts");
  // Sharing stopped, so the shared page explains it isn't there.
  redirect(copyId ? `/drafts/${copyId}` : `/shared/${encodeURIComponent(shareToken)}`);
}

export async function setFiled(draftId: number, isFiled: boolean) {
  const viewer = await requireReader();
  const db = getDb();
  const filed = z.boolean().parse(isFiled);
  await store.setFiled(db, viewer.userId, id.parse(draftId), filed);
  if (filed) await recordUsage(db, viewer.userId, "draft_filed");
  revalidatePath("/drafts");
  revalidatePath(`/drafts/${draftId}`);
}

/** Starts or stops sharing a Draft by link, and returns its new link token. */
export async function setShared(draftId: number, isShared: boolean) {
  const viewer = await requireReader();
  const db = getDb();
  const token = await store.setShared(db, viewer.userId, id.parse(draftId), z.boolean().parse(isShared));
  if (token) await recordUsage(db, viewer.userId, "draft_shared");
  return token;
}

/** Starts or stops letting Readers join a Draft as editors by link, and returns its new link token. */
export async function setEditable(draftId: number, isEditable: boolean) {
  const viewer = await requireReader();
  return editors.setEditable(getDb(), viewer.userId, id.parse(draftId), z.boolean().parse(isEditable));
}

/** Joins a Draft as an editor by its edit link. */
export async function joinDraft(editToken: string) {
  const viewer = await requireReader();
  const joined = await editors.joinDraft(getDb(), viewer.userId, token.parse(editToken));
  if ("error" in joined) return joined;
  revalidatePath("/drafts");
  redirect(`/drafts/${joined.draftId}`);
}

/** Everyone editing a Draft with its owner, for anyone who owns or edits it. */
export async function loadEditors(draftId: number) {
  const viewer = await requireReader();
  const db = getDb();
  const draft = id.parse(draftId);
  return (await store.draftRole(db, viewer.userId, draft)) ? editors.listEditors(db, draft) : [];
}

export async function removeEditor(draftId: number, editorId: string) {
  const viewer = await requireReader();
  await editors.removeEditor(getDb(), viewer.userId, id.parse(draftId), userId.parse(editorId));
}

export async function leaveDraft(draftId: number) {
  const viewer = await requireReader();
  await editors.leaveDraft(getDb(), viewer.userId, id.parse(draftId));
  revalidatePath("/drafts");
  redirect("/drafts");
}

/** Hands the Draft to one of its editors. The old owner stays on as an editor. */
export async function transferOwnership(draftId: number, editorId: string) {
  const viewer = await requireReader();
  const draft = id.parse(draftId);
  await editors.transferOwnership(getDb(), viewer.userId, draft, userId.parse(editorId));
  revalidatePath("/drafts");
  revalidatePath(`/drafts/${draft}`);
}

export async function deleteDraft(draftId: number) {
  const viewer = await requireReader();
  await store.deleteDraft(getDb(), viewer.userId, id.parse(draftId));
  revalidatePath("/drafts");
}

/** Which of a Draft's cited documents were repealed or rescinded. */
export async function checkCitations(urls: string[]): Promise<RepealedCitation[]> {
  await requireReader();
  const parsed = z.array(z.string().max(2_000)).max(200).safeParse(urls);
  return parsed.success ? repealedCitations(getDb(), parsed.data) : [];
}

export type MenuTemplate = {
  id: number;
  name: string;
  description: string;
  kind: TemplateKind;
  group: MenuGroup;
  forumIds: number[];
  /** Set when the Reader marked it as a favorite, in the order they did. */
  favoriteOrder: number | null;
};
export type MenuCase = {
  threadId: number;
  title: string;
  nodeId: number;
  /** The court and status, such as "Federal Court · Lawsuit: Pending". */
  detail: string;
  respondingTo: { postId: number; label: string; author: string; postNumber: number } | null;
};

const caseDetail = (nodeId: number, prefix: string | null) => [COURTS[nodeId], prefix].filter(Boolean).join(" · ");

/** The templates for the New draft menu, and whether the Reader has set their name for filings. */
export async function loadDraftMenu(): Promise<{ templates: MenuTemplate[]; hasFilingName: boolean }> {
  const viewer = await requireReader();
  const db = getDb();
  await ensureStarterTemplates(db);
  const [all, filingName, favorites] = await Promise.all([
    listTemplates(db),
    getFilingName(db, viewer.userId),
    listFavoriteTemplates(db, viewer.userId),
  ]);
  const favoriteOrder = new Map(favorites.map((favorite, index) => [favorite.templateId, index]));
  return {
    templates: all.map((template) => ({
      id: template.id,
      name: template.name,
      description: template.description,
      kind: template.kind,
      group: menuGroup(template.kind, draftTown(template.content)),
      forumIds: template.forumIds,
      favoriteOrder: favoriteOrder.get(template.id) ?? null,
    })),
    hasFilingName: Boolean(filingName),
  };
}

/** A Case to draft in, or null when the thread isn't a Case. */
export async function loadMenuCase(threadId: number, respondTo: number | null = null): Promise<MenuCase | null> {
  await requireReader();
  const details = await loadCaseDetails(id.parse(threadId), respondTo === null ? null : id.parse(respondTo));
  if (!details) return null;
  const answered = details.respondingTo;
  return {
    threadId: details.threadId,
    title: details.title,
    nodeId: details.nodeId,
    detail: caseDetail(details.nodeId, null),
    respondingTo: answered ? { postId: answered.postId, label: answered.label, author: answered.author, postNumber: answered.postNumber } : null,
  };
}

/** Cases for the menu's "Which case?" step, by title or case number. */
export async function findCases(text: string): Promise<MenuCase[]> {
  await requireReader();
  const query = z.string().parse(text).trim().slice(0, 200);
  if (query.length < 2) return [];
  const result = await searchDocuments(getDb(), { query, kind: "court" });
  const seen = new Set<number>();
  return [...result.hits, ...result.similar]
    .filter((hit) => !seen.has(hit.threadId) && seen.add(hit.threadId))
    .slice(0, 8)
    .map((hit) => ({
      threadId: hit.threadId,
      title: hit.title,
      nodeId: hit.nodeId,
      detail: caseDetail(hit.nodeId, hit.prefix),
      respondingTo: null,
    }));
}
