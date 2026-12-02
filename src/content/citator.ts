import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { requireReader } from "@/auth/access";
import { getDb } from "@/db/client";
import { caseDetails, filingCitations, filings, posts, threads } from "@/db/schema";
import type { CaseType } from "./cases";
import { caseNumbersIn } from "./cited";
import { describeThread } from "./describe";
import { type Filing, filingLabel } from "./filings";
import type { Outcome } from "./outcomes";
import { APPROVED_SCOPE } from "@/sync/scope";
import { displayedTitle } from "./titles";

export type CitingFiling = { postId: number; label: string; postedAt: Date; byCaseNumber: boolean };
/** A Case or another document, such as an Act, whose posts cite a document. */
export type CitingDocument = {
  threadId: number;
  nodeId: number;
  title: string;
  /** "Case", "Legislation", "Executive Order" and so on. */
  kindLabel: string;
  isCase: boolean;
  caseType: CaseType | null;
  outcome: Outcome | null;
  filings: CitingFiling[];
};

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
      bool_and(fc.case_number is not null) as by_case_number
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
      isCase: info.isCourt,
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
    });
    documents.set(row.thread_id, entry);
  }
  return [...documents.values()];
}

export type CitedDocument = { threadId: number; title: string };

/** Documents that this document's own text links to, other than Cases and itself. */
export async function loadDocumentsCited(threadId: number): Promise<CitedDocument[]> {
  await connection();
  await requireReader();
  const courtNodes = [...APPROVED_SCOPE.forums].filter(([, kind]) => kind === "court").map(([nodeId]) => nodeId);
  const rows = await getDb().execute<{ thread_id: number; title: string }>(sql`
    select distinct t.thread_id, ${displayedTitle(sql`t.thread_id`, sql`t.title`)} as title
    from ${filingCitations} fc
    left join ${posts} p on p.post_id = fc.cited_post_id
    join ${threads} t on t.thread_id = coalesce(fc.cited_thread_id, p.thread_id) and t.hidden_at is null
    where fc.thread_id = ${threadId} and t.thread_id <> ${threadId} and t.node_id not in ${courtNodes}
    order by title
  `);
  return rows.map((row) => ({ threadId: row.thread_id, title: row.title }));
}
