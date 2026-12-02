import { type SQL, sql } from "drizzle-orm";

/** A thread's displayed title: an admin's latest title Correction, or the forum's. */
export function displayedTitle(threadIdColumn: SQL | { getSQL(): SQL }, forumTitleColumn: SQL | { getSQL(): SQL }): SQL<string> {
  return sql<string>`coalesce((
    select c.value->>'title' from corrections c
    where c.thread_id = ${threadIdColumn} and c.field = 'title' and c.reverted_at is null
    order by c.correction_id desc limit 1
  ), ${forumTitleColumn})`;
}
