import { isRed, parseColor } from "@/bbcode/colors";
import { hasVerdict } from "@/bbcode/decisions";
import { labelPassages } from "@/bbcode/labels";
import { type BbNode, parseBbCode, plainText } from "@/bbcode/parse";
import { passages, segment } from "@/bbcode/segment";
import { type CardStyle, tagSpec } from "@/bbcode/tags";
import { anchorMap } from "@/content/anchors";
import { type CaseDescription, describeCase } from "@/content/cases";
import { describeThread } from "@/content/describe";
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

export function summarize(post: LoadedPost, decisionOverride?: boolean): PostSummary {
  const nodes = parseBbCode(post.message);
  const text = plainText(nodes).replace(/\s+/g, " ").trim();
  return {
    post,
    cards: cardsIn(nodes),
    isDecision: decisionOverride ?? hasVerdict(nodes),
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
    const title = item.text
      .replace(/^(part\s+[ivxlc\d]+|§?\s*\d+)\s*[-–—.:]*\s*/i, "")
      .slice(0, 48);
    return [{ label: title ? `${label} · ${title}` : label, anchor, depth: label.startsWith("Part") && !label.includes("§") ? 0 : 1 }];
  });
}

export function describePosts(data: ThreadData) {
  const info = describeThread(data.thread);
  const summaries = data.posts.map((post) => summarize(post, data.corrections.decisions.get(post.postId)));
  return {
    info,
    summaries,
    decisions: summaries.filter((summary) => summary.isDecision),
    edited: data.posts.filter((post) => post.versionCount > 1).length,
  };
}

/** A Case's type, people and filings, worked out from its posts and Corrections. */
export function describeCaseData(data: ThreadData, officerIds: Set<number>): CaseDescription {
  const posts = data.posts.map((post) => ({ ...post, nodes: parseBbCode(post.message) }));
  const decisionIds = new Set(describePosts(data).decisions.map((summary) => summary.post.postId));
  return describeCase(data.thread, posts, data.corrections, officerIds, decisionIds);
}

export type LegislativeEventKind =
  | "enacted"
  | "act_text"
  | "assent"
  | "veto"
  | "ownerveto"
  | "amendment"
  | "comment";

export type LegislativeEvent = {
  kind: LegislativeEventKind;
  label: string;
  color: string;
  summary: PostSummary;
  /** The Presidential Assent that followed this amendment, if any. */
  assent?: PostSummary;
};

const isGreen = (option: string | null) => {
  const color = parseColor(option);
  if (!color) return false;
  const [red, green, blue] = color.rgb;
  return green >= 120 && green - Math.max(red, blue) >= 40;
};

/** Red, green or struck-through text outside quotes suggests amendment markup. */
function hasAmendmentMarkup(nodes: BbNode[]): boolean {
  return nodes.some((node) => {
    if (node.type !== "tag" || node.name === "quote") return false;
    if (node.name === "s" || node.name === "red" || node.name === "green") return true;
    if (node.name === "color" && (isRed(parseColor(node.option)) || isGreen(node.option))) return true;
    return hasAmendmentMarkup(node.children);
  });
}

const AMENDMENTS_FORUM = 2003;

export function legislativeEvents(data: ThreadData): LegislativeEvent[] {
  const roles = data.corrections.postRoles;
  return data.posts.map((post, index) => {
    const summary = summarize(post);
    const role = roles.get(post.postId);
    const styles = summary.cards.map((card) => card.style);
    if (index === 0) {
      return { kind: "enacted", label: "Enacted text", color: "var(--primary)", summary };
    }
    // Admin Corrections take priority over formatting-based guesses.
    if (role === "act_text") return { kind: "act_text", label: "Part of the Act's text", color: "var(--primary)", summary };
    if (role === "amendment") return { kind: "amendment", label: "Amendment", color: "var(--bb-approve-border)", summary };
    if (role === "not_amendment") return { kind: "comment", label: "Comment", color: "var(--border)", summary };
    if (styles.includes("sign")) {
      return { kind: "assent", label: "Presidential Assent", color: "var(--bb-sign-border)", summary };
    }
    if (styles.includes("ownerveto")) {
      return { kind: "ownerveto", label: "Owner Veto", color: "var(--bb-ownerveto-border)", summary };
    }
    if (styles.includes("veto")) {
      return { kind: "veto", label: "Veto", color: "var(--bb-veto-border)", summary };
    }
    const nodes = parseBbCode(post.message);
    if (data.thread.nodeId === AMENDMENTS_FORUM || hasAmendmentMarkup(nodes)) {
      return { kind: "amendment", label: "Likely amendment", color: "var(--bb-approve-border)", summary };
    }
    return { kind: "comment", label: "Comment", color: "var(--border)", summary };
  });
}

/**
 * Groups consecutive comments so key events stand out, and joins each
 * Presidential Assent to the amendment just before it.
 */
export function groupEvents(events: LegislativeEvent[]) {
  const groups: ({ type: "event"; event: LegislativeEvent } | { type: "comments"; events: LegislativeEvent[] })[] = [];
  for (const event of events) {
    const last = groups.at(-1);
    const lastEvent = groups.findLast((group) => group.type === "event");
    const previous = lastEvent?.type === "event" ? lastEvent.event : undefined;
    const canTakeAssent = previous?.kind === "amendment" || previous?.kind === "enacted";
    if (event.kind === "assent" && canTakeAssent && !previous.assent) {
      previous.assent = event.summary;
      if (previous.kind === "amendment") previous.label = "Amendment";
      continue;
    }
    if (event.kind === "comment" && last?.type === "comments") last.events.push(event);
    else if (event.kind === "comment") groups.push({ type: "comments", events: [event] });
    else groups.push({ type: "event", event });
  }
  return groups;
}
