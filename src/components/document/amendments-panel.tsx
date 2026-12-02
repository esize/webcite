import Link from "next/link";
import type { CitedDocument, CitingDocument } from "@/content/citator";
import { formatDate } from "@/content/describe";

const NOTE = "Found from links. A bill can also link to Acts it only mentions.";

/** Amendment bills, posted in their own threads, that link to this document. */
export function AmendedByPanel({ amendments }: { amendments: CitingDocument[] }) {
  if (amendments.length === 0) return null;
  const oldestFirst = amendments.toSorted((a, b) => firstDate(a) - firstDate(b));
  return (
    <section className="rounded-xl border bg-card p-4 text-sm shadow-sm" aria-labelledby="amended-by">
      <h2 id="amended-by" className="font-semibold">
        Amended by
      </h2>
      <ol className="mt-2 flex flex-col gap-1.5">
        {oldestFirst.map((amendment) => (
          <li key={amendment.threadId}>
            <Link href={`/threads/${amendment.threadId}`} className="underline">
              {amendment.title}
            </Link>
            <span className="block text-xs text-muted-foreground">{formatDate(new Date(firstDate(amendment)))}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-xs text-muted-foreground">{NOTE}</p>
    </section>
  );
}

/** The documents an amendment bill links to, which it likely amends. */
export function AmendsPanel({ documents }: { documents: CitedDocument[] }) {
  if (documents.length === 0) return null;
  return (
    <section className="rounded-xl border bg-card p-4 text-sm shadow-sm" aria-labelledby="amends">
      <h2 id="amends" className="font-semibold">
        Amends
      </h2>
      <ul className="mt-2 flex flex-col gap-1">
        {documents.map((document) => (
          <li key={document.threadId}>
            <Link href={`/threads/${document.threadId}`} className="underline">
              {document.title}
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">{NOTE}</p>
    </section>
  );
}

const firstDate = (document: CitingDocument) => Math.min(...document.filings.map((filing) => filing.postedAt.getTime()));
