import type { JSONContent } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { BbNode } from "@/bbcode/parse";
import type { PassageSegment } from "@/bbcode/segment";
import { UNTRACKED } from "./track-changes";

type Mark = NonNullable<JSONContent["marks"]>[number];

const SIMPLE_MARKS: Record<string, string> = { b: "bold", i: "italic", u: "underline", s: "strike" };

const unquote = (option: string) => option.trim().replace(/^(["'])(.*)\1$/, "$2");

/**
 * An Act's BBCode as editor text, keeping bold, italic, underline,
 * strikethrough and links. Colours from earlier amendments and layout such as
 * sizes are dropped, so only this bill's changes are coloured.
 */
export function inlineFromBbCode(nodes: BbNode[]): JSONContent[] {
  const merged: JSONContent[] = [];
  for (const node of inlineNodes(nodes, [])) {
    const last = merged.at(-1);
    if (last && JSON.stringify(last.marks) === JSON.stringify(node.marks)) last.text += node.text ?? "";
    else merged.push({ ...node });
  }
  return merged;
}

function inlineNodes(nodes: BbNode[], marks: Mark[]): JSONContent[] {
  return nodes.flatMap((node): JSONContent[] => {
    if (node.type === "text") return node.text ? [{ type: "text", text: node.text, ...(marks.length > 0 && { marks }) }] : [];
    const simple = SIMPLE_MARKS[node.name];
    if (simple) return inlineNodes(node.children, marks.some((mark) => mark.type === simple) ? marks : [...marks, { type: simple }]);
    if (node.name === "url") {
      const href = node.option ? unquote(node.option) : node.children.map((child) => (child.type === "text" ? child.text : "")).join("");
      const link = /^https?:\/\//i.test(href) ? [{ type: "link", attrs: { href } }] : [];
      return inlineNodes(node.children, [...marks.filter((mark) => mark.type !== "link"), ...link]);
    }
    if (["img", "attach", "icode", "plain"].includes(node.name)) return [];
    return inlineNodes(node.children, marks);
  });
}

/** A Part or Section of an Act that can be restated in an amendment bill. */
export type AmendablePart = { label: string; detail: string; blocks: JSONContent[] };

const isPartLabel = (label: string) => /^Part [IVXLC\d]+$/i.test(label);
const isDivisionLabel = (label: string) => !label.includes("(");

/**
 * Splits an Act's passages into its Parts and Sections, in order. A Section
 * runs until the next Section or Part, and a Part until the next Part.
 */
export function amendableParts(items: PassageSegment[], labels: ReadonlyMap<number, string | null>): AmendablePart[] {
  const starts = items.flatMap((item, index) => {
    const label = labels.get(item.ordinal);
    return label && isDivisionLabel(label) ? [{ index, label }] : [];
  });
  return starts.map(({ index, label }, position) => {
    const isPart = isPartLabel(label);
    const next = starts.slice(position + 1).find((start) => !isPart || isPartLabel(start.label));
    const passages = items.slice(index, next?.index ?? items.length);
    const blocks = passages.map((item) => {
      const content = inlineFromBbCode(item.nodes);
      return content.length > 0 ? { type: "paragraph", content } : { type: "paragraph" };
    });
    const detail = passages.map((item) => item.text).join(" ");
    return { label, detail: detail.length > 120 ? `${detail.slice(0, 120)}…` : detail, blocks };
  });
}

/** "Part II § 3" as an amendment bill's instruction says it: "Part II, Section 3". */
export function describeLabel(label: string): string {
  const match = /^(?:(Part [IVXLC\d]+) )?§ ?(\S+)$/i.exec(label);
  if (!match) return label;
  return match[1] ? `${match[1]}, Section ${match[2]}` : `Section ${match[2]}`;
}

/** A new Section to add after the last one in a Part, or in an Act without Parts. */
export type AddableSection = {
  /** "Part II", or null for an Act without Parts. */
  part: string | null;
  /** The number of the Section it goes after. */
  after: string;
  number: number;
  /** How the Act writes a Section's number: "3 - " or "3. ". */
  numbering: string;
};

const SECTION_LABEL = /^(?:(Part [IVXLC\d]+) )?§ ?(\d+)$/i;
const SECTION_LINE = /^\s*§?\s*\d+\s*([.:])\s/;

/** Where a new Section can be added to an Act: after the last Section of each Part. */
export function addableSections(parts: AmendablePart[]): AddableSection[] {
  const last = new Map<string, AmendablePart>();
  for (const part of parts) {
    const match = SECTION_LABEL.exec(part.label);
    if (match) last.set(match[1] ?? "", part);
  }
  return [...last].map(([part, section]) => {
    const after = SECTION_LABEL.exec(section.label)![2];
    const firstLine = (section.blocks[0]?.content ?? []).map((node) => node.text ?? "").join("");
    const separator = SECTION_LINE.exec(firstLine)?.[1];
    const number = Number(after) + 1;
    return { part: part || null, after, number, numbering: separator ? `${number}${separator} ` : `${number} - ` };
  });
}

/** A new Section's text, all marked added, with fields for its title and first clause. */
function newSectionBlocks(adding: AddableSection): JSONContent[] {
  const added = { type: "change", attrs: { kind: "added" } };
  const field = (label: string, marks: JSONContent["marks"]) => ({ type: "field", attrs: { key: "text", label, value: "" }, marks });
  const heading = [added, { type: "bold" }];
  return [
    { type: "paragraph", content: [{ type: "text", text: adding.numbering, marks: heading }, field("Section title", heading)] },
    { type: "paragraph", content: [{ type: "text", text: "(1) ", marks: [added] }, field("Provision", [added])] },
  ];
}

export type LaterAmendment = { threadId: number; title: string };

export type AmendInput = {
  title: string;
  url: string;
  label: string;
  blocks: JSONContent[];
  /** Amendment bills posted since the Act's text last changed, which it may not include yet. */
  later: LaterAmendment[];
  /** Set to add a new Section instead of restating one. */
  adding?: AddableSection;
};

const linkTo = (title: string, url: string): JSONContent => ({ type: "text", text: title, marks: [{ type: "link", attrs: { href: url } }] });

/** Where a new amendment goes: the end of the "AMENDMENTS" Part, else after the block the cursor is in. */
function amendmentPos(state: EditorState): number {
  const { doc } = state;
  let inAmendments = false;
  let found: number | null = null;
  doc.forEach((node, offset) => {
    if (found !== null || node.attrs.division !== "part") return;
    if (inAmendments) found = offset;
    else inAmendments = /amendments?/i.test(node.textContent);
  });
  if (found !== null) return found;
  if (inAmendments) return doc.content.size;
  const { $from } = state.selection;
  return $from.depth > 0 ? $from.after(1) : $from.pos;
}

/** The list under "This Act amends the following Acts:", which the amended Act is added to. */
function addToAmendsList(tr: Transaction, title: string, url: string) {
  const { schema } = tr.doc.type;
  let target: { pos: number; node: PmNode } | null = null;
  tr.doc.descendants((node, pos) => {
    if (target) return false;
    if (node.type.name === "listItem" && /amends the following/i.test(node.firstChild?.textContent ?? "")) target = { pos, node };
    return true;
  });
  if (!target) return;
  const { pos, node } = target as { pos: number; node: PmNode };
  const item = schema.nodeFromJSON({ type: "listItem", content: [{ type: "paragraph", content: [linkTo(title, url)] }] });
  const list = node.lastChild?.type.name === "orderedList" ? node.lastChild : null;
  if (!list) {
    tr.insert(pos + node.nodeSize - 1, schema.nodes.orderedList.create({ start: 1 }, item));
    return;
  }
  let listed = false;
  list.descendants((child) => {
    if (child.marks.some((mark) => mark.type.name === "link" && mark.attrs.href === url)) listed = true;
    return !listed;
  });
  if (listed) return;
  const listPos = pos + node.nodeSize - 1 - list.nodeSize;
  // The template's "(a) (Acts this bill amends)" is replaced by the first Act.
  const placeholder = list.childCount === 1 && list.firstChild!.textContent === "";
  if (placeholder) tr.replaceWith(listPos + 1, listPos + 1 + list.firstChild!.nodeSize, item);
  else tr.insert(listPos + list.nodeSize - 1, item);
}

/**
 * Adds a Section amending an Act: its title as the Section, the instruction
 * "(1) Part II, Section 3 of the Act is amended as follows:", and the text
 * restated for the Reader to change. The Act joins the bill's Amends list.
 */
export function amendAct(state: EditorState, input: AmendInput): { tr: Transaction; bodyPos: number } {
  const { schema } = state;
  const pos = amendmentPos(state);
  const { adding } = input;
  const instruction = adding
    ? [
        { type: "text", text: adding.part ? `${adding.part} of the ` : "The " },
        linkTo(input.title, input.url),
        { type: "text", text: ` is amended to add the following Section after Section ${adding.after}:` },
      ]
    : [{ type: "text", text: `${describeLabel(input.label)} of the ` }, linkTo(input.title, input.url), { type: "text", text: " is amended as follows:" }];
  const blocks = adding ? newSectionBlocks(adding) : input.blocks;
  const nodes = [
    { type: "paragraph", attrs: { division: "section" }, content: [linkTo(input.title, input.url)] },
    {
      type: "orderedList",
      attrs: { start: 1, clauses: true },
      content: [{ type: "listItem", content: [{ type: "paragraph", content: instruction }] }],
    },
    {
      type: "amendment",
      attrs: { title: input.title, url: input.url, label: input.label, later: input.later, adds: Boolean(adding) },
      content: blocks.length > 0 ? blocks : [{ type: "paragraph" }],
    },
  ].map((json) => schema.nodeFromJSON(json));
  // The empty line a template leaves for amendments is filled by the first.
  const $pos = state.doc.resolve(pos);
  const before = $pos.nodeBefore;
  const from = before?.type.name === "paragraph" && before.content.size === 0 && !before.attrs.division ? pos - before.nodeSize : pos;
  const tr = state.tr.setMeta(UNTRACKED, true).replaceWith(from, pos, nodes);
  const bodyPos = from + nodes[0].nodeSize + nodes[1].nodeSize + 1;
  addToAmendsList(tr, input.title, input.url);
  // Adding to the Amends list, above, moves the amended text down.
  return { tr, bodyPos: tr.mapping.slice(1).map(bodyPos) };
}
