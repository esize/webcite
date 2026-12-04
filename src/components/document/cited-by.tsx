import { Quote } from "lucide-react";
import Link from "next/link";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { outcomeLabel } from "@/content/cases";
import type { CitingDocument } from "@/content/citator";
import { formatDate } from "@/content/describe";

const PREVIEW = 5;

function CitingItem({ item, showFilings }: { item: CitingDocument; showFilings: boolean }) {
  const what = item.isCase ? "filing" : "post";
  const outcome = item.isCase && item.outcome && item.caseType ? outcomeLabel(item.outcome, item.caseType) : null;
  const summary = [item.court ?? item.kindLabel, outcome].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-col gap-0.5">
      <Link href={`/threads/${item.threadId}`} className="font-medium underline underline-offset-4">
        {item.title}
      </Link>
      <span className="text-xs text-muted-foreground">
        {summary} · {item.filings.length === 1 ? `1 ${what} cites it` : `${item.filings.length} ${what}s cite it`}
      </span>
      {showFilings && (
        <ul className="mt-1 flex flex-col gap-0.5 pl-3 text-xs">
          {item.filings.map((filing) => (
            <li key={filing.postId}>
              <Link href={`/threads/${item.threadId}#post-${filing.postId}`} className="underline underline-offset-4">
                {filing.label}
              </Link>
              <span className="text-muted-foreground">
                {" "}
                · {formatDate(filing.postedAt)}
                {filing.isDecision && " · Decision"}
                {filing.byCaseNumber && " · by case number"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

const GOOD_LAW_NOTE =
  "Lists Cases and other documents that cite this one. It doesn't say whether this document is still good law.";

/** The Citator's panel beside a document. */
export function CitedByPanel({
  threadId,
  documents,
  isShared,
}: {
  threadId: number;
  documents: CitingDocument[];
  isShared: boolean;
}) {
  return (
    <section className="rounded-xl border bg-card p-4 text-sm shadow-sm" aria-labelledby="cited-by">
      <h2 id="cited-by" className="font-semibold">
        Cited by
      </h2>
      {documents.length === 0 ? (
        <p className="mt-1 text-muted-foreground">Nothing Webcite has cites this yet.</p>
      ) : (
        <>
          <ul className="mt-2 flex flex-col gap-2">
            {documents.slice(0, PREVIEW).map((item) => (
              <CitingItem key={item.threadId} item={item} showFilings={false} />
            ))}
          </ul>
          <Link href={`/threads/${threadId}/cited-by`} className="mt-2 inline-block text-xs underline underline-offset-4">
            {documents.length > PREVIEW ? `All ${documents.length} citing documents` : "Show where it's cited"}
          </Link>
        </>
      )}
      {isShared && <p className="mt-2 text-xs text-muted-foreground">Another Case shares this case number, so citations by number may mean either.</p>}
      <p className="mt-2 text-xs text-muted-foreground">{GOOD_LAW_NOTE}</p>
    </section>
  );
}

/** Every citing document and post, for the Citator's own page. */
export function CitedByList({ documents, emptyText }: { documents: CitingDocument[]; emptyText?: string }) {
  if (documents.length === 0) {
    return (
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Quote />
          </EmptyMedia>
          <EmptyTitle>{emptyText ? "No matches" : "Not cited yet"}</EmptyTitle>
          <EmptyDescription>{emptyText ?? "Nothing Webcite has cites this yet."}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <>
      <p className="text-sm text-muted-foreground">{GOOD_LAW_NOTE}</p>
      <ol className="flex flex-col gap-4">
        {documents.map((item) => (
          <CitingItem key={item.threadId} item={item} showFilings />
        ))}
      </ol>
    </>
  );
}
