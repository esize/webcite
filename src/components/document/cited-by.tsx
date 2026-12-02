import Link from "next/link";
import { outcomeLabel } from "@/content/cases";
import type { CitingCase } from "@/content/citator";
import { formatDate } from "@/content/describe";

const PREVIEW = 5;

function CitingCaseItem({ item, showFilings }: { item: CitingCase; showFilings: boolean }) {
  return (
    <li className="flex flex-col gap-0.5">
      <Link href={`/threads/${item.threadId}`} className="font-medium underline">
        {item.title}
      </Link>
      <span className="text-xs text-muted-foreground">
        {item.outcome && item.caseType ? `${outcomeLabel(item.outcome, item.caseType)} · ` : ""}
        {item.filings.length === 1 ? "1 filing cites it" : `${item.filings.length} filings cite it`}
      </span>
      {showFilings && (
        <ul className="mt-1 flex flex-col gap-0.5 pl-3 text-xs">
          {item.filings.map((filing) => (
            <li key={filing.postId}>
              <Link href={`/threads/${item.threadId}#post-${filing.postId}`} className="underline">
                {filing.label}
              </Link>
              <span className="text-muted-foreground">
                {" "}
                · {formatDate(filing.postedAt)}
                {filing.byCaseNumber && " · by case number"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

const GOOD_LAW_NOTE = "Lists Cases whose filings cite this document. It doesn't say whether the document is still good law.";

/** The Citator's panel beside a document. */
export function CitedByPanel({ threadId, cases, isShared }: { threadId: number; cases: CitingCase[]; isShared: boolean }) {
  return (
    <section className="rounded-xl border bg-card p-4 text-sm shadow-sm" aria-labelledby="cited-by">
      <h2 id="cited-by" className="font-semibold">
        Cited by
      </h2>
      {cases.length === 0 ? (
        <p className="mt-1 text-muted-foreground">No Case filings cite this yet.</p>
      ) : (
        <>
          <ul className="mt-2 flex flex-col gap-2">
            {cases.slice(0, PREVIEW).map((item) => (
              <CitingCaseItem key={item.threadId} item={item} showFilings={false} />
            ))}
          </ul>
          <Link href={`/threads/${threadId}/cited-by`} className="mt-2 inline-block text-xs underline">
            {cases.length > PREVIEW ? `All ${cases.length} citing Cases` : "Show the citing filings"}
          </Link>
        </>
      )}
      {isShared && <p className="mt-2 text-xs text-muted-foreground">Another Case shares this case number, so citations by number may mean either.</p>}
      <p className="mt-2 text-xs text-muted-foreground">{GOOD_LAW_NOTE}</p>
    </section>
  );
}

/** Every citing Case and filing, for the Citator's own page. */
export function CitedByList({ cases }: { cases: CitingCase[] }) {
  if (cases.length === 0) return <p className="text-muted-foreground">No Case filings cite this yet.</p>;
  return (
    <>
      <p className="text-sm text-muted-foreground">{GOOD_LAW_NOTE}</p>
      <ol className="flex flex-col gap-4">
        {cases.map((item) => (
          <CitingCaseItem key={item.threadId} item={item} showFilings />
        ))}
      </ol>
    </>
  );
}
