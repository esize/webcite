import { inArray, isNull, sql } from "drizzle-orm";
import { type Actor, addAlias, casesFor, createPerson } from "@/admin/people";
import type { Db } from "@/db/client";
import { caseRoles, personAliases } from "@/db/schema";
import { indexThread } from "./search-index";

const ORGANIZATION_WORDS = new Set(
  "commonwealth government state department ministry office agency bureau council town city county republic law legal firm partners bar association bank exchange corporation corp company inc llc llp ltd group holdings enterprises industries realty insurance trust union casino society foundation university".split(" "),
);
const FILLER_WORDS = new Set(["of", "the", "and", "&", "at", "co"]);
/** Words that mean a caption line held more than a party's name. */
const NOT_A_NAME = /represent|counsel|attorney|on behalf|appeal|lawsuit|law suit|petition|violation|plaintiff|defendant|proof|\bv\.|\bfcr\b|[:;|()[\]?]| - |^\W|^\d/i;
const SUFFIXES = /\s+(inc|llc|llp|ltd)$/;
/** Short names for an organization that also goes by a longer one. */
const SAME_AS: Record<string, string> = { commonwealth: "commonwealth of redmont" };

export const IMPORT_ACTOR: Actor = { discordId: "system", name: "Organization import" };

/** Groups spellings that differ only by case, punctuation, a leading "The" or a company suffix. */
export function organizationKey(name: string) {
  const key = name
    .toLowerCase()
    .replace(/[.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^the /, "")
    .replace(SUFFIXES, "");
  return SAME_AS[key] ?? key;
}

/** Whether a name from a Case caption reads like an organization rather than a username. */
export function looksLikeOrganization(name: string) {
  const trimmed = name.trim();
  if (NOT_A_NAME.test(trimmed)) return false;
  // A comma may only come before a company suffix, as in "Volt Bank, Inc".
  if (/,(?!\s*(inc|llc|llp|ltd)\.?$)/i.test(trimmed)) return false;
  const key = organizationKey(trimmed);
  if (Object.values(SAME_AS).includes(key)) return true;
  const words = key.split(" ");
  return words.some((word) => ORGANIZATION_WORDS.has(word)) && words.some((word) => !ORGANIZATION_WORDS.has(word) && !FILLER_WORDS.has(word));
}

/**
 * Makes an organization Person for each group of unlinked Case names that
 * look like an organization, named after its most used spelling, with every
 * spelling as a legal Alias. Names that already belong to someone are left
 * alone. Rebuilds the Cases they appear in so their Roles link to the new Persons.
 */
export async function createOrganizations(db: Db) {
  const rows = await db
    .select({ name: caseRoles.name, uses: sql<number>`count(*)`.mapWith(Number) })
    .from(caseRoles)
    .where(isNull(caseRoles.personId))
    .groupBy(caseRoles.name);

  const groups = new Map<string, { name: string; uses: number }[]>();
  for (const row of rows) {
    const name = row.name.trim();
    if (!looksLikeOrganization(name)) continue;
    const key = organizationKey(name);
    groups.set(key, [...(groups.get(key) ?? []), { name, uses: row.uses }]);
  }
  const names = [...groups.values()].flat().map((entry) => entry.name.toLowerCase());
  const taken = new Set(
    names.length
      ? (
          await db
            .select({ name: sql<string>`lower(${personAliases.name})` })
            .from(personAliases)
            .where(inArray(sql`lower(${personAliases.name})`, names))
        ).map((row) => row.name)
      : [],
  );

  const created: string[] = [];
  for (const spellings of groups.values()) {
    if (spellings.some((entry) => taken.has(entry.name.toLowerCase()))) continue;
    const [first, ...rest] = spellings.sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name));
    await db.transaction(async (tx) => {
      const person = await createPerson(tx, { name: first.name, platform: "legal", kind: "organization" }, IMPORT_ACTOR);
      for (const entry of rest) await addAlias(tx, person.personId, "legal", entry.name, IMPORT_ACTOR, true);
      for (const threadId of await casesFor(tx, { names: spellings.map((entry) => entry.name) })) await indexThread(tx, threadId, true);
    });
    created.push(first.name);
  }
  return created;
}
