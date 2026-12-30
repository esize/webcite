import type { JSONContent } from "@tiptap/core";
import { and, asc, desc, eq, max, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { posts, postVersions, siteSettings, templates, templateVersions } from "@/db/schema";
import { CARD_TAGS } from "./extensions";
import { isTemplateKind, type TemplateKind } from "./kinds";
import { STARTER_TEMPLATES } from "./starter-templates";
import type { CaseDetails, RespondingTo } from "./case-fields";
import { fillCaseLists, fillFields, upgradeClaimFields, upgradeFields } from "./fields";
import { createDraft, isValidContent } from "./store";

/** The forum's Templates guide, which the starting templates follow. */
export const TEMPLATES_GUIDE_THREAD = 21773;
const GUIDE_REVIEWED = "templates_guide_reviewed_version";

export const templateInput = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(300),
  kind: z.string().refine(isTemplateKind),
  cardTag: z
    .string()
    .refine((tag) => CARD_TAGS.includes(tag))
    .nullable(),
  forumIds: z.array(z.number().int().positive()).max(50),
  content: z.custom<JSONContent>(isValidContent, "Template content is not valid"),
  isActive: z.boolean(),
});

export type TemplateInput = z.infer<typeof templateInput> & { kind: TemplateKind };
export type Template = TemplateInput & { id: number; updatedAt: Date };
export type Editor = { discordId: string; name: string };

const SYSTEM: Editor = { discordId: "webcite", name: "WebCite" };

const columns = {
  id: templates.templateId,
  name: templates.name,
  description: templates.description,
  kind: templates.kind,
  cardTag: templates.cardTag,
  forumIds: templates.forumIds,
  content: templates.content,
  isActive: templates.isActive,
  updatedAt: templates.updatedAt,
};

const toTemplate = (row: { kind: string; content: unknown } & Omit<Template, "kind" | "content">): Template => ({
  ...row,
  kind: row.kind as TemplateKind,
  content: upgradeFields(row.content as JSONContent),
});

/** The starting templates already offered, so one an admin renamed or archived isn't added again. */
const STARTERS_OFFERED = "starter_templates_offered";

async function offeredStarters(db: Db | Tx): Promise<Set<string>> {
  const [setting] = await db.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, STARTERS_OFFERED));
  // Before this was kept, every template already saved stood in for the starters offered.
  const names = Array.isArray(setting?.value)
    ? setting.value.filter((name): name is string => typeof name === "string")
    : (await db.select({ name: templates.name }).from(templates)).map((row) => row.name);
  return new Set(names);
}

/**
 * Loads each starting template once: all of them into an empty database,
 * and any added to WebCite since, such as the Towns' bills, alongside the
 * templates admins already own.
 */
export async function ensureStarterTemplates(db: Db) {
  const offered = await offeredStarters(db);
  if (STARTER_TEMPLATES.every((starter) => offered.has(starter.name))) return;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${STARTERS_OFFERED}))`);
    const again = await offeredStarters(tx);
    for (const starter of STARTER_TEMPLATES) {
      if (again.has(starter.name)) continue;
      await saveTemplateIn(tx, SYSTEM, null, { ...starter, forumIds: starter.forumIds ?? [], isActive: true });
    }
    const values = { value: STARTER_TEMPLATES.map((starter) => starter.name), updatedAt: new Date() };
    await tx.insert(siteSettings).values({ key: STARTERS_OFFERED, ...values }).onConflictDoUpdate({ target: siteSettings.key, set: values });
  });
}

export async function listTemplates(db: Db, options: { includeArchived?: boolean } = {}): Promise<Template[]> {
  const rows = await db
    .select(columns)
    .from(templates)
    .where(options.includeArchived ? undefined : eq(templates.isActive, true))
    .orderBy(asc(templates.templateId));
  return rows.map(toTemplate);
}

export async function getTemplate(db: Db, id: number): Promise<Template | null> {
  const [row] = await db.select(columns).from(templates).where(eq(templates.templateId, id));
  return row ? toTemplate(row) : null;
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

async function saveTemplateIn(tx: Db | Tx, editor: Editor, id: number | null, input: TemplateInput, restoredVersionId?: number) {
  const now = new Date();
  const values = { ...input, updatedAt: now };
  const [row] = id
    ? await tx.update(templates).set(values).where(eq(templates.templateId, id)).returning({ id: templates.templateId })
    : await tx.insert(templates).values(values).returning({ id: templates.templateId });
  if (!row) return null;
  await tx.insert(templateVersions).values({
    templateId: row.id,
    snapshot: input,
    restoredVersionId,
    createdByDiscordId: editor.discordId,
    createdByName: editor.name,
    createdAt: now,
  });
  return row.id;
}

/** Creates or updates a template and records the change in its history. */
export async function saveTemplate(db: Db, editor: Editor, id: number | null, input: unknown) {
  const parsed = templateInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "That template isn't valid." } as const;
  const savedId = await db.transaction((tx) => saveTemplateIn(tx, editor, id, parsed.data as TemplateInput));
  return savedId ? ({ id: savedId } as const) : ({ error: "That template no longer exists." } as const);
}

/**
 * Gives templates saved before charge, claim and sentence fields one on each
 * such line, so a complaint lists its Code's crimes or violations and a
 * charge's penalty reaches the sentence. Returns how many changed.
 */
export async function addClaimFields(db: Db): Promise<number> {
  let changed = 0;
  for (const template of await listTemplates(db, { includeArchived: true })) {
    const content = upgradeClaimFields(template.content);
    if (JSON.stringify(content) === JSON.stringify(template.content)) continue;
    const { name, description, kind, cardTag, forumIds, isActive } = template;
    await db.transaction((tx) => saveTemplateIn(tx, SYSTEM, template.id, { name, description, kind, cardTag, forumIds, isActive, content }));
    changed++;
  }
  return changed;
}

export async function listVersions(db: Db, id: number) {
  return db
    .select({
      versionId: templateVersions.versionId,
      restoredVersionId: templateVersions.restoredVersionId,
      createdByName: templateVersions.createdByName,
      createdAt: templateVersions.createdAt,
    })
    .from(templateVersions)
    .where(eq(templateVersions.templateId, id))
    .orderBy(desc(templateVersions.versionId));
}

/** Makes an earlier version current again, as a new version, so the history stays whole. */
export async function restoreVersion(db: Db, editor: Editor, id: number, versionId: number) {
  const [version] = await db
    .select({ snapshot: templateVersions.snapshot })
    .from(templateVersions)
    .where(and(eq(templateVersions.templateId, id), eq(templateVersions.versionId, versionId)));
  const snapshot = version?.snapshot as { content?: JSONContent } | undefined;
  const parsed = templateInput.safeParse(snapshot?.content ? { ...snapshot, content: upgradeFields(snapshot.content) } : snapshot);
  if (!parsed.success) return false;
  await db.transaction((tx) => saveTemplateIn(tx, editor, id, parsed.data as TemplateInput, versionId));
  return true;
}

async function latestGuideVersion(db: Db) {
  const [row] = await db
    .select({ versionId: max(postVersions.versionId), seenAt: max(postVersions.firstSeenAt) })
    .from(postVersions)
    .innerJoin(posts, eq(posts.postId, postVersions.postId))
    .where(and(eq(posts.threadId, TEMPLATES_GUIDE_THREAD), eq(posts.position, 0)));
  return row?.versionId ? { versionId: row.versionId, seenAt: row.seenAt } : null;
}

/** When the Templates guide has a version admins haven't checked the templates against. */
export async function guideChange(db: Db): Promise<{ versionId: number; seenAt: Date | null } | null> {
  const latest = await latestGuideVersion(db);
  if (!latest) return null;
  const [reviewed] = await db.select().from(siteSettings).where(eq(siteSettings.key, GUIDE_REVIEWED));
  if (reviewed === undefined) {
    // The starting templates were written against the version WebCite had then.
    await markGuideReviewed(db, latest.versionId);
    return null;
  }
  return Number(reviewed.value) >= latest.versionId ? null : latest;
}

export async function markGuideReviewed(db: Db, versionId: number) {
  const values = { value: versionId, updatedAt: new Date() };
  await db
    .insert(siteSettings)
    .values({ key: GUIDE_REVIEWED, ...values })
    .onConflictDoUpdate({ target: siteSettings.key, set: values });
}

/** Puts the filing being answered at the top, quoted as the forum quotes a post. */
function quoting(doc: JSONContent, filing: RespondingTo): JSONContent {
  const quote = {
    type: "forumQuote",
    attrs: { author: filing.author, postId: filing.postId, memberId: filing.memberId, bbcode: filing.bbcode, excerpt: filing.excerpt },
  };
  return { ...doc, content: [quote, ...(doc.content ?? [])] };
}

/** Starts a Draft from an active template, filled in from the Case, if any, and the Reader. */
export async function startDraft(
  db: Db,
  userId: string,
  templateId: number,
  context: { filerName: string | null; caseDetails: CaseDetails | null },
): Promise<{ draftId: number; kind: TemplateKind } | null> {
  const template = await getTemplate(db, templateId);
  if (!template?.isActive) return null;
  const { caseDetails } = context;
  const filled = fillFields(template.content, { ...caseDetails?.values, filer: context.filerName ?? undefined });
  const listed = caseDetails ? fillCaseLists(filled, caseDetails.lists) : filled;
  const content = caseDetails?.respondingTo ? quoting(listed, caseDetails.respondingTo) : listed;
  const title = caseDetails?.respondingTo
    ? `${template.name} to ${caseDetails.respondingTo.label}: ${caseDetails.title}`
    : caseDetails
      ? `${template.name}: ${caseDetails.title}`
      : template.name;
  const draftId = await createDraft(db, userId, title, content, {
    kind: template.kind,
    templateId,
    caseThreadId: caseDetails?.threadId ?? null,
  });
  return { draftId, kind: template.kind };
}
