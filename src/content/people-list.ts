import { and, asc, count, countDistinct, desc, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import { escapeLike } from "@/admin/people";
import type { Db } from "@/db/client";
import { caseDetails, caseRoles, people, personAliases, threads } from "@/db/schema";
import type { PersonKind } from "./roles";

export const PEOPLE_PAGE_SIZE = 50;

export const PEOPLE_SORTS = { cases: "Most Cases", name: "A to Z" } as const;
export type PeopleSort = keyof typeof PEOPLE_SORTS;

export type PeopleFilters = { name?: string; kind?: PersonKind; sort?: PeopleSort; page?: number };

export type PeopleRow = { personId: number; displayName: string; kind: PersonKind; cases: number; otherNames: string[] };

/** Every Person not merged into another, with how many visible Cases they hold a Role in. */
export async function listPeople(db: Db, filters: PeopleFilters): Promise<{ rows: PeopleRow[]; total: number }> {
  const name = filters.name?.trim();
  const where = and(
    isNull(people.mergedIntoId),
    isNull(people.splitIntoIds),
    filters.kind ? eq(people.kind, filters.kind) : undefined,
    name
      ? inArray(
          people.personId,
          db.select({ personId: personAliases.personId }).from(personAliases).where(ilike(personAliases.name, `%${escapeLike(name)}%`)),
        )
      : undefined,
  );
  const caseCounts = db
    .select({ personId: caseRoles.personId, cases: countDistinct(caseRoles.threadId).as("cases") })
    .from(caseRoles)
    .innerJoin(threads, and(eq(threads.threadId, caseRoles.threadId), isNull(threads.hiddenAt)))
    .innerJoin(caseDetails, eq(caseDetails.threadId, caseRoles.threadId))
    .groupBy(caseRoles.personId)
    .as("case_counts");
  const cases = sql<number>`coalesce(${caseCounts.cases}, 0)`.mapWith(Number);
  const byName = asc(sql`lower(${people.displayName})`);
  const page = filters.page ?? 1;

  const [found, [{ total }]] = await Promise.all([
    db
      .select({ personId: people.personId, displayName: people.displayName, kind: people.kind, cases })
      .from(people)
      .leftJoin(caseCounts, eq(caseCounts.personId, people.personId))
      .where(where)
      .orderBy(...(filters.sort === "name" ? [byName] : [desc(cases), byName]), asc(people.personId))
      .limit(PEOPLE_PAGE_SIZE)
      .offset((page - 1) * PEOPLE_PAGE_SIZE),
    db.select({ total: count() }).from(people).where(where),
  ]);

  const aliases = found.length
    ? await db
        .selectDistinct({ personId: personAliases.personId, name: personAliases.name })
        .from(personAliases)
        .where(inArray(personAliases.personId, found.map((row) => row.personId)))
        .orderBy(personAliases.personId, personAliases.name)
    : [];
  const rows = found.map((row) => ({
    ...row,
    otherNames: aliases.filter((alias) => alias.personId === row.personId && alias.name !== row.displayName).map((alias) => alias.name),
  }));
  return { rows, total };
}

export type UnlinkedName = { name: string; cases: number };

/** Names in visible Cases that no Person goes by yet, ignoring case, for admins to link. */
export async function listUnlinkedNames(db: Db, filters: PeopleFilters): Promise<{ rows: UnlinkedName[]; total: number }> {
  const search = filters.name?.trim();
  const key = sql`lower(${caseRoles.name})`;
  const where = and(isNull(caseRoles.personId), search ? ilike(caseRoles.name, `%${escapeLike(search)}%`) : undefined);
  const cases = countDistinct(caseRoles.threadId);
  const page = filters.page ?? 1;
  const base = () =>
    db
      .select({ name: sql<string>`min(${caseRoles.name})`, cases })
      .from(caseRoles)
      .innerJoin(threads, and(eq(threads.threadId, caseRoles.threadId), isNull(threads.hiddenAt)))
      .innerJoin(caseDetails, eq(caseDetails.threadId, caseRoles.threadId))
      .where(where)
      .groupBy(key);
  const [rows, [{ total }]] = await Promise.all([
    base()
      .orderBy(...(filters.sort === "name" ? [asc(key)] : [desc(cases), asc(key)]))
      .limit(PEOPLE_PAGE_SIZE)
      .offset((page - 1) * PEOPLE_PAGE_SIZE),
    db.select({ total: count() }).from(base().as("names")),
  ]);
  return { rows, total };
}
