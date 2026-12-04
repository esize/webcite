import { and, asc, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { people, personAliases, personChanges } from "@/db/schema";
import type { PersonOption, TypedPlatform } from "@/content/people";
import type { PersonKind } from "@/content/roles";

type Executor = Pick<Db, "insert" | "select" | "update">;
export type Actor = { discordId: string; name: string };

const escapeLike = (text: string) => text.replace(/[\\%_]/g, (match) => `\\${match}`);

async function log(db: Executor, personId: number, action: (typeof personChanges.$inferInsert)["action"], detail: object, actor: Actor) {
  await db.insert(personChanges).values({
    personId,
    action,
    detail,
    createdByDiscordId: actor.discordId,
    createdByName: actor.name,
    createdAt: new Date(),
  });
}

export async function personOptions(db: Pick<Db, "select">, personIds: number[]): Promise<PersonOption[]> {
  if (personIds.length === 0) return [];
  const rows = await db
    .select()
    .from(people)
    .where(and(inArray(people.personId, personIds), isNull(people.mergedIntoId)));
  const aliases = await db
    .select()
    .from(personAliases)
    .where(inArray(personAliases.personId, personIds))
    .orderBy(asc(personAliases.aliasId));
  const order = new Map(personIds.map((personId, index) => [personId, index]));
  return rows
    .map((row) => ({
      personId: row.personId,
      displayName: row.displayName,
      kind: row.kind,
      aliases: aliases.filter((alias) => alias.personId === row.personId).map(({ platform, name }) => ({ platform, name })),
    }))
    .sort((a, b) => order.get(a.personId)! - order.get(b.personId)!);
}

/** Persons with an Alias containing the text, exact matches first. */
export async function searchPeople(db: Pick<Db, "select" | "selectDistinctOn">, text: string, limit = 8): Promise<PersonOption[]> {
  const query = text.trim();
  if (query.length < 2) return [];
  const matches = await db
    .selectDistinctOn([personAliases.personId], { personId: personAliases.personId, exact: sql<boolean>`lower(${personAliases.name}) = lower(${query})` })
    .from(personAliases)
    .innerJoin(people, eq(people.personId, personAliases.personId))
    .where(and(ilike(personAliases.name, `%${escapeLike(query)}%`), isNull(people.mergedIntoId)))
    .orderBy(personAliases.personId, sql`lower(${personAliases.name}) = lower(${query}) desc`)
    .limit(50);
  const ranked = matches.sort((a, b) => Number(b.exact) - Number(a.exact)).slice(0, limit);
  return personOptions(db, ranked.map((match) => match.personId));
}

/** Creates a Person known by one name on one platform. */
export async function createPerson(
  db: Executor,
  input: { name: string; platform: TypedPlatform; kind: PersonKind },
  actor: Actor,
): Promise<PersonOption> {
  const name = input.name.trim();
  const [person] = await db
    .insert(people)
    .values({ kind: input.kind, displayName: name, createdAt: new Date() })
    .returning({ personId: people.personId });
  await db.insert(personAliases).values({ personId: person.personId, platform: input.platform, name });
  await log(db, person.personId, "create", { name, platform: input.platform, kind: input.kind }, actor);
  return { personId: person.personId, displayName: name, kind: input.kind, aliases: [{ platform: input.platform, name }] };
}

/**
 * Adds a name to a Person, unless they already go by it on that platform, or
 * on any platform when `anyPlatform` is set. Returns whether it was added.
 */
export async function addAlias(db: Executor, personId: number, platform: TypedPlatform, name: string, actor: Actor, anyPlatform = false) {
  const trimmed = name.trim();
  const [existing] = await db
    .select({ aliasId: personAliases.aliasId })
    .from(personAliases)
    .where(
      and(
        eq(personAliases.personId, personId),
        anyPlatform ? undefined : eq(personAliases.platform, platform),
        sql`lower(${personAliases.name}) = lower(${trimmed})`,
      ),
    );
  if (existing) return false;
  await db.insert(personAliases).values({ personId, platform, name: trimmed });
  await log(db, personId, "add_alias", { platform, name: trimmed }, actor);
  return true;
}
