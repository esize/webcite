import { inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { people, personAliases } from "@/db/schema";

type Executor = Pick<Db, "insert" | "select">;

/**
 * Makes sure every forum author has a Person. A new name for a known forum
 * user ID becomes another Alias of the same Person.
 */
export async function ensureForumPeople(db: Executor, authors: { authorId: number; authorName: string }[], now = new Date()) {
  const wanted = new Map<string, { forumUserId: number; name: string }>();
  for (const { authorId, authorName } of authors) {
    if (authorId > 0) wanted.set(`${authorId}:${authorName}`, { forumUserId: authorId, name: authorName });
  }
  if (wanted.size === 0) return;

  const ids = [...new Set([...wanted.values()].map((author) => author.forumUserId))];
  const known = await db
    .select({ personId: personAliases.personId, forumUserId: personAliases.forumUserId, name: personAliases.name })
    .from(personAliases)
    .where(inArray(personAliases.forumUserId, ids));
  const personOf = new Map(known.map((alias) => [alias.forumUserId!, alias.personId]));
  const seen = new Set(known.map((alias) => `${alias.forumUserId}:${alias.name}`));

  for (const author of wanted.values()) {
    if (seen.has(`${author.forumUserId}:${author.name}`)) continue;
    let personId = personOf.get(author.forumUserId);
    if (!personId) {
      const [created] = await db
        .insert(people)
        .values({ kind: "individual", displayName: author.name, createdAt: now })
        .returning({ personId: people.personId });
      personId = created.personId;
      personOf.set(author.forumUserId, personId);
    }
    await db
      .insert(personAliases)
      .values({ personId, platform: "forum", name: author.name, forumUserId: author.forumUserId })
      .onConflictDoNothing();
  }
}
