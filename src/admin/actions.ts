"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { requireEditor } from "@/auth/access";
import { getDb } from "@/db/client";
import { corrections, people, posts, threads } from "@/db/schema";
import { AMENDMENTS_FORUM } from "@/content/describe";
import type { CaseType } from "@/content/cases";
import type { Filing } from "@/content/filings";
import type { Outcome } from "@/content/outcomes";
import { ROLES } from "@/content/roles";
import { APPROVED_SCOPE } from "@/sync/scope";
import { indexThread } from "@/sync/search-index";
import { type CorrectionField, loadCorrections, revertCorrection, type RoleEntry, valueSchemas } from "./corrections";

export type ActionResult = { ok: true } | { error: string };

const id = z.number().int().positive();

async function visibleThread(threadId: number) {
  const [thread] = await getDb()
    .select()
    .from(threads)
    .where(and(eq(threads.threadId, threadId), isNull(threads.hiddenAt)));
  return thread;
}

async function postInThread(threadId: number, postId: number) {
  const [post] = await getDb()
    .select({ postId: posts.postId })
    .from(posts)
    .where(and(eq(posts.postId, postId), eq(posts.threadId, threadId), isNull(posts.hiddenAt)));
  return Boolean(post);
}

const isCourt = (nodeId: number) => APPROVED_SCOPE.forums.get(nodeId) === "court";

/** Saves a Correction and rebuilds the thread's search entries in one transaction. */
async function save(
  threadId: number,
  postId: number | null,
  field: CorrectionField,
  value: unknown,
): Promise<ActionResult> {
  const viewer = await requireEditor();
  const parsed = valueSchemas[field].safeParse(value);
  if (!parsed.success) return { error: "That value isn't valid." };

  const thread = await visibleThread(threadId);
  if (!thread) return { error: "That document isn't available." };
  if (postId !== null && !(await postInThread(threadId, postId))) {
    return { error: "That post isn't in this document." };
  }

  await getDb().transaction(async (tx) => {
    await tx.insert(corrections).values({
      threadId,
      postId,
      field,
      value: parsed.data,
      createdByDiscordId: viewer.discordId,
      createdByName: viewer.name,
      createdAt: new Date(),
    });
    await indexThread(tx, threadId, isCourt(thread.nodeId));
  });
  return { ok: true };
}

/** Returns a field to its automatic value by undoing its active Corrections. */
async function clear(threadId: number, postId: number | null, field: CorrectionField): Promise<ActionResult> {
  const viewer = await requireEditor();
  const thread = await visibleThread(threadId);
  if (!thread) return { error: "That document isn't available." };

  // Every active Correction for the field is undone, so the automatic value shows rather than an older Correction.
  const active = await getDb()
    .select({ correctionId: corrections.correctionId })
    .from(corrections)
    .where(
      and(
        eq(corrections.threadId, threadId),
        postId === null ? isNull(corrections.postId) : eq(corrections.postId, postId),
        eq(corrections.field, field),
        isNull(corrections.revertedAt),
      ),
    );
  if (active.length === 0) return { ok: true };

  await getDb().transaction(async (tx) => {
    for (const { correctionId } of active) await revertCorrection(tx, correctionId, viewer.discordId);
    await indexThread(tx, threadId, isCourt(thread.nodeId));
  });
  return { ok: true };
}

/**
 * Saves a document's title, status and Short Titles. Short Titles are left
 * alone when undefined, and null returns to the detected ones.
 */
export async function setDetails(
  threadId: number,
  input: { title: string; status: string; shortTitles?: string[] | null },
): Promise<ActionResult> {
  await requireEditor();
  const thread = await visibleThread(id.parse(threadId));
  if (!thread) return { error: "That document isn't available." };
  if (input.shortTitles !== undefined && isCourt(thread.nodeId)) return { error: "Cases don't have Short Titles." };

  // An empty title means "use the forum's". Only what changed is saved, so the history shows one change per edit.
  const current = await loadCorrections(getDb(), thread.threadId);
  const title = input.title.trim() || thread.title;
  const status = input.status.trim();
  const steps = [
    title !== (current.title?.title ?? thread.title) && (() => save(threadId, null, "title", { title, forumTitle: thread.title })),
    status !== (current.status?.status ?? "") && (() => save(threadId, null, "status", { status })),
    input.shortTitles === null && (() => clear(threadId, null, "short_titles")),
    Array.isArray(input.shortTitles) && (() => save(threadId, null, "short_titles", { titles: input.shortTitles })),
  ];
  for (const step of steps) {
    if (!step) continue;
    const result = await step();
    if ("error" in result) return result;
  }
  return { ok: true };
}

/** Saves everyone's Roles in a Case. Null returns to the detected Roles. */
export async function setRoles(threadId: number, roles: RoleEntry[] | null): Promise<ActionResult> {
  if (roles === null) return clear(id.parse(threadId), null, "roles");
  await requireEditor();
  const parsed = valueSchemas.roles.safeParse({ roles });
  if (!parsed.success) return { error: "Those Roles aren't valid." };
  const personIds = parsed.data.roles.flatMap((entry) => ("personId" in entry ? [entry.personId] : []));
  const organizations = personIds.length
    ? await getDb()
        .select({ personId: people.personId })
        .from(people)
        .where(and(inArray(people.personId, personIds), eq(people.kind, "organization")))
    : [];
  const isOrganization = new Set(organizations.map((row) => row.personId));
  const misplaced = parsed.data.roles.find((entry) => "personId" in entry && isOrganization.has(entry.personId) && ROLES[entry.role].individualOnly);
  if (misplaced) return { error: `An organization can't be ${ROLES[misplaced.role].label.toLowerCase()}.` };
  return save(id.parse(threadId), null, "roles", parsed.data);
}

export async function setCaseType(threadId: number, caseType: CaseType | null): Promise<ActionResult> {
  if (caseType === null) return clear(id.parse(threadId), null, "case_type");
  return save(id.parse(threadId), null, "case_type", { caseType });
}

/** Sets the Case an appeal challenges. Undefined returns to automatic; null means none. */
export async function setAppealOf(threadId: number, target: number | null | undefined): Promise<ActionResult> {
  if (target === undefined) return clear(id.parse(threadId), null, "appeal_of");
  return save(id.parse(threadId), null, "appeal_of", { threadId: target === null ? null : id.parse(target) });
}

export async function setOutcome(threadId: number, outcome: Outcome | null): Promise<ActionResult> {
  if (outcome === null) return clear(id.parse(threadId), null, "outcome");
  return save(id.parse(threadId), null, "outcome", { outcome });
}

export async function setFilingType(threadId: number, postId: number, filing: Filing | null): Promise<ActionResult> {
  if (filing === null) return clear(id.parse(threadId), id.parse(postId), "filing_type");
  return save(id.parse(threadId), id.parse(postId), "filing_type", filing);
}

/** Links a post to the motion or objection it answers. Undefined returns to automatic; null means none. */
export async function setAnswers(threadId: number, postId: number, target: number | null | undefined): Promise<ActionResult> {
  if (target === undefined) return clear(id.parse(threadId), id.parse(postId), "answers");
  if (target !== null && !(await postInThread(id.parse(threadId), id.parse(target)))) {
    return { error: "That request isn't in this document." };
  }
  return save(id.parse(threadId), id.parse(postId), "answers", { postId: target });
}

export async function setDecision(
  threadId: number,
  postId: number,
  isDecision: boolean | null,
): Promise<ActionResult> {
  if (isDecision === null) return clear(id.parse(threadId), id.parse(postId), "decision");
  return save(id.parse(threadId), id.parse(postId), "decision", { isDecision });
}

export async function setPostRole(
  threadId: number,
  postId: number,
  role: "amendment" | "not_amendment" | "act_text" | null,
): Promise<ActionResult> {
  if (role === null) return clear(id.parse(threadId), id.parse(postId), "post_role");
  return save(id.parse(threadId), id.parse(postId), "post_role", { role });
}

/** Sets the documents an amendment bill amends. Null returns to the ones found from its links. */
export async function setAmends(threadId: number, threadIds: number[] | null): Promise<ActionResult> {
  await requireEditor();
  const thread = await visibleThread(id.parse(threadId));
  if (!thread) return { error: "That document isn't available." };
  if (thread.nodeId !== AMENDMENTS_FORUM) return { error: "Only amendment bills amend other documents." };
  if (threadIds === null) return clear(threadId, null, "amends");

  const wanted = [...new Set(z.array(id).max(50).parse(threadIds))];
  const found = wanted.length
    ? await getDb()
        .select({ threadId: threads.threadId, nodeId: threads.nodeId })
        .from(threads)
        .where(and(inArray(threads.threadId, wanted), isNull(threads.hiddenAt)))
    : [];
  const usable = found.filter((row) => row.threadId !== threadId && !isCourt(row.nodeId));
  if (usable.length !== wanted.length) return { error: "WebCite doesn't have one of those documents, or it's a Case." };
  return save(threadId, null, "amends", { threadIds: wanted });
}

export async function undoCorrection(threadId: number, correctionId: number): Promise<ActionResult> {
  const viewer = await requireEditor();
  const thread = await visibleThread(id.parse(threadId));
  if (!thread) return { error: "That document isn't available." };

  const [row] = await getDb()
    .select()
    .from(corrections)
    .where(and(eq(corrections.correctionId, id.parse(correctionId)), eq(corrections.threadId, threadId)));
  if (!row || row.revertedAt) return { error: "That change was already undone." };

  await getDb().transaction(async (tx) => {
    await revertCorrection(tx, row.correctionId, viewer.discordId);
    await indexThread(tx, threadId, isCourt(thread.nodeId));
  });
  return { ok: true };
}
