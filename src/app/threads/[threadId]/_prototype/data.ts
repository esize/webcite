// PROTOTYPE: shared data for the UI variants. Delete when a variant is chosen.
import { hasVerdict } from "@/bbcode/decisions";
import { labelPassages } from "@/bbcode/labels";
import { type BbNode, parseBbCode, plainText } from "@/bbcode/parse";
import { passages, segment } from "@/bbcode/segment";
import { type CardStyle, tagSpec } from "@/bbcode/tags";
import { anchorMap } from "@/content/anchors";
import { describeThread, postUrl, threadUrl } from "@/content/describe";
import type { LoadedPost, loadThread } from "@/content/documents";

export type ThreadData = Extract<Awaited<ReturnType<typeof loadThread>>, { status: "ok" }>;

export type OutlineItem = { label: string; anchor: string; depth: number };
export type PostSummary = {
  post: LoadedPost;
  cards: { title: string; style: CardStyle }[];
  isDecision: boolean;
  excerpt: string;
};

function cardsIn(nodes: BbNode[]): { title: string; style: CardStyle }[] {
  return nodes.flatMap((node) => {
    if (node.type !== "tag" || node.name === "quote") return [];
    const card = tagSpec(node.name)?.card;
    return card ? [{ title: card.title, style: card.style }] : cardsIn(node.children);
  });
}

export function summarize(post: LoadedPost): PostSummary {
  const nodes = parseBbCode(post.message);
  const text = plainText(nodes).replace(/\s+/g, " ").trim();
  return {
    post,
    cards: cardsIn(nodes),
    isDecision: hasVerdict(nodes),
    excerpt: text.length > 180 ? `${text.slice(0, 180)}…` : text,
  };
}

/** Parts and sections of the first post, linked to their passages. */
export function outline(post: LoadedPost | undefined): OutlineItem[] {
  if (!post) return [];
  const items = passages(segment(parseBbCode(post.message)));
  const anchors = anchorMap(items, post.passages);
  const labels = labelPassages(items.map((item) => item.text));
  return items.flatMap((item, index) => {
    const label = labels[index];
    const anchor = anchors.get(item.ordinal);
    if (!label || !anchor || label.includes("(")) return [];
    const title = item.text.replace(/^(part\s+[ivxlc\d]+|§?\s*\d+\s*[-–—.:]?)\s*/i, "").slice(0, 48);
    return [{ label: title ? `${label} · ${title}` : label, anchor, depth: label.startsWith("Part") && !label.includes("§") ? 0 : 1 }];
  });
}

/** PROTOTYPE: a sample citation. Real formats come in stage 5. */
export function sampleCitation(data: ThreadData) {
  const target = data.posts[0];
  const url = target ? postUrl(target.postId) : threadUrl(data.thread.threadId);
  const title = data.thread.title;
  return {
    bbcode: `[URL='${url}']${title}[/URL]`,
    plain: `${title}, ${url}`,
    markdown: `[${title}](${url})`,
  };
}

export function facts(data: ThreadData) {
  const info = describeThread(data.thread);
  const summaries = data.posts.map(summarize);
  return {
    info,
    summaries,
    decisions: summaries.filter((summary) => summary.isDecision),
    edited: data.posts.filter((post) => post.versionCount > 1).length,
  };
}
