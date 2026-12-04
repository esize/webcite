import Link from "next/link";
import type { Amendment, CitedDocument } from "@/content/citator";
import { formatDate } from "@/content/describe";
import { Panel } from "./panel";

const NOTE = "Found from links. A bill can also link to Acts it only mentions.";
const CORRECTED_NOTE = "Set by an admin.";

/** Amendment bills, posted in their own threads, that link to this document. */
export function AmendedByPanel({ amendments }: { amendments: Amendment[] }) {
  if (amendments.length === 0) return null;
  return (
    <Panel id="amended-by" title="Amended by">
      <ol className="flex flex-col gap-1.5">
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
    </Panel>
  );
}

/** The documents an amendment bill links to, which it likely amends. */
export function AmendsPanel({ documents, isCorrected }: { documents: CitedDocument[]; isCorrected: boolean }) {
  if (documents.length === 0) return null;
  return (
    <Panel id="amends" title="Amends">
      <ul className="flex flex-col gap-1">
        {documents.map((document) => (
          <li key={document.threadId}>
            <Link href={`/threads/${document.threadId}`} className="underline underline-offset-4">
              {document.title}
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">{isCorrected ? CORRECTED_NOTE : NOTE}</p>
    </Panel>
  );
}
