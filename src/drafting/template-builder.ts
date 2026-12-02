import type { JSONContent } from "@tiptap/core";
import { FIELD_KEYS, type FieldKey } from "./extensions";

const DEFAULT_LABELS: Record<FieldKey, string> = {
  court: "court",
  court_name: "court name",
  case_name: "case name",
  case_number: "case number",
  plaintiff: "plaintiff",
  defendant: "defendant",
  filer: "your name",
  day: "day",
  month: "month",
  year: "year",
  filing: "the filing",
  text: "text",
};

/** `{key}`, `{key|label}` or `{key>filer|label}`, where `>filer` falls back to the Reader's name. */
const FIELD = /\{([a-z_]+)(>filer)?(?:\|([^}]*))?\}/g;

function inline(line: string): JSONContent[] {
  const content: JSONContent[] = [];
  let last = 0;
  for (const match of line.matchAll(FIELD)) {
    const key = FIELD_KEYS.find((item) => item === match[1]);
    if (!key) throw new Error(`Unknown field "${match[1]}"`);
    if (match.index > last) content.push({ type: "text", text: line.slice(last, match.index) });
    content.push({
      type: "field",
      attrs: { key, label: match[3] ?? DEFAULT_LABELS[key], value: "", fallback: match[2] ? "filer" : null },
    });
    last = match.index + match[0].length;
  }
  if (last < line.length) content.push({ type: "text", text: line.slice(last) });
  return content;
}

function block(line: string): JSONContent {
  if (line === "[PARTIES]") {
    return { type: "orderedList", attrs: { start: 1, parties: true }, content: [{ type: "listItem", content: [{ type: "paragraph", attrs: { party: "plaintiff" } }] }] };
  }
  if (line === "[QUOTE]") return { type: "blockquote", content: [{ type: "paragraph" }] };
  if (line.startsWith("^ ")) return { type: "paragraph", attrs: { align: "center" }, content: inline(line.slice(2)) };
  return line ? { type: "paragraph", content: inline(line) } : { type: "paragraph" };
}

const NUMBERED = /^(\d+)\. (.*)$/;
/** `[FACTS] 1. …` or `[CHARGES] 1. …`: a numbered list filled from the Case's complaint, with this item until then. */
const CASE_LIST = /^\[(FACTS|CHARGES)\] 1\. (.*)$/;

/**
 * Builds a template from plain lines, one paragraph each. `^ ` centres a
 * line, `[QUOTE]` adds an empty quote, `[PARTIES]` a Parties list filled from the caption, `{field}` adds a Fill-in field, and
 * lines starting "1. " become a numbered list that renumbers itself.
 */
export function buildTemplate(cardTag: string | null, lines: string[]): JSONContent {
  const content: JSONContent[] = [];
  for (const line of lines) {
    const caseList = CASE_LIST.exec(line);
    if (caseList) {
      const fill = caseList[1].toLowerCase();
      content.push({ type: "orderedList", attrs: { start: 1, fill }, content: [{ type: "listItem", content: [block(caseList[2])] }] });
      continue;
    }
    const item = NUMBERED.exec(line);
    if (!item) {
      content.push(block(line));
      continue;
    }
    const listItem = { type: "listItem", content: [block(item[2])] };
    const last = content.at(-1);
    if (last?.type === "orderedList") last.content!.push(listItem);
    else content.push({ type: "orderedList", attrs: { start: Number(item[1]) }, content: [listItem] });
  }
  return { type: "doc", content: cardTag ? [{ type: "card", attrs: { tag: cardTag }, content }] : content };
}

/** Wraps the whole document in one court card, or none, replacing any card already there. */
export function withCard(doc: JSONContent, cardTag: string | null): JSONContent {
  const blocks = (doc.content ?? []).flatMap((node) => (node.type === "card" ? (node.content ?? []) : [node]));
  const content = blocks.length > 0 ? blocks : [{ type: "paragraph" }];
  return { type: "doc", content: cardTag ? [{ type: "card", attrs: { tag: cardTag }, content }] : content };
}
