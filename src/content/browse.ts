import { type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { caseDetails, filingCitations, posts, threads } from "@/db/schema";
import { APPROVED_SCOPE, type ForumKind } from "@/sync/scope";
import type { CaseType } from "./cases";
import { COURTS } from "./describe";
import type { Outcome } from "./outcomes";
import type { Court } from "./search";
import { displayedStatus, displayedTitle } from "./titles";

export const BROWSE_SORTS = { newest: "Newest", oldest: "Oldest", title: "A to Z", cited: "Most cited" } as const;
export type BrowseSort = keyof typeof BROWSE_SORTS;
export const BROWSE_PAGE_SIZE = 100;

export type BrowseFilters = {
  kind: ForumKind;
  /** Words the displayed title contains. */
  title?: string;
  year?: number;
  sort?: BrowseSort;
  page?: number;
  /** Legislation: the forum it was posted in. */
  forum?: number;
  /** Legislation and Executive Orders: the displayed status. */
  status?: string;
  court?: Court;
  caseType?: CaseType;
  outcome?: Outcome;
  decided?: boolean;
  /** Whether another Case appeals this one. */
  appealed?: boolean;
};

export type BrowseRow = {
  threadId: number;
  nodeId: number;
  title: string;
  status: string | null;
  postedAt: Date;
  /** How many documents cite it, when sorting by most cited. */
  citedBy: number | null;
};

export const nodesOf = (kind: ForumKind) =>
  [...APPROVED_SCOPE.forums].filter(([, forumKind]) => forumKind === kind).map(([nodeId]) => nodeId);

const title = displayedTitle(sql`t.thread_id`, sql`t.title`);
const status = displayedStatus(sql`t.thread_id`, sql`t.prefix`);
const CASE_NUMBER = String.raw`\[(\d{4})\]\s*(SCR|FCR|DCR)\s*0*(\d+)`;

/** Another visible Case appeals this one, by link or by one of its case numbers. */
const appealed = sql`exists (
  select 1 from ${caseDetails} a
  join ${threads} appeal on appeal.thread_id = a.thread_id and appeal.hidden_at is null
  where a.thread_id <> t.thread_id and (
    a.appeal_of_thread_id = t.thread_id
    or a.appeal_of_post_id in (select post_id from ${posts} where thread_id = t.thread_id)
    or a.appeal_of_case_number in (
      select '[' || m[1] || '] ' || upper(m[2]) || ' ' || m[3] from regexp_matches(${title}, ${CASE_NUMBER}, 'gi') m
    )
  )
)`;

/**
 * How many visible documents cite each thread, as the Citator counts them:
 * by linking to it or one of its posts, or by naming its case number.
 */
const citedCounts = sql`
  numbers as (
    select t.thread_id, '[' || m[1] || '] ' || upper(m[2]) || ' ' || m[3] as number
    from ${threads} t
    cross join regexp_matches(${title}, ${CASE_NUMBER}, 'gi') m
    left join ${caseDetails} cd on cd.thread_id = t.thread_id
    where t.hidden_at is null
      -- An appeal's title names the Case it appeals, so it doesn't use that number itself.
      and cd.appeal_of_case_number is distinct from '[' || m[1] || '] ' || upper(m[2]) || ' ' || m[3]
  ),
  cites as (
    select fc.thread_id as citing, coalesce(fc.cited_thread_id, cp.thread_id) as cited, fc.post_id
    from ${filingCitations} fc left join ${posts} cp on cp.post_id = fc.cited_post_id
    where fc.case_number is null
    union all
    select fc.thread_id, n.thread_id, fc.post_id
    from ${filingCitations} fc join numbers n on n.number = fc.case_number
  ),
  cited_counts as (
    select c.cited as thread_id, count(distinct c.citing)::int as cited_by
    from cites c
    join ${threads} ct on ct.thread_id = c.citing and ct.hidden_at is null
    join ${posts} p on p.post_id = c.post_id and p.hidden_at is null
    where c.cited is not null and c.cited <> c.citing
    group by c.cited
  )`;

const ORDER: Record<BrowseSort, SQL> = {
  newest: sql`t.posted_at desc, t.thread_id desc`,
  oldest: sql`t.posted_at asc, t.thread_id asc`,
  title: sql`lower(${title}) asc, t.thread_id asc`,
  cited: sql`coalesce(cc.cited_by, 0) desc, t.posted_at desc, t.thread_id desc`,
};

function conditions(filters: BrowseFilters): SQL[] {
  const nodes = nodesOf(filters.kind);
  const where: SQL[] = [sql`t.hidden_at is null`, sql`t.node_id in ${nodes}`];
  if (filters.forum && nodes.includes(filters.forum)) where.push(sql`t.node_id = ${filters.forum}`);
  if (filters.title) where.push(sql`${title} ilike ${`%${filters.title.replace(/[\\%_]/g, "\\$&")}%`}`);
  if (filters.year) where.push(sql`extract(year from t.posted_at at time zone 'UTC') = ${filters.year}`);
  if (filters.status) where.push(sql`${status} = ${filters.status}`);
  if (filters.court) {
    const courtNodes = Object.entries(COURTS).filter(([, court]) => court === filters.court).map(([node]) => Number(node));
    where.push(sql`t.node_id in ${courtNodes}`);
  }
  if (filters.caseType) where.push(sql`cd.case_type = ${filters.caseType}`);
  if (filters.outcome) where.push(sql`cd.outcome = ${filters.outcome}`);
  if (filters.decided !== undefined) where.push(filters.decided ? sql`cd.decided_at is not null` : sql`cd.decided_at is null`);
  if (filters.appealed !== undefined) where.push(filters.appealed ? appealed : sql`not ${appealed}`);
  return where;
}

/** One page of a document type's threads, filtered and sorted, with the total that match. */
export async function browseDocuments(db: Db, filters: BrowseFilters): Promise<{ rows: BrowseRow[]; total: number }> {
  const sort = filters.sort ?? "newest";
  const page = Math.max(1, filters.page ?? 1);
  const isCited = sort === "cited";
  const rows = await db.execute<{
    thread_id: number;
    node_id: number;
    title: string;
    status: string | null;
    posted_at: Date | string;
    cited_by: number | null;
    total: number;
  }>(sql`
    ${isCited ? sql`with ${citedCounts}` : sql``}
    select t.thread_id, t.node_id, ${title} as title, ${status} as status, t.posted_at,
      ${isCited ? sql`coalesce(cc.cited_by, 0)` : sql`null::int`} as cited_by,
      count(*) over ()::int as total
    from ${threads} t
    left join ${caseDetails} cd on cd.thread_id = t.thread_id
    ${isCited ? sql`left join cited_counts cc on cc.thread_id = t.thread_id` : sql``}
    where ${sql.join(conditions(filters), sql` and `)}
    order by ${ORDER[sort]}
    limit ${BROWSE_PAGE_SIZE} offset ${(page - 1) * BROWSE_PAGE_SIZE}
  `);
  return {
    total: rows[0]?.total ?? (page > 1 ? await countDocuments(db, filters) : 0),
    rows: rows.map((row) => ({
      threadId: row.thread_id,
      nodeId: row.node_id,
      title: row.title,
      status: row.status,
      postedAt: new Date(row.posted_at),
      citedBy: row.cited_by,
    })),
  };
}

async function countDocuments(db: Db, filters: BrowseFilters): Promise<number> {
  const [row] = await db.execute<{ total: number }>(sql`
    select count(*)::int as total from ${threads} t
    left join ${caseDetails} cd on cd.thread_id = t.thread_id
    where ${sql.join(conditions(filters), sql` and `)}
  `);
  return row?.total ?? 0;
}

/** The years and statuses a document type has, for its filter choices. */
export async function browseChoices(db: Db, kind: ForumKind): Promise<{ years: number[]; statuses: string[] }> {
  const [row] = await db.execute<{ years: number[] | null; statuses: string[] | null }>(sql`
    select
      array_agg(distinct extract(year from t.posted_at at time zone 'UTC')::int order by extract(year from t.posted_at at time zone 'UTC')::int desc) as years,
      array_agg(distinct ${status}) filter (where ${status} is not null) as statuses
    from ${threads} t
    where t.hidden_at is null and t.node_id in ${nodesOf(kind)}
  `);
  return { years: row?.years ?? [], statuses: (row?.statuses ?? []).toSorted((a, b) => a.localeCompare(b)) };
}
