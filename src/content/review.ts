import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { APPROVED_SCOPE } from "@/sync/scope";
import { displayedTitle } from "./titles";

export type ReviewItem = { threadId: number; title: string; reasons: string[] };

const CLOSED = "(dismissed|adjourned|denied|granted|accepted|closed)";

/** Items an admin should look at. Only shown to admins. */
export async function loadReviewItems(db: Db, limit = 200): Promise<ReviewItem[]> {
  const courtNodes = [...APPROVED_SCOPE.forums].filter(([, kind]) => kind === "court").map(([node]) => node);
  const rows = await db.execute<{ thread_id: number; title: string; reason: string }>(sql`
    select t.thread_id, ${displayedTitle(sql`t.thread_id`, sql`t.title`)} as title, 'Its forum prefix may now exclude it' as reason
    from threads t
    where t.hidden_at is null and t.needs_scope_review
    union all
    select t.thread_id, ${displayedTitle(sql`t.thread_id`, sql`t.title`)} as title, 'Looks closed, but no Decision was found' as reason
    from threads t
    where t.hidden_at is null and t.node_id in ${courtNodes} and t.prefix ~* ${CLOSED}
      and not exists (
        select 1 from search_entries e where e.thread_id = t.thread_id and e.kind = 'passage' and e.is_primary
      )
    union all
    select distinct t.thread_id, ${displayedTitle(sql`t.thread_id`, sql`t.title`)} as title, 'The forum text changed after an admin change' as reason
    from corrections c
    join threads t on t.thread_id = c.thread_id
    left join lateral (
      select max(v.first_seen_at) as latest from post_versions v where v.post_id = c.post_id
    ) v on true
    where c.reverted_at is null and t.hidden_at is null
      and ((c.post_id is not null and v.latest > c.created_at)
        or (c.field = 'title' and c.value->>'forumTitle' is distinct from t.title))
  `);

  const items = new Map<number, ReviewItem>();
  for (const row of rows) {
    const item = items.get(row.thread_id) ?? { threadId: row.thread_id, title: row.title, reasons: [] };
    item.reasons.push(row.reason);
    items.set(row.thread_id, item);
  }
  return [...items.values()].sort((a, b) => b.threadId - a.threadId).slice(0, limit);
}
