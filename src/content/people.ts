import type { people, personAliases } from "@/db/schema";
import { type PersonKind, type Role, ROLE_KEYS } from "./roles";

export type Platform = (typeof personAliases.$inferSelect)["platform"];

export const PLATFORM_LABELS: Record<Platform, string> = {
  forum: "Forum",
  discord: "Discord",
  in_game: "In-game",
  legal: "Legal name",
  other: "Other",
};

/** A Person as the admin picker shows them. */
export type PersonOption = {
  personId: number;
  displayName: string;
  kind: PersonKind;
  aliases: { platform: Platform; name: string }[];
};

/** Platforms an admin can type a name for; forum names only come from posts. */
export const TYPED_PLATFORMS = ["legal", "in_game", "discord", "other"] as const satisfies Platform[];
export type TypedPlatform = (typeof TYPED_PLATFORMS)[number];

export type PersonRef = {
  personId: number;
  displayName: string;
  kind: PersonKind;
  /** The name to use in filings: a legal Alias if there is one. */
  legalName: string | null;
  forumUserIds: number[];
  /** Every name they go by, on any platform. */
  aliases: string[];
};

/** Someone holding a Role in a Case: a Person, or a name not yet linked to one. */
export type CaseRole = { person: PersonRef | null; name: string; role: Role };

/** The people a Case refers to, by ID, forum user ID and Alias. */
export type PeopleDirectory = {
  byId: Map<number, PersonRef>;
  /** Merged Persons point to the Person they were merged into. */
  redirects: Map<number, number>;
  /** Split Persons point to the Persons their name stands for. */
  splits: Map<number, number[]>;
  byForumId: Map<number, number>;
  /** Lowercased Alias to the Persons who use it. */
  byName: Map<string, number[]>;
};

export const EMPTY_DIRECTORY: PeopleDirectory = { byId: new Map(), redirects: new Map(), splits: new Map(), byForumId: new Map(), byName: new Map() };

export const nameKey = (name: string) => name.trim().toLowerCase();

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

/** The Persons who hold a Role for this one: the Persons a split name stands for, or the Person themselves. */
export function holdersOf(directory: PeopleDirectory, person: PersonRef | undefined): (PersonRef | undefined)[] {
  const into = person ? directory.splits.get(person.personId) : undefined;
  if (!into) return [person];
  return into.map((personId) => personById(directory, personId)).filter((found) => found !== undefined);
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

export function buildDirectory(
  rows: Pick<typeof people.$inferSelect, "personId" | "kind" | "displayName">[],
  aliases: Pick<typeof personAliases.$inferSelect, "personId" | "platform" | "name" | "forumUserId">[],
  redirects = new Map<number, number>(),
  splits = new Map<number, number[]>(),
): PeopleDirectory {
  const directory: PeopleDirectory = { byId: new Map(), redirects, splits, byForumId: new Map(), byName: new Map() };
  for (const row of rows) {
    const own = aliases.filter((alias) => alias.personId === row.personId);
    directory.byId.set(row.personId, {
      personId: row.personId,
      displayName: row.displayName,
      kind: row.kind,
      legalName: own.find((alias) => alias.platform === "legal")?.name ?? null,
      forumUserIds: [...new Set(own.flatMap((alias) => (alias.forumUserId ? [alias.forumUserId] : [])))],
      aliases: [...new Set(own.map((alias) => alias.name))],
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
