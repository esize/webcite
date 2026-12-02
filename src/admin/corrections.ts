import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { corrections } from "@/db/schema";

export const officerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  forumUserId: z.number().int().positive().nullable(),
});

export const participantSchema = officerSchema.extend({ role: z.string().trim().min(1).max(40) });

export const valueSchemas = {
  title: z.object({ title: z.string().trim().min(1).max(300), forumTitle: z.string() }),
  status: z.object({ status: z.string().trim().max(80) }),
  officers: z.object({ officers: z.array(officerSchema).max(20) }),
  participants: z.object({ participants: z.array(participantSchema).max(60) }),
  decision: z.object({ isDecision: z.boolean() }),
  post_role: z.object({ role: z.enum(["amendment", "not_amendment", "act_text"]) }),
} as const;

export type CorrectionField = keyof typeof valueSchemas;
export type CorrectionValue<F extends CorrectionField> = z.infer<(typeof valueSchemas)[F]>;
export type Officer = z.infer<typeof officerSchema>;
export type Participant = z.infer<typeof participantSchema>;
export type PostRole = CorrectionValue<"post_role">["role"];
export type CorrectionRow = typeof corrections.$inferSelect;

/** The Corrections currently in effect for one thread. */
export type ThreadCorrections = {
  title?: CorrectionValue<"title"> & { correctionId: number };
  status?: CorrectionValue<"status"> & { correctionId: number };
  officers?: Officer[];
  participants?: Participant[];
  decisions: Map<number, boolean>;
  postRoles: Map<number, PostRole>;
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
  const result: ThreadCorrections = { decisions: new Map(), postRoles: new Map(), history };
  for (const row of history) {
    if (row.revertedAt) continue;
    const parsed = valueSchemas[row.field].safeParse(row.value);
    if (!parsed.success) continue;
    const value = parsed.data;
    if (row.field === "title") result.title = { ...(value as CorrectionValue<"title">), correctionId: row.correctionId };
    if (row.field === "status") result.status = { ...(value as CorrectionValue<"status">), correctionId: row.correctionId };
    if (row.field === "officers") result.officers = (value as CorrectionValue<"officers">).officers;
    if (row.field === "participants") result.participants = (value as CorrectionValue<"participants">).participants;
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
