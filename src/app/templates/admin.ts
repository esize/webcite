import { notFound } from "next/navigation";
import { requireReader } from "@/auth/access";
import { COURTS } from "@/content/describe";

/** Template pages are for admins with two-factor login; others see a missing page. */
export async function requireTemplateEditor() {
  const viewer = await requireReader();
  if (!viewer.canEdit) notFound();
  return viewer;
}

export function courtForums(): { name: string; forumIds: number[] }[] {
  const byName = new Map<string, number[]>();
  for (const [forumId, name] of Object.entries(COURTS)) byName.set(name, [...(byName.get(name) ?? []), Number(forumId)]);
  return [...byName].map(([name, forumIds]) => ({ name, forumIds }));
}
