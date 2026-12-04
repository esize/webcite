import { inArray, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { people, personAliases } from "@/db/schema";
import { type PersonKind, type Role, ROLE_KEYS } from "./roles";

export type Platform = (typeof personAliases.$inferSelect)["platform"];

export type PersonRef = {
  personId: number;
  displayName: string;
  kind: PersonKind;
  /** The name to use in filings: a legal Alias if there is one. */
  legalName: string | null;
  forumUserIds: number[];
};

/** Someone holding a Role in a Case: a Person, or a name not yet linked to one. */
export type CaseRole = { person: PersonRef | null; name: string; role: Role };

/** The people a Case refers to, by ID, forum user ID and Alias. */
export type PeopleDirectory = {
  byId: Map<number, PersonRef>;
  /** Merged Persons point to the Person they were merged into. */
  redirects: Map<number, number>;
  byForumId: Map<number, number>;
  /** Lowercased Alias to the Persons who use it. */
  byName: Map<string, number[]>;
};

export const EMPTY_DIRECTORY: PeopleDirectory = { byId: new Map(), redirects: new Map(), byForumId: new Map(), byName: new Map() };

const nameKey = (name: string) => name.trim().toLowerCase();

export function personById(directory: PeopleDirectory, personId: number) {
  return directory.byId.get(directory.redirects.get(personId) ?? personId);
}

export function personByForumId(directory: PeopleDirectory, forumUserId: number) {
  const personId = directory.byForumId.get(forumUserId);
  return personId ? directory.byId.get(personId) : undefined;
}

/** The one Person who goes by this name, or undefined when none or several do. */
export function personByName(directory: PeopleDirectory, name: string) {
  const matches = directory.byName.get(nameKey(name)) ?? [];
  return matches.length === 1 ? directory.byId.get(matches[0]) : undefined;
}

/** The Person behind a forum post. */
export function personForAuthor(directory: PeopleDirectory, author: { authorId: number; authorName: string }) {
  return author.authorId ? personByForumId(directory, author.authorId) : personByName(directory, author.authorName);
}

export function isSameHolder(a: CaseRole, b: CaseRole) {
  if (a.person && b.person) return a.person.personId === b.person.personId;
  return nameKey(a.name) === nameKey(b.name);
}

const ROLE_ORDER = new Map(ROLE_KEYS.map((role, index) => [role, index]));

/** Groups Case Roles by Role, in the order of the Role list. */
export function groupByRole(roles: CaseRole[]) {
  const groups = new Map<Role, CaseRole[]>();
  for (const item of roles) groups.set(item.role, [...(groups.get(item.role) ?? []), item]);
  return [...groups.entries()]
    .map(([role, holders]) => ({ role, holders }))
    .sort((a, b) => ROLE_ORDER.get(a.role)! - ROLE_ORDER.get(b.role)!);
}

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

export function buildDirectory(
  rows: Pick<typeof people.$inferSelect, "personId" | "kind" | "displayName">[],
  aliases: Pick<typeof personAliases.$inferSelect, "personId" | "platform" | "name" | "forumUserId">[],
  redirects = new Map<number, number>(),
): PeopleDirectory {
  const directory: PeopleDirectory = { byId: new Map(), redirects, byForumId: new Map(), byName: new Map() };
  for (const row of rows) {
    const own = aliases.filter((alias) => alias.personId === row.personId);
    directory.byId.set(row.personId, {
      personId: row.personId,
      displayName: row.displayName,
      kind: row.kind,
      legalName: own.find((alias) => alias.platform === "legal")?.name ?? null,
      forumUserIds: [...new Set(own.flatMap((alias) => (alias.forumUserId ? [alias.forumUserId] : [])))],
    });
    for (const name of new Set([row.displayName, ...own.map((alias) => alias.name)].map(nameKey))) {
      directory.byName.set(name, [...(directory.byName.get(name) ?? []), row.personId]);
    }
  }
  for (const alias of aliases) {
    if (alias.forumUserId) directory.byForumId.set(alias.forumUserId, alias.personId);
  }
  return directory;
}
