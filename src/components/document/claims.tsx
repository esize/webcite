import Link from "next/link";
import type { CaseDescription } from "@/content/cases";
import { safeUrl } from "@/components/bbcode/render";
import type { Citation } from "@/content/claims";
import type { ResolvedCitation } from "@/content/documents";

export function CitationLink({ citation, resolved }: { citation: Citation; resolved?: ResolvedCitation }) {
  if (resolved) {
    return (
      <Link href={`/threads/${resolved.threadId}${resolved.postId ? `#post-${resolved.postId}` : ""}`} className="underline">
        {resolved.title}
      </Link>
    );
  }
  // Links outside Webcite open on the forum or wherever they point, if they are safe to follow.
  const href = safeUrl(citation.url);
  if (!href) return <span>{citation.text}</span>;
  return (
    <a href={href} className="underline" rel="noopener noreferrer nofollow" target="_blank">
      {citation.text}
    </a>
  );
}

/** The complaint's claims or charges, the laws they cite, and the relief or sentence it asks for. */
export function ClaimsSection({
  claims,
  resolved,
}: {
  claims: NonNullable<CaseDescription["claims"]>;
  resolved: Map<string, ResolvedCitation>;
}) {
  if (claims.claims.length === 0 && claims.relief.length === 0) return null;
  const title = claims.kind === "charges" ? "Charges" : "Claims";
  return (
    <section aria-labelledby="claims" className="flex flex-col gap-4 rounded-xl border p-5 text-sm">
      {claims.claims.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 id="claims" className="font-semibold">
            {title}
          </h2>
          <ol className="flex list-decimal flex-col gap-2 pl-5">
            {claims.claims.map((claim, index) => (
              <li key={index}>
                <p>{claim.text}</p>
                {claim.citations.length > 0 && (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Cites{" "}
                    {claim.citations.map((citation, position) => (
                      <span key={`${citation.url}-${position}`}>
                        {position > 0 && ", "}
                        <CitationLink citation={citation} resolved={resolved.get(citation.url)} />
                      </span>
                    ))}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
      {claims.relief.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="font-semibold">{claims.reliefKind === "sentence" ? "Sentence sought" : "Relief sought"}</h2>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {claims.relief.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs text-muted-foreground">Read from the complaint. Check the complaint itself before relying on this.</p>
    </section>
  );
}
