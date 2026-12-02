import type { JSONContent } from "@tiptap/core";
import { DRAFT_COLORS } from "./colors";
import { exhibitNumber } from "./exhibits";
import { clauseLabel, divisionLabel, isDivision, toRoman } from "./legislation";

type Mark = NonNullable<JSONContent["marks"]>[number];

/** Outer marks first, so a link wraps any formatting inside it. */
const MARK_ORDER = ["link", "textColor", "bold", "italic", "underline", "strike"];

const SAFE_COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*[\d.]+\s*)?\)|[a-z]{3,20})$/i;

function openTag(mark: Mark): string | null {
  switch (mark.type) {
    case "bold":
      return "B";
    case "italic":
      return "I";
    case "underline":
      return "U";
    case "strike":
      return "S";
    case "textColor": {
      const color = String(mark.attrs?.color ?? "");
      return SAFE_COLOR.test(color) ? `COLOR=${color}` : null;
    }
    case "link": {
      const href = String(mark.attrs?.href ?? "");
      return /^https?:\/\//i.test(href) ? `URL=${href.replaceAll("]", "%5D")}` : null;
    }
    default:
      return null;
  }
}

const closeTag = (open: string) => open.split("=")[0];

/** Stops text like "[b]" being read as a tag, by wrapping each such bracket in `[PLAIN]`. */
export function escapeText(text: string): string {
  return text.replace(/\[(?=\/?[a-z*])/gi, "[PLAIN][[/PLAIN]");
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function ordinal(day: number): string {
  const suffix = day % 10 === 1 && day !== 11 ? "st" : day % 10 === 2 && day !== 12 ? "nd" : day % 10 === 3 && day !== 13 ? "rd" : "th";
  return `${day}${suffix}`;
}

/** What a Fill-in field is copied as: its value, today's date for empty date fields, or "(label)". */
export function fieldText(attrs: Record<string, unknown> | undefined, today: Date): string {
  const value = String(attrs?.value ?? "");
  if (value) return value;
  if (attrs?.key === "day") return ordinal(today.getDate());
  if (attrs?.key === "month") return MONTHS[today.getMonth()];
  if (attrs?.key === "year") return String(today.getFullYear());
  return `(${String(attrs?.label ?? "")})`;
}

const ANSWER_MARKS: Record<string, Mark[]> = {
  admit: [{ type: "bold" }, { type: "textColor", attrs: { color: DRAFT_COLORS.green } }],
  deny: [{ type: "bold" }, { type: "textColor", attrs: { color: DRAFT_COLORS.red } }],
  neither: [{ type: "bold" }, { type: "textColor", attrs: { color: DRAFT_COLORS.yellow } }],
};

const CHANGE_COLORS: Record<string, string> = { added: DRAFT_COLORS.green, removed: DRAFT_COLORS.red, reworded: DRAFT_COLORS.yellow };

/**
 * An amendment's change in its colour and bold. Removed text is struck
 * through only in the editor, since most bills show it in red alone.
 */
const expandChange = (mark: Mark): Mark[] =>
  mark.type === "change"
    ? [{ type: "bold" }, { type: "textColor", attrs: { color: CHANGE_COLORS[String(mark.attrs?.kind)] ?? DRAFT_COLORS.green } }]
    : [mark];

function inline(nodes: JSONContent[] = [], today: Date, extraMarks: Mark[] = []): string {
  let out = "";
  let open: string[] = [];

  for (const node of nodes) {
    if (node.type === "hardBreak") {
      out += "\n";
      continue;
    }
    const text = node.type === "field" ? fieldText(node.attrs, today) : node.type === "text" ? node.text : "";
    if (!text) continue;

    // A change's colour wins over any colour the text already had.
    const own = [...(node.marks ?? [])].sort((a, b) => Number(b.type === "change") - Number(a.type === "change")).flatMap(expandChange);
    const marks = [...extraMarks, ...own.filter((mark, index) =>
      !extraMarks.some((extra) => extra.type === mark.type) && own.findIndex((other) => other.type === mark.type) === index)];
    const tags = marks
      .sort((a, b) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(b.type))
      .map(openTag)
      .filter((tag): tag is string => tag !== null);

    let shared = 0;
    while (shared < open.length && open[shared] === tags[shared]) shared++;
    for (const tag of open.slice(shared).reverse()) out += `[/${closeTag(tag)}]`;
    for (const tag of tags.slice(shared)) out += `[${tag}]`;
    open = tags;
    out += escapeText(text);
  }
  for (const tag of [...open].reverse()) out += `[/${closeTag(tag)}]`;
  return out;
}

function aligned(node: JSONContent, text: string): string {
  const align = node.attrs?.align;
  if (align === "center") return `[CENTER]${text}[/CENTER]`;
  if (align === "right") return `[RIGHT]${text}[/RIGHT]`;
  return text;
}

/** What a Draft image is written as. `exhibit` is the title of the exhibit holding it. */
export type ImageWriter = (imageId: number, exhibit: string) => string;

/** Plain BBCode can't hold an image, so it marks where the image goes. */
const imagePlaceholder: ImageWriter = (_imageId, exhibit) => `(image for ${exhibitNumber(exhibit)?.label ?? (exhibit || "this exhibit")})`;

type Context = {
  today: Date;
  listDepth: number;
  image: ImageWriter;
  exhibit: string;
  /** Inside a list of clauses, whose nested lists are clauses too. */
  clauses: boolean;
  /** Parts and Sections so far, shared through the whole Draft. */
  divisions: { part: number; section: number };
};

/** A spoiler title, kept free of the quotes and brackets that would end it. */
export const spoilerTitle = (title: string) => title.replace(/["\]\n]/g, "").trim() || "Exhibit";

function blocks(nodes: JSONContent[] = [], context: Context): string {
  return nodes.map((node) => block(node, context)).join("\n");
}

function list(node: JSONContent, context: Context): string {
  const items = (node.content ?? []).map((item) => `[*]${blocks(item.content, context)}`);
  return `[LIST]\n${items.join("\n")}\n[/LIST]`;
}

/** "1.", then "a." inside it, then "i.", as filings number their paragraphs by hand. */
function itemNumber(index: number, depth: number): string {
  if (depth % 3 === 1) return `${String.fromCharCode(97 + (index - 1) % 26)}.`;
  if (depth % 3 === 2) return `${toRoman(index)}.`;
  return `${index}.`;
}

/**
 * Numbered lists are written as typed numbers, not `[LIST=1]`, because filings
 * number their paragraphs by hand and Webcite reads them that way.
 */
function numbered(node: JSONContent, context: Context): string {
  // Clauses count from (1) in each list, as the editor shows them, with a blank line between.
  const clauses = context.clauses || node.attrs?.clauses === true;
  const start = clauses ? 1 : Number(node.attrs?.start) || 1;
  const depth = context.listDepth;
  const inner = { ...context, listDepth: depth + 1, clauses };
  const gap = clauses ? "\n\n" : "\n";
  return (node.content ?? [])
    .map((item, index) => {
      const [first, ...rest] = item.content ?? [];
      const prefix = `${clauses ? clauseLabel(start + index, depth) : itemNumber(start + index, depth)} `;
      const lead = first?.type === "paragraph" ? paragraph(first, context, prefix) : prefix + (first ? block(first, inner) : "");
      return [lead, ...rest.map((child) => block(child, inner))].join(gap);
    })
    .join(gap);
}

/** A Part as a bold heading, "PART I — TITLE", or a Section in bold, "1. Title". */
function division(node: JSONContent, context: Context): string | null {
  const kind = node.attrs?.division;
  if (!isDivision(kind)) return null;
  const number = ++context.divisions[kind];
  const content = [{ type: "text", text: divisionLabel(kind, number) }, ...(node.content ?? [])];
  const text = aligned(node, inline(content, context.today, [{ type: "bold" }]));
  return kind === "part" ? `[HEADING=1]${text}[/HEADING]` : text;
}

function paragraph(node: JSONContent, context: Context, prefix = ""): string {
  if (!prefix) {
    const heading = division(node, context);
    if (heading !== null) return heading;
  }
  const content = prefix ? [{ type: "text", text: prefix }, ...(node.content ?? [])] : node.content;
  return aligned(node, inline(content, context.today, ANSWER_MARKS[String(node.attrs?.answer)]));
}

function block(node: JSONContent, context: Context): string {
  switch (node.type) {
    case "paragraph":
      return paragraph(node, context);
    case "heading": {
      const level = Math.min(Math.max(Number(node.attrs?.level) || 1, 1), 3);
      return `[HEADING=${level}]${aligned(node, inline(node.content, context.today))}[/HEADING]`;
    }
    case "blockquote":
      return `[QUOTE]${blocks(node.content, context)}[/QUOTE]`;
    case "card": {
      // The forum's own templates put each card tag on its own line.
      const tag = String(node.attrs?.tag ?? "").replace(/[^a-z]/g, "");
      return tag ? `[${tag}]\n${blocks(node.content, context)}\n[/${tag}]` : blocks(node.content, context);
    }
    case "bulletList":
      return list(node, context);
    case "orderedList":
      return numbered(node, context);
    case "horizontalRule":
      return "[HR][/HR]";
    case "exhibit": {
      const title = spoilerTitle(String(node.attrs?.title ?? ""));
      return `[SPOILER="${title}"]${blocks(node.content, { ...context, exhibit: title })}[/SPOILER]`;
    }
    case "amendment":
      // Restated Acts usually keep a blank line between their clauses.
      return (node.content ?? []).map((child) => block(child, context)).join("\n\n");
    case "forumQuote": {
      const author = String(node.attrs?.author ?? "").replace(/["\],]/g, "").trim();
      const postId = Number(node.attrs?.postId);
      const memberId = Number(node.attrs?.memberId);
      const source = Number.isSafeInteger(postId) && postId > 0
        ? `="${author}, post: ${postId}${Number.isSafeInteger(memberId) && memberId > 0 ? `, member: ${memberId}` : ""}"`
        : "";
      // The quoted post is already the forum's BBCode, so it is copied as it is.
      return `[QUOTE${source}]${String(node.attrs?.bbcode ?? "")}[/QUOTE]`;
    }
    case "draftImage":
      return typeof node.attrs?.imageId === "number" ? context.image(node.attrs.imageId, context.exhibit) : "";
    default:
      return blocks(node.content, context);
  }
}

/**
 * Turns a Draft into BBCode for pasting into a new forum post. Empty date
 * fields become `today`, and images are written by `image`.
 */
export function toBbCode(doc: JSONContent, today = new Date(), image: ImageWriter = imagePlaceholder): string {
  const context: Context = { today, listDepth: 0, image, exhibit: "", clauses: false, divisions: { part: 0, section: 0 } };
  return blocks(doc.content, context).replace(/\s+$/, "");
}
