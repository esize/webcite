"use server";

import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { requireEditor } from "@/auth/access";
import { getDb } from "@/db/client";
import { corrections, posts, threads } from "@/db/schema";
import type { CaseType } from "@/content/cases";
import type { Filing } from "@/content/filings";
import type { Outcome } from "@/content/outcomes";
import { APPROVED_SCOPE } from "@/sync/scope";
import { indexThread } from "@/sync/search-index";
import { type CorrectionField, type Officer, type Participant, revertCorrection, valueSchemas } from "./corrections";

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

/** Undoes the current Correction for a field, so the automatic value is used again. */
async function clear(threadId: number, postId: number | null, field: CorrectionField): Promise<ActionResult> {
  const viewer = await requireEditor();
  const thread = await visibleThread(threadId);
  if (!thread) return { error: "That document isn't available." };

  const [current] = await getDb()
    .select()
    .from(corrections)
    .where(
      and(
        eq(corrections.threadId, threadId),
        postId === null ? isNull(corrections.postId) : eq(corrections.postId, postId),
        eq(corrections.field, field),
        isNull(corrections.revertedAt),
      ),
    )
    .orderBy(desc(corrections.correctionId))
    .limit(1);
  if (!current) return { ok: true };

  await getDb().transaction(async (tx) => {
    await revertCorrection(tx, current.correctionId, viewer.discordId);
    await indexThread(tx, threadId, isCourt(thread.nodeId));
  });
  return { ok: true };
}

export async function setDetails(threadId: number, input: { title: string; status: string }): Promise<ActionResult> {
  await requireEditor();
  const thread = await visibleThread(id.parse(threadId));
  if (!thread) return { error: "That document isn't available." };

  // An empty title means "use the forum's".
  const title = input.title.trim() || thread.title;
  const titleResult = await save(threadId, null, "title", { title, forumTitle: thread.title });
  if ("error" in titleResult) return titleResult;
  return save(threadId, null, "status", { status: input.status });
}

export async function setOfficers(threadId: number, officers: Officer[]): Promise<ActionResult> {
  return save(id.parse(threadId), null, "officers", { officers });
}

export async function setParticipants(threadId: number, participants: Participant[]): Promise<ActionResult> {
  return save(id.parse(threadId), null, "participants", { participants });
}

export async function setCaseType(threadId: number, caseType: CaseType | null): Promise<ActionResult> {
  if (caseType === null) return clear(id.parse(threadId), null, "case_type");
  return save(id.parse(threadId), null, "case_type", { caseType });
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
