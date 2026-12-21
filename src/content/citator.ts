import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { requireReader } from "@/auth/access";
import { getDb } from "@/db/client";
import { caseDetails, corrections, filingCitations, filings, posts, searchEntries, threads } from "@/db/schema";
import type { CaseType } from "./cases";
import { caseNumbersIn } from "./cited";
import { AMENDMENTS_FORUM, describeThread } from "./describe";
import { type Filing, filingLabel } from "./filings";
import type { Outcome } from "./outcomes";
import { APPROVED_SCOPE, type ForumKind } from "@/sync/scope";
import { displayedTitle } from "./titles";

export type CitingFiling = { postId: number; label: string; postedAt: Date; byCaseNumber: boolean; isDecision: boolean };
/** A Case or another document, such as an Act, whose posts cite a document. */
export type CitingDocument = {
  threadId: number;
  nodeId: number;
  title: string;
  /** "Case", "Legislation", "Executive Order" and so on. */
  kindLabel: string;
  kind: ForumKind | "single";
  isCase: boolean;
  court: string | null;
  caseType: CaseType | null;
  outcome: Outcome | null;
  filings: CitingFiling[];
};

const courtNodes = () => [...APPROVED_SCOPE.forums].filter(([, kind]) => kind === "court").map(([nodeId]) => nodeId);

type Row = {
  thread_id: number;
  node_id: number;
  prefix: string | null;
  first_post_id: number;
  position: number;
  title: string;
  case_type: CaseType | null;
  outcome: Outcome | null;
  post_id: number;
  posted_at: Date | string;
  type: Filing["type"] | null;
  detail: string | null;
  by_case_number: boolean;
  is_decision: boolean;
};

/**
 * Cases and other documents that cite this document: by linking to its
 * thread or one of its posts, or, for a Case, by naming its case number.
 * Newest first. This says nothing about whether the document is still good law.
 */
export async function loadCitingDocuments(threadId: number, title: string): Promise<CitingDocument[]> {
  await connection();
  await requireReader();
  const numbers = caseNumbersIn(title);
  const byNumber = numbers.length ? sql`fc.case_number in ${numbers}` : sql`false`;
  const rows = await getDb().execute<Row>(sql`
    select
      t.thread_id, t.node_id, t.prefix, t.first_post_id, ${displayedTitle(sql`t.thread_id`, sql`t.title`)} as title,
      cd.case_type, cd.outcome,
      p.post_id, p.position, p.posted_at, f.type, f.detail,
      bool_and(fc.case_number is not null) as by_case_number,
      t.node_id in ${courtNodes()} and exists (
        select 1 from ${searchEntries} se where se.post_id = p.post_id and se.kind = 'passage' and se.is_primary
      ) as is_decision
    from ${filingCitations} fc
    join ${threads} t on t.thread_id = fc.thread_id and t.hidden_at is null
    join ${posts} p on p.post_id = fc.post_id and p.hidden_at is null
    left join ${filings} f on f.post_id = fc.post_id
    left join ${caseDetails} cd on cd.thread_id = fc.thread_id
    where fc.thread_id <> ${threadId}
      and (
        fc.cited_thread_id = ${threadId}
        or fc.cited_post_id in (select post_id from ${posts} where thread_id = ${threadId})
        or ${byNumber}
      )
    group by t.thread_id, t.node_id, t.prefix, t.first_post_id, t.title, cd.case_type, cd.outcome, p.post_id, p.position, p.posted_at, f.type, f.detail
    order by p.posted_at desc
  `);

  const documents = new Map<number, CitingDocument>();
  for (const row of rows) {
    const info = describeThread({ threadId: row.thread_id, nodeId: row.node_id, prefix: row.prefix });
    const entry = documents.get(row.thread_id) ?? {
      threadId: row.thread_id,
      nodeId: row.node_id,
      title: row.title,
      kindLabel: info.kindLabel,
      kind: info.kind,
      isCase: info.isCourt,
      court: info.court,
      caseType: row.case_type,
      outcome: row.outcome,
      filings: [],
    };
    const label = row.type
      ? filingLabel({ type: row.type, detail: row.detail })
      : row.post_id === row.first_post_id
        ? "Text"
        : `Post #${row.position + 1}`;
    entry.filings.push({
      postId: row.post_id,
      label,
      postedAt: new Date(row.posted_at),
      byCaseNumber: row.by_case_number,
      isDecision: row.is_decision,
    });
    documents.set(row.thread_id, entry);
  }
  return [...documents.values()];
}

export const CITATOR_PAGE_SIZE = 50;

export type CitatorFilters = {
  kind?: "cases" | "legislation";
  court?: string;
  outcome?: Outcome;
  year?: number;
  decisionsOnly?: boolean;
};

const isLegislation = (document: CitingDocument) => document.kind === "legislation" || document.kind === "archive" || document.kind === "town";

/**
 * The citing documents that match the filters, newest first. The year and
 * "Decisions only" keep just the citing filings that match, and drop a
 * document with none left.
 */
export function filterCiting(documents: CitingDocument[], filters: CitatorFilters): CitingDocument[] {
  return documents.flatMap((document) => {
    if (filters.kind === "cases" && !document.isCase) return [];
    if (filters.kind === "legislation" && !isLegislation(document)) return [];
    if (filters.court && document.court !== filters.court) return [];
    if (filters.outcome && (!document.isCase || document.outcome !== filters.outcome)) return [];
    const filings = document.filings.filter(
      (filing) =>
        (!filters.year || filing.postedAt.getUTCFullYear() === filters.year) && (!filters.decisionsOnly || filing.isDecision),
    );
    return filings.length ? [{ ...document, filings }] : [];
  });
}

/** The chip choices worth showing: courts, outcomes and years that some citing document has. */
export function citatorOptions(documents: CitingDocument[]) {
  const cases = documents.filter((document) => document.isCase);
  return {
    hasCases: cases.length > 0,
    hasLegislation: documents.some(isLegislation),
    courts: [...new Set(cases.flatMap((document) => (document.court ? [document.court] : [])))].toSorted(),
    outcomes: [...new Set(cases.flatMap((document) => (document.outcome ? [document.outcome] : [])))],
    years: [...new Set(documents.flatMap((document) => document.filings.map((filing) => filing.postedAt.getUTCFullYear())))].toSorted(
      (a, b) => b - a,
    ),
    hasDecisions: documents.some((document) => document.filings.some((filing) => filing.isDecision)),
  };
}

export type CitedDocument = { threadId: number; title: string };

/** Documents that this document's own text links to, other than Cases and itself. */
export async function loadDocumentsCited(threadId: number): Promise<CitedDocument[]> {
  await connection();
  await requireReader();
  const rows = await getDb().execute<{ thread_id: number; title: string }>(sql`
    select distinct t.thread_id, ${displayedTitle(sql`t.thread_id`, sql`t.title`)} as title
    from ${filingCitations} fc
    left join ${posts} p on p.post_id = fc.cited_post_id
    join ${threads} t on t.thread_id = coalesce(fc.cited_thread_id, p.thread_id) and t.hidden_at is null
    where fc.thread_id = ${threadId} and t.thread_id <> ${threadId} and t.node_id not in ${courtNodes()}
    order by title
  `);
  return rows.map((row) => ({ threadId: row.thread_id, title: row.title }));
}

/** Visible documents by ID, with their displayed titles, in the order given. */
export async function loadDocuments(threadIds: number[]): Promise<CitedDocument[]> {
  if (threadIds.length === 0) return [];
  const rows = await getDb().execute<{ thread_id: number; title: string }>(sql`
    select t.thread_id, ${displayedTitle(sql`t.thread_id`, sql`t.title`)} as title
    from ${threads} t
    where t.thread_id in ${threadIds} and t.hidden_at is null
  `);
  const byId = new Map(rows.map((row) => [row.thread_id, { threadId: row.thread_id, title: row.title }]));
  return threadIds.flatMap((threadId) => byId.get(threadId) ?? []);
}

export type Amendment = { threadId: number; title: string; postedAt: Date };

/**
 * Amendment bills that amend this document: those that link to it, unless an
 * admin's "Amends" list for the bill leaves it out, and those whose list adds
 * it. Oldest first.
 */
export async function loadAmendedBy(threadId: number, citing: CitingDocument[]): Promise<Amendment[]> {
  const rows = await getDb().execute<{ thread_id: number; title: string; posted_at: Date | string; amends: number[] | null }>(sql`
    select t.thread_id, ${displayedTitle(sql`t.thread_id`, sql`t.title`)} as title, t.posted_at, (
      select array(select jsonb_array_elements_text(c.value->'threadIds')::int)
      from ${corrections} c
      where c.thread_id = t.thread_id and c.field = 'amends' and c.reverted_at is null
      order by c.correction_id desc limit 1
    ) as amends
    from ${threads} t
    where t.node_id = ${AMENDMENTS_FORUM} and t.hidden_at is null and t.thread_id <> ${threadId}
      and (
        t.thread_id in ${[0, ...citing.map((document) => document.threadId)]}
        or exists (
          select 1 from ${corrections} c
          where c.thread_id = t.thread_id and c.field = 'amends' and c.reverted_at is null and c.value->'threadIds' @> jsonb_build_array(${threadId}::int)
        )
      )
  `);
  return rows
    .filter((row) => (row.amends ? row.amends.includes(threadId) : true))
    .map((row) => ({ threadId: row.thread_id, title: row.title, postedAt: new Date(row.posted_at) }))
    .toSorted((a, b) => a.postedAt.getTime() - b.postedAt.getTime());
}
