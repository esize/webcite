"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireEditor } from "@/auth/access";
import { getDb } from "@/db/client";
import { withCard } from "./template-builder";
import * as templates from "./templates";

const id = z.number().int().positive();

export async function saveTemplate(templateId: number | null, input: string): Promise<{ error: string } | undefined> {
  const viewer = await requireEditor();
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(z.string().max(1_000_000).parse(input));
  } catch {
    return { error: "That template isn't valid." };
  }
  const cardTag = typeof parsed.cardTag === "string" ? parsed.cardTag : null;
  const content = parsed.content && typeof parsed.content === "object" ? withCard(parsed.content, cardTag) : parsed.content;
  const result = await templates.saveTemplate(
    getDb(),
    { discordId: viewer.discordId, name: viewer.name },
    templateId === null ? null : id.parse(templateId),
    { ...parsed, cardTag, content },
  );
  if (result.error !== undefined) return { error: result.error };
  if (!result.id) return { error: "That template no longer exists." };
  revalidatePath("/templates");
  revalidatePath("/drafts/new");
  redirect(`/templates/${result.id}`);
}

export async function restoreTemplateVersion(templateId: number, versionId: number) {
  const viewer = await requireEditor();
  await templates.restoreVersion(getDb(), { discordId: viewer.discordId, name: viewer.name }, id.parse(templateId), id.parse(versionId));
  revalidatePath(`/templates/${templateId}`);
  revalidatePath("/templates");
}

export async function markGuideReviewed(versionId: number) {
  await requireEditor();
  await templates.markGuideReviewed(getDb(), id.parse(versionId));
  revalidatePath("/templates");
}
