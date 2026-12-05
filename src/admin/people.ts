import { and, asc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { caseDetails, caseRoles, people, personAliases, personChanges, posts } from "@/db/schema";
import type { PersonOption, TypedPlatform } from "@/content/people";
import { type PersonKind, type Role, ROLES } from "@/content/roles";

type Executor = Pick<Db, "delete" | "insert" | "select" | "update">;
export type Actor = { discordId: string; name: string };

export const escapeLike = (text: string) => text.replace(/[\\%_]/g, (match) => `\\${match}`);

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
    .where(and(inArray(people.personId, personIds), isNull(people.mergedIntoId), isNull(people.splitIntoIds)));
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
    .where(and(ilike(personAliases.name, `%${escapeLike(query)}%`), isNull(people.mergedIntoId), isNull(people.splitIntoIds)))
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

type Result = { ok: true } | { error: string };

async function aliasesOf(db: Pick<Db, "select">, personId: number) {
  return db.select().from(personAliases).where(eq(personAliases.personId, personId)).orderBy(asc(personAliases.aliasId));
}

async function livePerson(db: Pick<Db, "select">, personId: number) {
  const [person] = await db
    .select()
    .from(people)
    .where(and(eq(people.personId, personId), isNull(people.mergedIntoId)));
  return person;
}

/** Keeps a Person's display name one of the names they go by. */
async function fixDisplayName(db: Executor, personId: number) {
  const [person, aliases] = await Promise.all([livePerson(db, personId), aliasesOf(db, personId)]);
  if (!person || aliases.length === 0 || aliases.some((alias) => alias.name === person.displayName)) return;
  await db.update(people).set({ displayName: aliases[0].name }).where(eq(people.personId, personId));
}

/** Sets which of their names a Person is shown by. */
export async function renamePerson(db: Executor, personId: number, displayName: string, actor: Actor): Promise<Result> {
  const person = await livePerson(db, personId);
  if (!person) return { error: "That Person isn't available." };
  if (!(await aliasesOf(db, personId)).some((alias) => alias.name === displayName)) return { error: "Choose one of their names." };
  await db.update(people).set({ displayName }).where(eq(people.personId, personId));
  await log(db, personId, "rename", { from: person.displayName, to: displayName }, actor);
  return { ok: true };
}

export async function setPersonKind(db: Executor, personId: number, kind: PersonKind, actor: Actor): Promise<Result> {
  const person = await livePerson(db, personId);
  if (!person) return { error: "That Person isn't available." };
  if (kind === "organization") {
    const held = await db.select({ role: caseRoles.role }).from(caseRoles).where(eq(caseRoles.personId, personId));
    const bench = held.find((row) => row.role in ROLES && ROLES[row.role as Role].individualOnly);
    if (bench) return { error: `They are ${ROLES[bench.role as Role].label.toLowerCase()} in a Case, which an organization can't be.` };
  }
  await db.update(people).set({ kind }).where(eq(people.personId, personId));
  await log(db, personId, "set_kind", { from: person.kind, to: kind }, actor);
  return { ok: true };
}

/** Removes a typed name. Forum names stay, since they come from posts. */
export async function removeAlias(db: Executor, aliasId: number, actor: Actor): Promise<Result> {
  const [alias] = await db.select().from(personAliases).where(eq(personAliases.aliasId, aliasId));
  if (!alias) return { error: "That name isn't available." };
  if (alias.platform === "forum") return { error: "Forum names come from posts. Move them to another Person instead." };
  if ((await aliasesOf(db, alias.personId)).length === 1) return { error: "A Person needs at least one name." };
  await db.delete(personAliases).where(eq(personAliases.aliasId, aliasId));
  await fixDisplayName(db, alias.personId);
  await log(db, alias.personId, "remove_alias", { platform: alias.platform, name: alias.name }, actor);
  return { ok: true };
}

/**
 * Moves a name to another Person, or to a new one. A forum name takes every
 * other name of the same forum account with it.
 */
export async function moveAlias(db: Executor, aliasId: number, targetId: number | null, actor: Actor): Promise<Result & { personId?: number }> {
  const [alias] = await db.select().from(personAliases).where(eq(personAliases.aliasId, aliasId));
  if (!alias) return { error: "That name isn't available." };
  if (targetId === alias.personId) return { error: "They already go by that name." };
  let target = targetId;
  if (target === null) {
    const [created] = await db
      .insert(people)
      .values({ kind: "individual", displayName: alias.name, createdAt: new Date() })
      .returning({ personId: people.personId });
    target = created.personId;
    await log(db, target, "create", { name: alias.name, platform: alias.platform, kind: "individual" }, actor);
  } else if (!(await livePerson(db, target))) {
    return { error: "That Person isn't available." };
  }
  const moving = alias.forumUserId
    ? and(eq(personAliases.personId, alias.personId), eq(personAliases.forumUserId, alias.forumUserId))
    : eq(personAliases.aliasId, aliasId);
  await db.update(personAliases).set({ personId: target }).where(moving);
  await fixDisplayName(db, alias.personId);
  await log(db, alias.personId, "move_alias", { platform: alias.platform, name: alias.name, to: target }, actor);
  return { ok: true, personId: target };
}

/** Merges one Person into another. The merged Person redirects, so old Corrections and links still resolve. */
export async function mergePeople(db: Executor, fromId: number, intoId: number, actor: Actor): Promise<Result> {
  if (fromId === intoId) return { error: "Choose someone else to merge into." };
  const [from, into] = await Promise.all([livePerson(db, fromId), livePerson(db, intoId)]);
  if (!from || !into || from.splitIntoIds || into.splitIntoIds) return { error: "That Person isn't available." };
  await db.update(personAliases).set({ personId: intoId }).where(eq(personAliases.personId, fromId));
  await db.update(people).set({ mergedIntoId: intoId }).where(eq(people.mergedIntoId, fromId));
  await db.update(people).set({ mergedIntoId: intoId }).where(eq(people.personId, fromId));
  await log(db, fromId, "merge", { into: intoId }, actor);
  await log(db, intoId, "merge", { from: fromId, name: from.displayName }, actor);
  return { ok: true };
}

/**
 * Makes a Person's name stand for several Persons, as when one caption line
 * named two parties. Every Case they hold a Role in gives that Role to each of
 * the Persons instead. Their names stay, so the same line matches again.
 */
export async function splitPerson(db: Executor, fromId: number, intoIds: number[], actor: Actor): Promise<Result> {
  const into = [...new Set(intoIds)];
  if (into.length < 2) return { error: "Choose at least two Persons." };
  if (into.includes(fromId)) return { error: "Choose Persons other than this one." };
  const [from, ...targets] = await Promise.all([fromId, ...into].map((personId) => livePerson(db, personId)));
  if (!from || from.splitIntoIds) return { error: "That Person isn't available." };
  if (targets.some((target) => !target || target.splitIntoIds)) return { error: "One of those Persons isn't available." };
  await db.update(people).set({ splitIntoIds: into }).where(eq(people.personId, fromId));
  await log(db, fromId, "split", { into, names: targets.map((target) => target!.displayName) }, actor);
  return { ok: true };
}

/** Makes a split Person's name stand for them alone again. */
export async function unsplitPerson(db: Executor, personId: number, actor: Actor): Promise<Result> {
  const person = await livePerson(db, personId);
  if (!person?.splitIntoIds) return { error: "That Person isn't split." };
  await db.update(people).set({ splitIntoIds: null }).where(eq(people.personId, personId));
  await log(db, personId, "unsplit", {}, actor);
  return { ok: true };
}

/** Court threads whose people may change when these Persons, names or forum accounts change. */
export async function casesFor(
  db: Pick<Db, "select" | "selectDistinct">,
  wanted: { personIds?: number[]; names?: string[]; forumUserIds?: number[] },
): Promise<number[]> {
  const personIds = wanted.personIds ?? [];
  const names = (wanted.names ?? []).map((name) => name.trim().toLowerCase());
  const forumUserIds = wanted.forumUserIds ?? [];
  const byRole = personIds.length || names.length
    ? await db
        .selectDistinct({ threadId: caseRoles.threadId })
        .from(caseRoles)
        .where(
          or(
            personIds.length ? inArray(caseRoles.personId, personIds) : undefined,
            names.length ? inArray(sql`lower(${caseRoles.name})`, names) : undefined,
          ),
        )
    : [];
  const byPost = forumUserIds.length
    ? await db
        .selectDistinct({ threadId: caseDetails.threadId })
        .from(caseDetails)
        .innerJoin(posts, eq(posts.threadId, caseDetails.threadId))
        .where(inArray(posts.authorId, forumUserIds))
    : [];
  return [...new Set([...byRole, ...byPost].map((row) => row.threadId))];
}
