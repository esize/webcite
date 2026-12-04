import { inArray, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { people, personAliases } from "@/db/schema";
import { buildDirectory, EMPTY_DIRECTORY, nameKey, type PeopleDirectory } from "./people";

type Executor = Pick<Db, "select">;

/** Loads the Persons a Case may refer to: by ID, by forum user ID, or by any Alias. */
export async function loadPeople(
  db: Executor,
  wanted: { personIds?: number[]; forumUserIds?: number[]; names?: string[] },
): Promise<PeopleDirectory> {
  const personIds = [...new Set(wanted.personIds ?? [])];
  const forumUserIds = [...new Set((wanted.forumUserIds ?? []).filter((id) => id > 0))];
  const names = [...new Set((wanted.names ?? []).map(nameKey).filter(Boolean))];
  const conditions = [
    personIds.length ? inArray(personAliases.personId, personIds) : undefined,
    forumUserIds.length ? inArray(personAliases.forumUserId, forumUserIds) : undefined,
    names.length ? inArray(sql`lower(${personAliases.name})`, names) : undefined,
  ].filter((condition) => condition !== undefined);

  const found = conditions.length
    ? await db.select({ personId: personAliases.personId }).from(personAliases).where(or(...conditions))
    : [];
  const ids = [...new Set([...personIds, ...found.map((row) => row.personId)])];
  if (ids.length === 0) return EMPTY_DIRECTORY;

  const rows = await db.select().from(people).where(inArray(people.personId, ids));
  const redirects = new Map(rows.flatMap((row) => (row.mergedIntoId ? [[row.personId, row.mergedIntoId] as const] : [])));
  const targets = [...new Set(redirects.values())].filter((id) => !rows.some((row) => row.personId === id));
  const all = targets.length ? [...rows, ...(await db.select().from(people).where(inArray(people.personId, targets)))] : rows;
  const live = all.filter((row) => !row.mergedIntoId);
  return buildDirectory(
    live,
    live.length ? await db.select().from(personAliases).where(inArray(personAliases.personId, live.map((row) => row.personId))) : [],
    redirects,
  );
}
