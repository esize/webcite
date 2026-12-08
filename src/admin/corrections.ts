import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { corrections } from "@/db/schema";
import { CASE_TYPES, type CaseType } from "@/content/cases";
import { FILING_TYPES, type Filing, type FilingType } from "@/content/filings";
import { OUTCOMES, type Outcome } from "@/content/outcomes";
import { ROLE_KEYS } from "@/content/roles";

const role = z.enum(ROLE_KEYS);

/** A Person's Role in a Case, or a name not yet linked to a Person. */
export const roleEntrySchema = z.union([
  z.object({ personId: z.number().int().positive(), role }),
  z.object({ name: z.string().trim().min(1).max(80), role }),
]);

export const valueSchemas = {
  title: z.object({ title: z.string().trim().min(1).max(300), forumTitle: z.string() }),
  status: z.object({ status: z.string().trim().max(80) }),
  roles: z.object({ roles: z.array(roleEntrySchema).max(80) }),
  case_type: z.object({ caseType: z.enum(Object.keys(CASE_TYPES) as [CaseType, ...CaseType[]]) }),
  filing_type: z.object({
    type: z.enum(Object.keys(FILING_TYPES) as [FilingType, ...FilingType[]]),
    detail: z.string().trim().min(1).max(60).nullable(),
  }),
  answers: z.object({ postId: z.number().int().positive().nullable() }),
  outcome: z.object({ outcome: z.enum(Object.keys(OUTCOMES) as [Outcome, ...Outcome[]]) }),
  appeal_of: z.object({ threadId: z.number().int().positive().nullable() }),
  decision: z.object({ isDecision: z.boolean() }),
  post_role: z.object({ role: z.enum(["amendment", "not_amendment", "act_text"]) }),
  amends: z.object({ threadIds: z.array(z.number().int().positive()).max(50) }),
  short_titles: z.object({ titles: z.array(z.string().trim().min(1).max(150)).max(10) }),
} as const;

export type CorrectionField = keyof typeof valueSchemas;
export type CorrectionValue<F extends CorrectionField> = z.infer<(typeof valueSchemas)[F]>;
export type RoleEntry = z.infer<typeof roleEntrySchema>;
export type PostRole = CorrectionValue<"post_role">["role"];
export type CorrectionRow = typeof corrections.$inferSelect;

/** The Corrections currently in effect for one thread. */
export type ThreadCorrections = {
  title?: CorrectionValue<"title"> & { correctionId: number };
  status?: CorrectionValue<"status"> & { correctionId: number };
  /** Everyone's Roles in the Case, replacing the detected ones. */
  roles?: RoleEntry[];
  caseType?: CaseType;
  outcome?: Outcome;
  /** The Case an appeal challenges; null means none. */
  appealOf?: number | null;
  filingTypes: Map<number, Filing>;
  /** Which motion or objection a post answers; null means none. */
  answers: Map<number, number | null>;
  decisions: Map<number, boolean>;
  postRoles: Map<number, PostRole>;
  /** For an amendment bill, the documents it amends, replacing the ones found from its links. */
  amends?: number[];
  /** The names a document may be cited by, replacing the detected ones. */
  shortTitles?: string[];
  history: CorrectionRow[];
};

type Executor = Pick<Db, "select">;

export async function loadCorrections(db: Executor, threadId: number): Promise<ThreadCorrections> {
  const history = await db
    .select()
    .from(corrections)
    .where(eq(corrections.threadId, threadId))
    .orderBy(asc(corrections.correctionId));
  return applyCorrections(history);
}

/** Later Corrections replace earlier ones. Reverted ones are ignored. */
export function applyCorrections(history: CorrectionRow[]): ThreadCorrections {
  const result: ThreadCorrections = { decisions: new Map(), postRoles: new Map(), filingTypes: new Map(), answers: new Map(), history };
  for (const row of history) {
    if (row.revertedAt) continue;
    const parsed = valueSchemas[row.field]?.safeParse(row.value);
    // Fields that no longer exist, such as the old officers and participants lists, are skipped.
    if (!parsed?.success) continue;
    const value = parsed.data;
    if (row.field === "title") result.title = { ...(value as CorrectionValue<"title">), correctionId: row.correctionId };
    if (row.field === "status") result.status = { ...(value as CorrectionValue<"status">), correctionId: row.correctionId };
    if (row.field === "roles") result.roles = (value as CorrectionValue<"roles">).roles;
    if (row.field === "appeal_of") result.appealOf = (value as CorrectionValue<"appeal_of">).threadId;
    if (row.field === "outcome") result.outcome = (value as CorrectionValue<"outcome">).outcome;
    if (row.field === "amends") result.amends = (value as CorrectionValue<"amends">).threadIds;
    if (row.field === "short_titles") result.shortTitles = (value as CorrectionValue<"short_titles">).titles;
    if (row.field === "case_type") result.caseType = (value as CorrectionValue<"case_type">).caseType;
    if (row.field === "filing_type" && row.postId) result.filingTypes.set(row.postId, value as CorrectionValue<"filing_type">);
    if (row.field === "answers" && row.postId) result.answers.set(row.postId, (value as CorrectionValue<"answers">).postId);
    if (row.field === "decision" && row.postId) result.decisions.set(row.postId, (value as CorrectionValue<"decision">).isDecision);
    if (row.field === "post_role" && row.postId) result.postRoles.set(row.postId, (value as CorrectionValue<"post_role">).role);
  }
  // An empty status means "use the forum's".
  if (result.status && !result.status.status) delete result.status;
  return result;
}

export async function revertCorrection(db: Pick<Db, "update">, correctionId: number, discordId: string, now = new Date()) {
  await db
    .update(corrections)
    .set({ revertedAt: now, revertedByDiscordId: discordId })
    .where(and(eq(corrections.correctionId, correctionId)));
}
