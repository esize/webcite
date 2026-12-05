import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { connection } from "next/server";
import { requireReader } from "@/auth/access";
import { getDb } from "@/db/client";
import { caseDetails, caseRoles, people, personAliases, personChanges, threads } from "@/db/schema";
import type { CaseType } from "./cases";
import { COURTS } from "./describe";
import type { Outcome } from "./outcomes";
import { ROLES, type Role } from "./roles";
import { displayedTitle } from "./titles";

export type PersonCase = {
  threadId: number;
  title: string;
  court: string | null;
  caseType: CaseType;
  outcome: Outcome;
  filedAt: Date | null;
  roles: Role[];
};

/** A Person, the names they go by, and every Case they hold a Role in, newest first. */
export async function loadPerson(personId: number) {
  await connection();
  await requireReader();
  const db = getDb();

  const [person] = await db.select().from(people).where(eq(people.personId, personId));
  if (!person) return { status: "missing" } as const;
  if (person.mergedIntoId) return { status: "merged", into: person.mergedIntoId } as const;

  const [aliases, rows, changes, splitInto] = await Promise.all([
    db.select().from(personAliases).where(eq(personAliases.personId, personId)).orderBy(asc(personAliases.aliasId)),
    db
      .select({
        threadId: caseRoles.threadId,
        role: caseRoles.role,
        title: displayedTitle(threads.threadId, threads.title),
        nodeId: threads.nodeId,
        caseType: caseDetails.caseType,
        outcome: caseDetails.outcome,
        filedAt: caseDetails.filedAt,
      })
      .from(caseRoles)
      .innerJoin(threads, and(eq(threads.threadId, caseRoles.threadId), isNull(threads.hiddenAt)))
      .innerJoin(caseDetails, eq(caseDetails.threadId, caseRoles.threadId))
      .where(eq(caseRoles.personId, personId))
      .orderBy(desc(caseDetails.filedAt), desc(caseRoles.threadId), asc(caseRoles.caseRoleId)),
    db.select().from(personChanges).where(eq(personChanges.personId, personId)).orderBy(desc(personChanges.changeId)).limit(50),
    person.splitIntoIds?.length
      ? db.select({ personId: people.personId, displayName: people.displayName }).from(people).where(inArray(people.personId, person.splitIntoIds))
      : [],
  ]);

  const cases = new Map<number, PersonCase>();
  for (const row of rows) {
    if (!(row.role in ROLES)) continue;
    const existing = cases.get(row.threadId);
    if (existing) {
      existing.roles.push(row.role as Role);
      continue;
    }
    cases.set(row.threadId, {
      threadId: row.threadId,
      title: row.title,
      court: COURTS[row.nodeId] ?? null,
      caseType: row.caseType as CaseType,
      outcome: row.outcome as Outcome,
      filedAt: row.filedAt,
      roles: [row.role as Role],
    });
  }

  return { status: "ok", person, aliases, cases: [...cases.values()], changes, splitInto } as const;
}
