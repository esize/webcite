import { search } from "@paradedb/drizzle-paradedb";
import { type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { caseDetails, filings, searchEntries, searchVectors, threads } from "@/db/schema";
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
  matchedIn: "citation" | "title" | "decision" | "text" | "post" | "meaning";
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
  kind: "passage" | "title" | "meaning";
  is_primary: boolean;
  excerpt: string | null;
  total: number;
};

function toHit(row: Row, isCourt: boolean, isFuzzy: boolean): SearchHit {
  const matchedIn: SearchHit["matchedIn"] =
    row.kind === "meaning"
      ? "meaning"
      : row.kind === "title"
        ? "title"
        : !row.is_primary
          ? "post"
          : isCourt
            ? "decision"
            : "text";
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

/** Shortest word matched as the start of longer words, so short words don't match most of the text. */
const MIN_PREFIX = 3;
/** How many longer words one word's start may match. */
const PREFIX_EXPANSIONS = 200;

/** Words of only letters and digits are a single term, so can be matched as the start of longer terms. */
const isPrefixWord = (word: string) => word.length >= MIN_PREFIX && /^[\p{L}\p{N}]+$/u.test(word);

/**
 * How the words of a search match, best first: exact words, then the starts of
 * longer words, such as "multi" for "Multiman155". The typo search allows one
 * typo per word, counting swapped letters such as "harbuor" as one.
 */
function wordTiers(words: string, isFuzzy: boolean): SQL[][] {
  if (!words) return [[]];
  const match = (value: Parameters<typeof search.matchAll>[1]) => search.matchAll(searchEntries.text, value);
  if (isFuzzy) return [[match(search.fuzzy(words, 1, false, true))]];
  const list = words.split(" ");
  if (!list.some(isPrefixWord)) return [[match(words)]];
  return [
    [match(words)],
    list.map((word) =>
      isPrefixWord(word)
        ? search.phrasePrefix(searchEntries.text, [word.toLowerCase()], PREFIX_EXPANSIONS)
        : match(word),
    ),
  ];
}

async function textSearch(
  db: Db,
  filters: SearchFilters,
  isFuzzy: boolean,
  exclude: number[],
  offset: number,
  limit = PAGE_SIZE,
) {
  const { phrases, words } = parseQuery(filters.query);
  const tiers = wordTiers(words, isFuzzy).map((wordMatches) => [
    ...phrases.map((phrase) => search.phrase(searchEntries.text, phrase)),
    ...wordMatches,
  ]);
  if (tiers[0].length === 0) return { rows: [] as Row[], total: 0 };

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
      ${sql.join(
        tiers.map(
          (matches, tier) => sql`(
            select
              ${searchEntries.threadId} as thread_id,
              ${searchEntries.passageId} as passage_id,
              ${searchEntries.kind} as kind,
              ${searchEntries.isPrimary} as is_primary,
              ${sql.raw(String(tier))} as tier,
              ${search.score(searchEntries.entryId)} as score,
              ${search.snippet(searchEntries.text, { startTag: START, endTag: END, maxNumChars: 240 })} as excerpt
            from ${searchEntries}
            where ${sql.join(matches, sql` and `)} and ${scope}
            order by score desc
            limit 5000
          )`,
        ),
        sql` union all `,
      )}
    ),
    best as (
      select distinct on (thread_id) *
      from hits
      order by thread_id, (kind = 'title') desc, tier, score desc
    )
    select
      best.thread_id, best.passage_id, best.kind, best.is_primary, best.excerpt,
      ${displayedTitle(threads.threadId, threads.title)} as title, ${threads.prefix} as prefix,
      ${threads.nodeId} as node_id, ${threads.postedAt} as posted_at,
      count(*) over ()::int as total
    from best
    join ${threads} on ${threads.threadId} = best.thread_id
    where ${sql.join([...threadFilters(filters), excluded], sql` and `)}
    order by (best.kind = 'title') desc, best.tier, best.score desc
    limit ${limit} offset ${offset}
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

/** How many keyword and meaning results are merged; later pages carry on with keyword results. */
const MERGE_WINDOW = 100;

/** The nearest sections by meaning, one per document, closest first. */
async function meaningSearch(db: Db, filters: SearchFilters, vector: number[], exclude: number[]) {
  const excluded = exclude.length ? sql`${threads.threadId} not in ${exclude}` : sql`true`;
  const query = `[${vector.join(",")}]`;
  return db.transaction(async (tx) => {
    // An HNSW index returns at most ef_search rows, so allow enough to fill the window after filtering.
    await tx.execute(sql`set local hnsw.ef_search = 200`);
    const rows = await tx.execute<Row & { section: string | null }>(sql`
      with nearest as (
        select ${searchVectors.threadId} as thread_id, ${searchVectors.passageId} as passage_id,
          ${searchVectors.body} as body, ${searchVectors.section} as section,
          ${searchVectors.embedding} <=> ${query}::vector as distance
        from ${searchVectors}
        where ${searchVectors.embedding} is not null
        order by distance
        limit 200
      ),
      best as (
        select distinct on (thread_id) * from nearest order by thread_id, distance
      )
      select
        best.thread_id, best.passage_id, 'meaning' as kind, true as is_primary, best.body as excerpt, best.section,
        ${displayedTitle(threads.threadId, threads.title)} as title, ${threads.prefix} as prefix,
        ${threads.nodeId} as node_id, ${threads.postedAt} as posted_at, 0 as total
      from best
      join ${threads} on ${threads.threadId} = best.thread_id
      where ${sql.join([...threadFilters(filters), excluded], sql` and `)}
      order by best.distance
      limit ${MERGE_WINDOW}
    `);
    // The excerpt is the start of the section, without the title and label it was embedded with.
    return [...rows].map((row) => {
      const lines = (row.excerpt ?? "").split("\n").slice(row.section ? 2 : 1).join(" ");
      return { ...row, excerpt: lines.length > 240 ? `${lines.slice(0, 239)}…` : lines };
    });
  });
}

/**
 * Merges keyword and meaning results with reciprocal rank fusion: each list
 * adds 1 / (60 + rank) to a document. A document in both keeps its keyword
 * result, which has highlighted words.
 */
export function mergeByRank<T extends { thread_id: number }>(keyword: T[], meaning: T[]): T[] {
  const merged = new Map<number, { row: T; score: number; order: number }>();
  for (const [list, rows] of [[0, keyword], [1, meaning]] as const) {
    for (const [rank, row] of rows.entries()) {
      const entry = merged.get(row.thread_id);
      const score = 1 / (60 + rank + 1);
      if (entry) entry.score += score;
      else merged.set(row.thread_id, { row, score, order: list * 10_000 + rank });
    }
  }
  return [...merged.values()].toSorted((a, b) => b.score - a.score || a.order - b.order).map((entry) => entry.row);
}

const isCourtNode = (nodeId: number) => APPROVED_SCOPE.forums.get(nodeId) === ("court" satisfies ForumKind);

export type SearchOptions = {
  /** Embeds the search for finding text by meaning; without it, or if it gives null, search uses keywords only. */
  embedQuery?: (query: string) => Promise<number[] | null>;
};

export async function searchDocuments(db: Db, filters: SearchFilters, options: SearchOptions = {}) {
  const page = Math.max(1, filters.page ?? 1);
  const offset = (page - 1) * PAGE_SIZE;
  const { words } = parseQuery(filters.query);

  const citations = page === 1 ? await citationSearch(db, filters) : [];
  const citationIds = citations.map((row) => row.thread_id);

  // Meaning only helps with words to understand; filing filters cover filings, which have no embeddings.
  const vector = words && !filters.filing && options.embedQuery ? await options.embedQuery(filters.query) : null;
  const { rows, total } = vector
    ? await mergedSearch(db, filters, vector, citationIds, offset)
    : await textSearch(db, filters, false, citationIds, offset);

  const hits = [
    ...citations.map((row) => ({ ...toHit(row, isCourtNode(row.node_id), false), matchedIn: "citation" as const })),
    ...rows.map((row) => toHit(row, isCourtNode(row.node_id), false)),
  ];

  // Typos are only tried when exact spelling finds little, and rank below it.
  let similar: SearchHit[] = [];
  const keywordCount = rows.filter((row) => row.kind !== "meaning").length;
  if (page === 1 && citations.length === 0 && keywordCount < 5 && words) {
    const fuzzy = await textSearch(db, filters, true, [...citationIds, ...hits.map((hit) => hit.threadId)], 0);
    similar = fuzzy.rows.map((row) => toHit(row, isCourtNode(row.node_id), true));
  }

  return {
    hits,
    similar,
    total: total + citations.length,
    page,
    lastPage: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    duplicateCitation: citations.length > 1,
  };
}

/**
 * Keyword and meaning results merged for the first window, then the rest of
 * the keyword results, so paging and totals still work for broad searches.
 */
async function mergedSearch(db: Db, filters: SearchFilters, vector: number[], exclude: number[], offset: number) {
  const [keyword, meaning] = await Promise.all([
    textSearch(db, filters, false, exclude, 0, MERGE_WINDOW),
    meaningSearch(db, filters, vector, exclude),
  ]);
  const merged = mergeByRank(keyword.rows, meaning);
  const meaningOnly = merged.length - keyword.rows.length;
  const total = keyword.total + meaningOnly;

  const end = offset + PAGE_SIZE;
  const rows = merged.slice(offset, end);
  if (end > merged.length && keyword.total > MERGE_WINDOW) {
    const start = MERGE_WINDOW + Math.max(0, offset - merged.length);
    const more = await textSearch(db, filters, false, exclude, start, end - Math.max(offset, merged.length));
    rows.push(...more.rows);
  }
  return { rows, total };
}
