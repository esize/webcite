import type { JSONContent } from "@tiptap/core";
import { DEFAULT_LABELS, FIELD_KEYS } from "./extensions";
import { emptyField } from "./fields";

/**
 * `{key}`, `{key|label}` or `{key>filer|label}`, where `>filer` falls back to
 * the Reader's name. `^` after the key, as in `{text^|DISMISS}`, keeps the
 * field in capitals.
 */
const FIELD = /\{([a-z_]+)(>filer)?(\^)?(?:\|([^}]*))?\}/g;

function inline(line: string): JSONContent[] {
  const content: JSONContent[] = [];
  let last = 0;
  for (const match of line.matchAll(FIELD)) {
    const key = FIELD_KEYS.find((item) => item === match[1]);
    if (!key) throw new Error(`Unknown field "${match[1]}"`);
    if (match.index > last) content.push({ type: "text", text: line.slice(last, match.index) });
    content.push(emptyField(key, match[4] || DEFAULT_LABELS[key], { fallback: match[2] ? "filer" : null, caps: Boolean(match[3]) }));
    last = match.index + match[0].length;
  }
  if (last < line.length) content.push({ type: "text", text: line.slice(last) });
  return content;
}

const LINE_MARKS: Record<string, string> = { "[B] ": "bold", "[I] ": "italic" };
const DIVISION = /^\[(PART|SECTION)\] (.*)$/;

function block(line: string): JSONContent {
  if (line === "[PARTIES]") {
    return { type: "orderedList", attrs: { start: 1, parties: true }, content: [{ type: "listItem", content: [{ type: "paragraph", attrs: { party: "plaintiff" } }] }] };
  }
  if (line === "[QUOTE]") return { type: "blockquote", content: [{ type: "paragraph" }] };
  if (line === "---") return { type: "horizontalRule" };
  const division = DIVISION.exec(line);
  if (division) return { type: "paragraph", attrs: { division: division[1].toLowerCase() }, content: inline(division[2]) };
  const centered = line.startsWith("^ ");
  let text = centered ? line.slice(2) : line;
  const attrs = centered ? { align: "center" } : undefined;
  if (text.startsWith("# ")) return { type: "heading", attrs: { level: 1, ...attrs }, content: inline(text.slice(2)) };
  const mark = Object.keys(LINE_MARKS).find((prefix) => text.startsWith(prefix));
  if (mark) text = text.slice(mark.length);
  const content = inline(text).map((node) => (mark ? { ...node, marks: [...(node.marks ?? []), { type: LINE_MARKS[mark] }] } : node));
  return { type: "paragraph", ...(attrs && { attrs }), ...(content.length > 0 && { content }) };
}

/** `(1) …` is a clause, and `  (a) …` a clause inside the one before it. */
const CLAUSE = /^( {2})?\((?:\d+|[a-z])\) (.*)$/;

function addClause(content: JSONContent[], nested: boolean, line: string) {
  const item: JSONContent = { type: "listItem", content: [block(line)] };
  const last = content.at(-1);
  const list = last?.type === "orderedList" && last.attrs?.clauses ? last : null;
  if (!nested) {
    if (list) list.content!.push(item);
    else content.push({ type: "orderedList", attrs: { start: 1, clauses: true }, content: [item] });
    return;
  }
  const parent = list?.content?.at(-1);
  if (!parent) throw new Error(`"${line}" has no clause to go inside`);
  const inner = parent.content!.at(-1);
  if (inner?.type === "orderedList") inner.content!.push(item);
  else parent.content!.push({ type: "orderedList", attrs: { start: 1 }, content: [item] });
}

const NUMBERED = /^(\d+)\. (.*)$/;
/** `[FACTS] 1. …` or `[CHARGES] 1. …`: a numbered list filled from the Case's complaint, with this item until then. */
const CASE_LIST = /^\[(FACTS|CHARGES)\] 1\. (.*)$/;

/**
 * Builds a template from plain lines, one paragraph each. `^ ` centres a
 * line, `# ` makes it a heading, `[B] ` or `[I] ` makes it bold or italic and
 * `---` is a horizontal line. `[QUOTE]` adds an empty quote, `[PARTIES]` a
 * Parties list filled from the caption, and `{field}` a Fill-in field showing its label. Lines
 * starting "1. " become a numbered list that renumbers itself. For Bills,
 * `[PART] ` and `[SECTION] ` start numbered Parts and Sections, and `(1) `
 * lines are clauses, with `  (a) ` clauses inside them. A block given as
 * editor content, such as a paragraph mixing bold and italic, goes in as it is.
 */
export function buildTemplate(cardTag: string | null, lines: (string | JSONContent)[]): JSONContent {
  const content: JSONContent[] = [];
  for (const line of lines) {
    if (typeof line !== "string") {
      content.push(line);
      continue;
    }
    const caseList = CASE_LIST.exec(line);
    if (caseList) {
      const fill = caseList[1].toLowerCase();
      content.push({ type: "orderedList", attrs: { start: 1, fill }, content: [{ type: "listItem", content: [block(caseList[2])] }] });
      continue;
    }
    const clause = CLAUSE.exec(line);
    if (clause) {
      addClause(content, Boolean(clause[1]), clause[2]);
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

/** Wraps the whole document in one court card, or none, replacing any card already there. Keeps the document's own attributes, such as its Town. */
export function withCard(doc: JSONContent, cardTag: string | null): JSONContent {
  const blocks = (doc.content ?? []).flatMap((node) => (node.type === "card" ? (node.content ?? []) : [node]));
  const content = blocks.length > 0 ? blocks : [{ type: "paragraph" }];
  return { ...doc, type: "doc", content: cardTag ? [{ type: "card", attrs: { tag: cardTag }, content }] : content };
}
