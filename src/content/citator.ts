import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { requireReader } from "@/auth/access";
import { getDb } from "@/db/client";
import { caseDetails, filingCitations, filings, posts, threads } from "@/db/schema";
import type { CaseType } from "./cases";
import { caseNumbersIn } from "./cited";
import { type Filing, filingLabel } from "./filings";
import type { Outcome } from "./outcomes";
import { displayedTitle } from "./titles";

export type CitingFiling = { postId: number; label: string; postedAt: Date; byCaseNumber: boolean };
export type CitingCase = {
  threadId: number;
  title: string;
  caseType: CaseType | null;
  outcome: Outcome | null;
  filings: CitingFiling[];
};

type Row = {
  thread_id: number;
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
 * Cases whose filings cite this document: by linking to its thread or one
 * of its posts, or, for a Case, by naming its case number. Newest first.
 * This says nothing about whether the document is still good law.
 */
export async function loadCitingCases(threadId: number, title: string): Promise<CitingCase[]> {
  await connection();
  await requireReader();
  const numbers = caseNumbersIn(title);
  const byNumber = numbers.length ? sql`fc.case_number in ${numbers}` : sql`false`;
  const rows = await getDb().execute<Row>(sql`
    select
      t.thread_id, ${displayedTitle(sql`t.thread_id`, sql`t.title`)} as title,
      cd.case_type, cd.outcome,
      p.post_id, p.posted_at, f.type, f.detail,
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
    group by t.thread_id, t.title, cd.case_type, cd.outcome, p.post_id, p.posted_at, f.type, f.detail
    order by p.posted_at desc
  `);

  const cases = new Map<number, CitingCase>();
  for (const row of rows) {
    const entry = cases.get(row.thread_id) ?? {
      threadId: row.thread_id,
      title: row.title,
      caseType: row.case_type,
      outcome: row.outcome,
      filings: [],
    };
    entry.filings.push({
      postId: row.post_id,
      label: row.type ? filingLabel({ type: row.type, detail: row.detail }) : "Post",
      postedAt: new Date(row.posted_at),
      byCaseNumber: row.by_case_number,
    });
    cases.set(row.thread_id, entry);
  }
  return [...cases.values()];
}
