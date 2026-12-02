import { search } from "@paradedb/drizzle-paradedb";
import { type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { caseDetails, filings, searchEntries, threads } from "@/db/schema";
import { APPROVED_SCOPE, type ForumKind } from "@/sync/scope";
import type { CaseType } from "./cases";
import { COURTS } from "./describe";
import type { FilingType, Result } from "./filings";
import type { Outcome } from "./outcomes";
import { displayedTitle } from "./titles";

export const SEARCH_KINDS = ["legislation", "archive", "executive_order", "executive_order_archive", "court"] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number] | "reference";
export type Court = "District Court" | "Federal Court" | "Supreme Court";

export type SearchFilters = {
  query: string;
  kind?: SearchKind;
  court?: Court;
  year?: number;
  hasDecision?: boolean;
  allPosts?: boolean;
  caseType?: CaseType;
  filing?: FilingType;
  result?: Result;
  outcome?: Outcome;
  page?: number;
};

export type SearchHit = {
  threadId: number;
  title: string;
  prefix: string | null;
  nodeId: number;
  postedAt: Date;
  passageId: number | null;
  matchedIn: "citation" | "title" | "decision" | "text" | "post";
  /** Plain text with highlighted parts. Never contains HTML. */
  excerpt: { text: string; isMatch: boolean }[];
  isFuzzy: boolean;
};

const PAGE_SIZE = 20;
// Private-use characters mark highlights, so excerpts can be escaped as plain text.
const START = "";
const END = "";
const CITATION = /\[(\d{4})\]\s*(SCR|FCR|DCR)\s*0*(\d+)/i;

export function splitHighlights(excerpt: string): SearchHit["excerpt"] {
  const parts: SearchHit["excerpt"] = [];
  for (const [index, piece] of excerpt.split(new RegExp(`[${START}${END}]`)).entries()) {
    if (piece) parts.push({ text: piece, isMatch: index % 2 === 1 });
  }
  return parts;
}

/** Splits a query into quoted phrases and remaining words. */
export function parseQuery(query: string) {
  const phrases = [...query.matchAll(/"([^"]+)"/g)].map((match) => match[1].trim()).filter(Boolean);
  const words = query.replace(/"[^"]*"/g, " ").replace(/\s+/g, " ").trim();
  return { phrases, words };
}

function nodesFor(kind: SearchKind): number[] {
  if (kind === "reference") return [...APPROVED_SCOPE.threads.values()];
  return [...APPROVED_SCOPE.forums].filter(([, forumKind]) => forumKind === kind).map(([nodeId]) => nodeId);
}

function threadFilters(filters: SearchFilters): SQL[] {
  const conditions: SQL[] = [sql`${threads.hiddenAt} is null`];
  if (filters.kind === "reference") {
    conditions.push(sql`${threads.threadId} in ${[...APPROVED_SCOPE.threads.keys()]}`);
  } else if (filters.kind) {
    conditions.push(sql`${threads.nodeId} in ${nodesFor(filters.kind)}`);
  }
  if (filters.court) {
    const nodes = Object.entries(COURTS).filter(([, court]) => court === filters.court).map(([node]) => Number(node));
    conditions.push(sql`${threads.nodeId} in ${nodes}`);
  }
  if (filters.year) {
    conditions.push(sql`extract(year from ${threads.postedAt} at time zone 'UTC') = ${filters.year}`);
  }
  if (filters.hasDecision !== undefined) {
    const courtNodes = nodesFor("court");
    const decided = sql`exists (
      select 1 from ${searchEntries} d
      where d.thread_id = ${threads.threadId} and d.kind = 'passage' and d.is_primary
    )`;
    conditions.push(sql`${threads.nodeId} in ${courtNodes}`);
    conditions.push(filters.hasDecision ? decided : sql`not ${decided}`);
  }
  if (filters.outcome) {
    conditions.push(sql`exists (
      select 1 from ${caseDetails} cd where cd.thread_id = ${threads.threadId} and cd.outcome = ${filters.outcome}
    )`);
  }
  if (filters.caseType) {
    conditions.push(sql`exists (
      select 1 from ${caseDetails} cd where cd.thread_id = ${threads.threadId} and cd.case_type = ${filters.caseType}
    )`);
  }
  if (filters.filing || filters.result) {
    const type = filters.filing ? sql`and f.type = ${filters.filing}` : sql``;
    const result = filters.result ? sql`and f.result = ${filters.result}` : sql``;
    conditions.push(sql`exists (
      select 1 from ${filings} f where f.thread_id = ${threads.threadId} ${type} ${result}
    )`);
  }
  return conditions;
}

type Row = {
  thread_id: number;
  title: string;
  prefix: string | null;
  node_id: number;
  posted_at: Date | string;
  passage_id: number | null;
  kind: "passage" | "title";
  is_primary: boolean;
  excerpt: string | null;
  total: number;
};

function toHit(row: Row, isCourt: boolean, isFuzzy: boolean): SearchHit {
  const matchedIn: SearchHit["matchedIn"] =
    row.kind === "title" ? "title" : !row.is_primary ? "post" : isCourt ? "decision" : "text";
  return {
    threadId: row.thread_id,
    title: row.title,
    prefix: row.prefix,
    nodeId: row.node_id,
    postedAt: new Date(row.posted_at),
    passageId: row.passage_id,
    matchedIn,
    excerpt: splitHighlights(row.excerpt ?? row.title),
    isFuzzy,
  };
}

async function textSearch(db: Db, filters: SearchFilters, isFuzzy: boolean, exclude: number[], offset: number) {
  const { phrases, words } = parseQuery(filters.query);
  const matches: SQL[] = phrases.map((phrase) => search.phrase(searchEntries.text, phrase));
  if (words) {
    matches.push(
      // One typo per word, counting swapped letters such as "harbuor" as one.
      search.matchAll(searchEntries.text, isFuzzy ? search.fuzzy(words, 1, false, true) : words),
    );
  }
  if (matches.length === 0) return { rows: [] as Row[], total: 0 };

  // A filing filter searches every post of that type, plus titles and people.
  const scope = filters.filing
    ? sql`(${searchEntries.kind} = 'title' or exists (
        select 1 from ${filings} f where f.post_id = ${searchEntries.postId} and f.type = ${filters.filing}
        ${filters.result ? sql`and f.result = ${filters.result}` : sql``}
      ))`
    : filters.allPosts
      ? sql`true`
      : sql`${searchEntries.isPrimary}`;
  const excluded = exclude.length ? sql`${threads.threadId} not in ${exclude}` : sql`true`;
  const result = await db.execute<Row>(sql`
    with hits as (
      select
        ${searchEntries.threadId} as thread_id,
        ${searchEntries.passageId} as passage_id,
        ${searchEntries.kind} as kind,
        ${searchEntries.isPrimary} as is_primary,
        ${search.score(searchEntries.entryId)} as score,
        ${search.snippet(searchEntries.text, { startTag: START, endTag: END, maxNumChars: 240 })} as excerpt
      from ${searchEntries}
      where ${sql.join(matches, sql` and `)} and ${scope}
      order by score desc
      limit 5000
    ),
    best as (
      select distinct on (thread_id) *
      from hits
      order by thread_id, (kind = 'title') desc, score desc
    )
    select
      best.thread_id, best.passage_id, best.kind, best.is_primary, best.excerpt,
      ${displayedTitle(threads.threadId, threads.title)} as title, ${threads.prefix} as prefix,
      ${threads.nodeId} as node_id, ${threads.postedAt} as posted_at,
      count(*) over ()::int as total
    from best
    join ${threads} on ${threads.threadId} = best.thread_id
    where ${sql.join([...threadFilters(filters), excluded], sql` and `)}
    order by (best.kind = 'title') desc, best.score desc
    limit ${PAGE_SIZE} offset ${offset}
  `);
  return { rows: [...result], total: result[0]?.total ?? 0 };
}

async function citationSearch(db: Db, filters: SearchFilters) {
  const match = CITATION.exec(filters.query);
  if (!match) return [];
  const [, year, court, number] = match;
  const pattern = `\\[${year}\\]\\s*${court}\\s*0*${number}(?![0-9])`;
  const result = await db.execute<Row>(sql`
    select ${threads.threadId} as thread_id, null::int as passage_id, 'title' as kind, true as is_primary,
      null as excerpt, ${displayedTitle(threads.threadId, threads.title)} as title, ${threads.prefix} as prefix,
      ${threads.nodeId} as node_id, ${threads.postedAt} as posted_at, 0 as total
    from ${threads}
    where ${displayedTitle(threads.threadId, threads.title)} ~* ${pattern}
      and ${sql.join(threadFilters(filters), sql` and `)}
    order by ${threads.postedAt}
  `);
  return [...result];
}

const isCourtNode = (nodeId: number) => APPROVED_SCOPE.forums.get(nodeId) === ("court" satisfies ForumKind);

export async function searchDocuments(db: Db, filters: SearchFilters) {
  const page = Math.max(1, filters.page ?? 1);
  const offset = (page - 1) * PAGE_SIZE;

  const citations = page === 1 ? await citationSearch(db, filters) : [];
  const citationIds = citations.map((row) => row.thread_id);
  const exact = await textSearch(db, filters, false, citationIds, offset);

  const hits = [
    ...citations.map((row) => ({ ...toHit(row, isCourtNode(row.node_id), false), matchedIn: "citation" as const })),
    ...exact.rows.map((row) => toHit(row, isCourtNode(row.node_id), false)),
  ];

  // Typos are only tried when exact spelling finds little, and rank below it.
  let similar: SearchHit[] = [];
  if (page === 1 && citations.length === 0 && exact.total < 5 && parseQuery(filters.query).words) {
    const fuzzy = await textSearch(db, filters, true, [...citationIds, ...hits.map((hit) => hit.threadId)], 0);
    similar = fuzzy.rows.map((row) => toHit(row, isCourtNode(row.node_id), true));
  }

  return {
    hits,
    similar,
    total: exact.total + citations.length,
    page,
    lastPage: Math.max(1, Math.ceil(exact.total / PAGE_SIZE)),
    duplicateCitation: citations.length > 1,
  };
}
