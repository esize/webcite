import { parseBbCode } from "@/bbcode/parse";
import { passages, segment } from "@/bbcode/segment";
import { Segments } from "@/components/bbcode/render";
import { anchorMap, type StoredPassage } from "@/content/anchors";
import { postUrl } from "@/content/describe";

export function PostBody({
  postId,
  message,
  stored,
  isAmendmentMaterial,
  storedAttachments,
}: {
  postId: number;
  message: string;
  stored: StoredPassage[];
  isAmendmentMaterial: boolean;
  storedAttachments?: ReadonlyMap<number, { looksLikeImage: boolean }>;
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
          storedAttachments,
        }}
      />
    </div>
  );
}
