"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireReader } from "@/auth/access";
import { getDb } from "@/db/client";
import { getFilingName } from "@/reader/store";
import { loadCaseDetails } from "./case-fields";
import { type RepealedCitation, repealedCitations } from "./checks";
import * as store from "./store";
import { startDraft } from "./templates";

const id = z.number().int().positive();

export async function createDraft() {
  const viewer = await requireReader();
  const draftId = await store.createDraft(getDb(), viewer.userId, "Untitled draft");
  redirect(`/drafts/${draftId}`);
}

/** Takes the content as JSON text, because the editor's objects can't be sent to the server as they are. */
export async function startFromTemplate(templateId: number, caseThreadId: number | null, respondTo: number | null = null) {
  const viewer = await requireReader();
  const db = getDb();
  const answered = respondTo === null ? null : id.parse(respondTo);
  const caseDetails = caseThreadId === null ? null : await loadCaseDetails(id.parse(caseThreadId), answered);
  const filerName = await getFilingName(db, viewer.userId);
  const draftId = await startDraft(db, viewer.userId, id.parse(templateId), { filerName, caseDetails });
  if (!draftId) throw new Error("That template isn't available.");
  redirect(`/drafts/${draftId}`);
}

export async function saveDraft(draftId: number, revision: number, title: string, contentJson: string) {
  const viewer = await requireReader();
  let content: unknown;
  try {
    content = JSON.parse(z.string().max(1_000_000).parse(contentJson));
  } catch {
    return { status: "invalid" } as const;
  }
  return store.saveDraft(getDb(), viewer.userId, id.parse(draftId), z.number().int().parse(revision), {
    title: z.string().max(store.TITLE_MAX * 2).parse(title),
    content,
  });
}

export async function duplicateDraft(draftId: number) {
  const viewer = await requireReader();
  const copyId = await store.duplicateDraft(getDb(), viewer.userId, id.parse(draftId));
  revalidatePath("/drafts");
  if (copyId) redirect(`/drafts/${copyId}`);
}

export async function setFiled(draftId: number, isFiled: boolean) {
  const viewer = await requireReader();
  await store.setFiled(getDb(), viewer.userId, id.parse(draftId), z.boolean().parse(isFiled));
  revalidatePath("/drafts");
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
