import Link from "next/link";
import type { Amendment, CitedDocument } from "@/content/citator";
import { formatDate } from "@/content/describe";

const NOTE = "Found from links. A bill can also link to Acts it only mentions.";
const CORRECTED_NOTE = "Set by an admin.";

/** Amendment bills, posted in their own threads, that link to this document. */
export function AmendedByPanel({ amendments }: { amendments: Amendment[] }) {
  if (amendments.length === 0) return null;
  return (
    <section className="rounded-xl border bg-card p-4 text-sm shadow-sm" aria-labelledby="amended-by">
      <h2 id="amended-by" className="font-semibold">
        Amended by
      </h2>
      <ol className="mt-2 flex flex-col gap-1.5">
        {amendments.map((amendment) => (
          <li key={amendment.threadId}>
            <Link href={`/threads/${amendment.threadId}`} className="underline underline-offset-4">
              {amendment.title}
            </Link>
            <span className="block text-xs text-muted-foreground">{formatDate(amendment.postedAt)}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-xs text-muted-foreground">{NOTE}</p>
    </section>
  );
}

/** The documents an amendment bill links to, which it likely amends. */
export function AmendsPanel({ documents, isCorrected }: { documents: CitedDocument[]; isCorrected: boolean }) {
  if (documents.length === 0) return null;
  return (
    <section id="amends" className="scroll-mt-24 rounded-xl border bg-card p-4 text-sm shadow-sm" aria-labelledby="amends-heading">
      <h2 id="amends-heading" className="font-semibold">
        Amends
      </h2>
      <ul className="mt-2 flex flex-col gap-1">
        {documents.map((document) => (
          <li key={document.threadId}>
            <Link href={`/threads/${document.threadId}`} className="underline underline-offset-4">
              {document.title}
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">{isCorrected ? CORRECTED_NOTE : NOTE}</p>
    </section>
  );
}
