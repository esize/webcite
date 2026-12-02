import { type BbNode, parseBbCode } from "@/bbcode/parse";
import { exhibitNumber } from "@/drafting/exhibits";

export type SpoilerExhibit = { label: string; title: string; description: string; nodes: BbNode[] };
export type FiledExhibit = SpoilerExhibit & { postId: number; postNumber: number };

function spoilers(nodes: BbNode[]): { option: string | null; children: BbNode[] }[] {
  return nodes.flatMap((node) => {
    if (node.type !== "tag") return [];
    const own = node.name === "spoiler" || node.name === "spolier" ? [{ option: node.option, children: node.children }] : [];
    return [...own, ...spoilers(node.children)];
  });
}

/** Spoilers titled with an exhibit number, such as `[SPOILER="P-001: Chat log"]`, the usual way to file an exhibit. */
export function spoilerExhibits(nodes: BbNode[]): SpoilerExhibit[] {
  return spoilers(nodes).flatMap((spoiler) => {
    const found = exhibitNumber(spoiler.option);
    if (!found) return [];
    const title = (spoiler.option ?? "").replace(/^\s*["']|["']\s*$/g, "").trim();
    const description = title.replace(/^(?:exhibit\s+)?[A-Z]{1,3}-\d+\s*[:.)\-–—]?\s*/i, "");
    return [{ label: found.label, title, description, nodes: spoiler.children }];
  });
}

/**
 * The exhibits filed in a Case, by number. When a number is filed twice,
 * the first post to file it wins.
 */
export function findExhibits(posts: { postId: number; position: number; message: string }[]): Map<string, FiledExhibit> {
  const exhibits = new Map<string, FiledExhibit>();
  for (const post of posts) {
    for (const exhibit of spoilerExhibits(parseBbCode(post.message))) {
      if (!exhibits.has(exhibit.label)) exhibits.set(exhibit.label, { ...exhibit, postId: post.postId, postNumber: post.position + 1 });
    }
  }
  return exhibits;
}
