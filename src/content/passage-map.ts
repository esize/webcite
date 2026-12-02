import { parseBbCode } from "@/bbcode/parse";
import { passages, segment } from "@/bbcode/segment";
import type { PassageMap } from "@/components/document/citation-tool";
import { anchorMap } from "./anchors";

type PostForMap = {
  postId: number;
  position: number;
  message: string;
  passages: { passageId: number; ordinal: number; textHash: string; label: string | null }[];
};

/** Citation details for every passage that has a saved ID. */
export function buildPassageMap(posts: PostForMap[], firstPostId: number): PassageMap {
  const map: PassageMap = {};
  for (const post of posts) {
    const items = passages(segment(parseBbCode(post.message)));
    const anchors = anchorMap(items, post.passages);
    const labels = new Map(post.passages.map((passage) => [`p${passage.passageId}`, passage.label]));
    for (const anchor of anchors.values()) {
      map[anchor] = [post.postId, post.position + 1, labels.get(anchor) ?? null, post.postId === firstPostId ? 1 : 0];
    }
  }
  return map;
}
