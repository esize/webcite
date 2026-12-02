import { parseBbCode } from "@/bbcode/parse";
import { passages, segment } from "@/bbcode/segment";
import { type AttachmentFile, type CaseExhibit, Segments } from "@/components/bbcode/render";
import { anchorMap, type StoredPassage } from "@/content/anchors";
import { postUrl } from "@/content/describe";
import { caseNumberHref, internalHref, type InternalLinks } from "@/content/internal-links";

export function PostBody({
  postId,
  message,
  stored,
  isAmendmentMaterial,
  attachmentFiles,
  internalLinks,
  exhibits,
}: {
  postId: number;
  message: string;
  stored: StoredPassage[];
  isAmendmentMaterial: boolean;
  attachmentFiles?: ReadonlyMap<number, AttachmentFile>;
  internalLinks?: InternalLinks;
  exhibits?: ReadonlyMap<string, CaseExhibit>;
}) {
  const segments = segment(parseBbCode(message));
  const anchors = anchorMap(passages(segments), stored);

  return (
    <div className="bb-content">
      <Segments
        segments={segments}
        context={{
          isAmendmentMaterial,
          postUrl: postUrl(postId),
          anchorFor: (ordinal) => anchors.get(ordinal),
          attachmentFiles,
          internalHref: internalLinks
            ? (url, linkText = "", end) => internalHref(internalLinks, url, linkText, end === undefined ? "" : textAfter(message, end))
            : undefined,
          caseNumberHref: internalLinks ? (number) => caseNumberHref(internalLinks, number) : undefined,
          exhibits,
        }}
      />
    </div>
  );
}

/** The plain words just after a point in a post, for reading "Act[/URL] Part V, Section 3". */
function textAfter(message: string, end: number): string {
  return message
    .slice(end, end + 200)
    .replace(/\[[^\]]*\]/g, "")
    .slice(0, 80);
}
