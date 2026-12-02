import type { BbNode } from "./parse";

/** True if the post has a [verdict] outside any quote. */
export function hasVerdict(nodes: BbNode[]): boolean {
  return nodes.some((node) => {
    if (node.type !== "tag" || node.name === "quote") return false;
    return node.name === "verdict" || hasVerdict(node.children);
  });
}
