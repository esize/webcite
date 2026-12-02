import type { JSONContent } from "@tiptap/core";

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

function inline(nodes: JSONContent[] = []): string {
  let out = "";
  let open: string[] = [];

  for (const node of nodes) {
    if (node.type === "hardBreak") {
      out += "\n";
      continue;
    }
    if (node.type !== "text" || !node.text) continue;

    const tags = [...(node.marks ?? [])]
      .sort((a, b) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(b.type))
      .map(openTag)
      .filter((tag): tag is string => tag !== null);

    let shared = 0;
    while (shared < open.length && open[shared] === tags[shared]) shared++;
    for (const tag of open.slice(shared).reverse()) out += `[/${closeTag(tag)}]`;
    for (const tag of tags.slice(shared)) out += `[${tag}]`;
    open = tags;
    out += escapeText(node.text);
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

function blocks(nodes: JSONContent[] = []): string {
  return nodes.map(block).join("\n");
}

function list(node: JSONContent, option: string): string {
  const items = (node.content ?? []).map((item) => `[*]${blocks(item.content)}`);
  return `[LIST${option}]\n${items.join("\n")}\n[/LIST]`;
}

function block(node: JSONContent): string {
  switch (node.type) {
    case "paragraph":
      return aligned(node, inline(node.content));
    case "heading": {
      const level = Math.min(Math.max(Number(node.attrs?.level) || 1, 1), 3);
      return `[HEADING=${level}]${aligned(node, inline(node.content))}[/HEADING]`;
    }
    case "blockquote":
      return `[QUOTE]${blocks(node.content)}[/QUOTE]`;
    case "card": {
      const tag = String(node.attrs?.tag ?? "").replace(/[^a-z]/g, "");
      return tag ? `[${tag}]${blocks(node.content)}[/${tag}]` : blocks(node.content);
    }
    case "bulletList":
      return list(node, "");
    case "orderedList":
      return list(node, "=1");
    case "horizontalRule":
      return "[HR][/HR]";
    default:
      return blocks(node.content);
  }
}

/** Turns a Draft into BBCode for pasting into a new forum post. */
export function toBbCode(doc: JSONContent): string {
  return blocks(doc.content).replace(/\s+$/, "");
}
