import { Column, getColumnTable, getTableName, is, type SQL, sql } from "drizzle-orm";

/**
 * Names a column with its table. The query builder leaves single-table columns
 * unqualified, and inside a subquery on corrections, "thread_id" would then
 * mean corrections.thread_id.
 */
function qualified(column: SQL | Column): SQL {
  if (!is(column, Column)) return column;
  return sql`${sql.identifier(getTableName(getColumnTable(column)))}.${sql.identifier(column.name)}`;
}

/** A thread's displayed title: an admin's latest title Correction, or the forum's. */
export function displayedTitle(threadIdColumn: SQL | Column, forumTitleColumn: SQL | Column): SQL<string> {
  return sql<string>`coalesce((
    select c.value->>'title' from corrections c
    where c.thread_id = ${qualified(threadIdColumn)} and c.field = 'title' and c.reverted_at is null
    order by c.correction_id desc limit 1
  ), ${qualified(forumTitleColumn)})`;
}

/** A thread's displayed status: an admin's latest status Correction, or the forum's prefix. */
export function displayedStatus(threadIdColumn: SQL | Column, prefixColumn: SQL | Column): SQL<string | null> {
  return sql<string | null>`coalesce((
    select nullif(c.value->>'status', '') from corrections c
    where c.thread_id = ${qualified(threadIdColumn)} and c.field = 'status' and c.reverted_at is null
    order by c.correction_id desc limit 1
  ), nullif(${qualified(prefixColumn)}, ''))`;
}
