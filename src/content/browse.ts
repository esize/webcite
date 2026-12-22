import { type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { addedDocuments, caseDetails, filingCitations, posts, threads } from "@/db/schema";
import { APPROVED_SCOPE, type ForumKind } from "@/sync/scope";
import type { CaseType } from "./cases";
import { addedDocument, listedNode } from "./added";
import { COURTS, LEGISLATION_FORUMS } from "./describe";
import type { Outcome } from "./outcomes";
import type { Court } from "./search";
import { TOWN_REFERENCES, TOWNS, type TownKey, townOf } from "./towns";
import { displayedStatus, displayedTitle } from "./titles";

export const BROWSE_SORTS = { newest: "Newest", oldest: "Oldest", title: "A to Z", cited: "Most cited" } as const;
export type BrowseSort = keyof typeof BROWSE_SORTS;
export const BROWSE_PAGE_SIZE = 100;

/** What the Browse page lists: each collection gathers one or more kinds of forum. */
export const COLLECTIONS = {
  legislation: { label: "Legislation", kinds: ["legislation"] },
  court: { label: "Cases", kinds: ["court"] },
  executive_order: { label: "Executive Orders", kinds: ["executive_order", "executive_order_archive"] },
  archive: { label: "Congress Archive", kinds: ["archive"] },
  town: { label: "Towns", kinds: ["town"] },
} as const satisfies Record<string, { label: string; kinds: ForumKind[] }>;

export type Collection = keyof typeof COLLECTIONS;
export const COLLECTION_KEYS = Object.keys(COLLECTIONS) as Collection[];
export const isCollection = (value: string | undefined): value is Collection => !!value && Object.hasOwn(COLLECTIONS, value);

/** The collection a document belongs to, by its forum, or as one of a town's reference threads. */
export function collectionOf(thread: { threadId: number; nodeId: number }): Collection | null {
  if (townOf(thread)) return "town";
  if (addedDocument(thread.threadId)?.forum === null) return null;
  const kind = APPROVED_SCOPE.forums.get(listedNode(thread));
  return COLLECTION_KEYS.find((key) => (COLLECTIONS[key].kinds as readonly ForumKind[]).includes(kind as ForumKind)) ?? null;
}

/** The forums a collection is posted in, or every forum WebCite reads. */
export const nodesOf = (collection?: Collection) =>
  [...APPROVED_SCOPE.forums.keys()].filter((nodeId) => !collection || collectionOf({ threadId: 0, nodeId }) === collection);

const TOWN_THREADS = TOWN_REFERENCES.map(([threadId]) => threadId);

/** The forum a document counts as posted in: the one an Admin listed it in, none (0) for other Added Documents, or its own. */
export const listedNodeSql = (threadId: SQL, nodeId: SQL) =>
  sql`coalesce((select coalesce(a.forum, 0) from ${addedDocuments} a where a.thread_id = ${threadId}), ${nodeId})`;

/** Added Documents an Admin listed with a town, or with the given one. */
export const addedToTownSql = (threadId: SQL, town?: TownKey) =>
  sql`${threadId} in (select a.thread_id from ${addedDocuments} a where ${town ? sql`a.town = ${town}` : sql`a.town is not null`})`;

const LISTED_NODE = listedNodeSql(sql`t.thread_id`, sql`t.node_id`);
const addedToTown = (town?: TownKey) => addedToTownSql(sql`t.thread_id`, town);

/** Documents in a collection, or in any: towns' reference threads sit outside the forums WebCite reads whole. */
function inCollection(collection?: Collection): SQL {
  const nodes = sql`${LISTED_NODE} in ${nodesOf(collection)}`;
  return !collection || collection === "town" ? sql`(${nodes} or t.thread_id in ${TOWN_THREADS} or ${addedToTown()})` : nodes;
}

/** A town's Acts of Council and reference threads. */
function inTown(town: TownKey): SQL {
  const { actsForum, references } = TOWNS[town];
  return sql`(t.node_id = ${actsForum} or t.thread_id in ${Object.keys(references).map(Number)} or ${addedToTown(town)})`;
}

/** Names for the forums a collection can be narrowed to. */
export const FORUM_LABELS: Record<number, string> = { ...LEGISLATION_FORUMS, 79: "In force", 2112: "Archived" };

export type BrowseFilters = {
  /** Every collection when not set. */
  collection?: Collection;
  /** Words the displayed title contains. */
  title?: string;
  year?: number;
  sort?: BrowseSort;
  page?: number;
  /** The forum it was posted in, within its collection. */
  forum?: number;
  town?: TownKey;
  /** The displayed status, such as "Repealed". */
  status?: string;
  court?: Court;
  caseType?: CaseType;
  outcome?: Outcome;
  /** Whether another Case appeals this one. */
  appealed?: boolean;
};

/** The filters the Browse page offers counts for. */
export type Facet = "collection" | "forum" | "town" | "status" | "court" | "caseType" | "outcome" | "appealed" | "year";

/** Which filters each collection offers, in the order they are shown. */
export const FACETS_OF: Record<Collection | "all", Facet[]> = {
  all: ["year"],
  legislation: ["forum", "status", "year"],
  court: ["court", "caseType", "outcome", "appealed", "year"],
  executive_order: ["forum", "status", "year"],
  archive: ["status", "year"],
  town: ["town", "status", "year"],
};

export type FacetCounts = Partial<Record<Facet, Map<string, number>>>;

export type BrowseRow = {
  threadId: number;
  nodeId: number;
  title: string;
  status: string | null;
  postedAt: Date;
  caseType: CaseType | null;
  outcome: Outcome | null;
  /** How many documents cite it, when sorting by most cited. */
  citedBy: number | null;
};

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
  const nodes = nodesOf(filters.collection);
  const where: SQL[] = [sql`t.hidden_at is null`, inCollection(filters.collection)];
  if (filters.forum && nodes.includes(filters.forum)) where.push(sql`${LISTED_NODE} = ${filters.forum}`);
  if (filters.town) where.push(inTown(filters.town));
  if (filters.title) where.push(sql`${title} ilike ${`%${filters.title.replace(/[\\%_]/g, "\\$&")}%`}`);
  if (filters.year) where.push(sql`extract(year from t.posted_at at time zone 'UTC') = ${filters.year}`);
  if (filters.status) where.push(sql`${status} = ${filters.status}`);
  if (filters.court) {
    const courtNodes = Object.entries(COURTS).filter(([, court]) => court === filters.court).map(([node]) => Number(node));
    where.push(sql`t.node_id in ${courtNodes}`);
  }
  if (filters.caseType) where.push(sql`cd.case_type = ${filters.caseType}`);
  if (filters.outcome) where.push(sql`cd.outcome = ${filters.outcome}`);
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
    case_type: string | null;
    outcome: string | null;
    cited_by: number | null;
    total: number;
  }>(sql`
    ${isCited ? sql`with ${citedCounts}` : sql``}
    select t.thread_id, ${LISTED_NODE} as node_id, ${title} as title, ${status} as status, t.posted_at, cd.case_type, cd.outcome,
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
      caseType: (row.case_type as CaseType | null) ?? null,
      outcome: (row.outcome as Outcome | null) ?? null,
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

const courtOf = sql.join(
  [
    sql`case`,
    ...Object.entries(COURTS).map(([node, court]) => sql`when t.node_id = ${Number(node)} then ${court}`),
    sql`end`,
  ],
  sql` `,
);

const collectionCase = sql.join(
  // Towns come first, since their reference threads are in no collection's forums.
  [sql`case`, ...["town" as const, ...COLLECTION_KEYS.filter((key) => key !== "town")].map((key) => sql`when ${inCollection(key)} then ${key}`), sql`end`],
  sql` `,
);

const FACET_VALUES: Record<Facet, SQL> = {
  collection: collectionCase,
  forum: sql`${LISTED_NODE}::text`,
  town: sql.join([sql`case`, ...Object.keys(TOWNS).map((key) => sql`when ${inTown(key as TownKey)} then ${key}`), sql`end`], sql` `),
  status,
  court: courtOf,
  caseType: sql`cd.case_type`,
  outcome: sql`cd.outcome`,
  appealed: sql`case when ${appealed} then 'yes' else 'no' end`,
  year: sql`extract(year from t.posted_at at time zone 'UTC')::int::text`,
};

/** The filter a facet sets, cleared so its own choices are counted against the others. */
const WITHOUT: Record<Facet, (filters: BrowseFilters) => BrowseFilters> = {
  // Collections are counted for the title and year only, since other filters belong to one collection.
  collection: ({ title, year }) => ({ title, year }),
  forum: (filters) => ({ ...filters, forum: undefined }),
  town: (filters) => ({ ...filters, town: undefined }),
  status: (filters) => ({ ...filters, status: undefined }),
  court: (filters) => ({ ...filters, court: undefined }),
  caseType: (filters) => ({ ...filters, caseType: undefined }),
  outcome: (filters) => ({ ...filters, outcome: undefined }),
  appealed: (filters) => ({ ...filters, appealed: undefined }),
  year: (filters) => ({ ...filters, year: undefined }),
};

/** How many documents each choice of each facet would show, given the other filters. */
export async function browseFacets(db: Db, filters: BrowseFilters, facets: Facet[]): Promise<FacetCounts> {
  const entries = await Promise.all(
    facets.map(async (facet) => {
      const rows = await db.execute<{ value: string | null; count: number }>(sql`
        select ${FACET_VALUES[facet]} as value, count(*)::int as count
        from ${threads} t
        left join ${caseDetails} cd on cd.thread_id = t.thread_id
        where ${sql.join(conditions(WITHOUT[facet](filters)), sql` and `)}
        group by 1
      `);
      const counts = new Map(rows.filter((row) => row.value !== null).map((row) => [String(row.value), row.count]));
      return [facet, counts] as const;
    }),
  );
  return Object.fromEntries(entries);
}
