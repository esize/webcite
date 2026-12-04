import Link from "next/link";
import { safeUrl } from "@/components/bbcode/render";
import type { CaseMatch, ResolvedCitation } from "@/content/documents";
import { internalHref, type InternalLinks } from "@/content/internal-links";
import type { Exhibit, CitedDocuments } from "@/content/cited";
import { CitationLink } from "./claims";

export type ResolvedCited = {
  links: Map<string, ResolvedCitation>;
  caseNumbers: Map<string, CaseMatch[]>;
  /** For linking to a cited section named in a link's text or anchor. */
  internalLinks?: InternalLinks;
};

/** A case number linked to the Cases that use it, or plain text if Webcite has none. */
export function CaseNumberLink({ number, matches }: { number: string; matches?: CaseMatch[] }) {
  if (!matches?.length) return <span>{number}</span>;
  if (matches.length === 1) {
    return (
      <Link href={`/threads/${matches[0].threadId}`} className="underline underline-offset-4" title={matches[0].title}>
        {number}
      </Link>
    );
  }
  return (
    <span>
      {number} (
      {matches.map((match, index) => (
        <span key={match.threadId}>
          {index > 0 && ", "}
          <Link href={`/threads/${match.threadId}`} className="underline underline-offset-4">
            {match.title}
          </Link>
        </span>
      ))}
      )
    </span>
  );
}

/** What a filing cites and the exhibits it submits. */
export function CitedList({
  cited,
  exhibits,
  resolved,
}: {
  cited?: CitedDocuments;
  exhibits?: Exhibit[];
  resolved: ResolvedCited;
}) {
  const links = cited?.links ?? [];
  const numbers = cited?.caseNumbers ?? [];
  if (links.length === 0 && numbers.length === 0 && !exhibits?.length) return null;
  return (
    <div className="flex flex-col gap-1">
      {(links.length > 0 || numbers.length > 0) && (
        <p>
          <span className="text-muted-foreground">Cites </span>
          {links.map((link, index) => (
            <span key={link.url}>
              {index > 0 && ", "}
              <CitationLink
                citation={link}
                resolved={resolved.links.get(link.url)}
                href={resolved.internalLinks ? internalHref(resolved.internalLinks, link.url, link.text) : null}
              />
            </span>
          ))}
          {numbers.map((number, index) => (
            <span key={number}>
              {(links.length > 0 || index > 0) && ", "}
              <CaseNumberLink number={number} matches={resolved.caseNumbers.get(number)} />
            </span>
          ))}
        </p>
      )}
      {exhibits && exhibits.length > 0 && (
        <p>
          <span className="text-muted-foreground">Exhibits </span>
          {exhibits.map((exhibit, index) => {
            const href = exhibit.url ? safeUrl(exhibit.url) : null;
            return (
              <span key={exhibit.label}>
                {index > 0 && ", "}
                {href ? (
                  <a href={href} className="underline underline-offset-4" target="_blank" rel="noopener noreferrer nofollow">
                    {exhibit.label}
                  </a>
                ) : (
                  exhibit.label
                )}
              </span>
            );
          })}
        </p>
      )}
    </div>
  );
}
