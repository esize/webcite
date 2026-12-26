import type { JSONContent } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { type EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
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

/** One numbered piece of an Act, a Part's heading or a Section, with its text as editor blocks. */
export type ActSection = { label: string; blocks: JSONContent[] };

const isDivisionLabel = (label: string) => !label.includes("(");

/**
 * Splits an Act's passages at each Part and Section, in order, so every
 * numbered line belongs to exactly one piece. Text before the first Part or
 * Section, such as the title, is left out.
 */
export function actSections(items: PassageSegment[], labels: ReadonlyMap<number, string | null>): ActSection[] {
  const starts = items.flatMap((item, index) => {
    const label = labels.get(item.ordinal);
    return label && isDivisionLabel(label) ? [{ index, label }] : [];
  });
  return starts.map(({ index, label }, position) => {
    const passages = items.slice(index, starts[position + 1]?.index ?? items.length);
    const blocks = passages.map((item) => {
      const content = inlineFromBbCode(item.nodes);
      return content.length > 0 ? { type: "paragraph", content } : { type: "paragraph" };
    });
    return { label, blocks };
  });
}

/** "Part II § 3" as an amendment bill's instruction says it: "Part II, Section 3". */
export function describeLabel(label: string): string {
  const match = /^(?:((?:Part|Article) [IVXLC\d]+) )?§ ?(\S+)$/i.exec(label);
  if (!match) return label;
  return match[1] ? `${match[1]}, Section ${match[2]}` : `Section ${match[2]}`;
}

/** A new Section to add after the last one in a Part, or in an Act without Parts. */
export type AddableSection = {
  /** "Part II" or "Article II", or null for an Act without Parts. */
  part: string | null;
  /** The number of the Section it goes after. */
  after: string;
  number: number;
  /** How the Act writes a Section's number: "3 - ", "3. " or "(3) ". */
  numbering: string;
};

const SECTION_LABEL = /^(?:((?:Part|Article) [IVXLC\d]+) )?§ ?(\d+)$/i;
const SECTION_LINE = /^\s*§?\s*\d+\s*([.:])\s/;
const PAREN_SECTION_LINE = /^\s*\(\d+\)\s/;

/** The Part or Article a piece of an Act is in, "" for an Act without Parts. */
const partOf = (label: string) => /^((?:Part|Article) [IVXLC\d]+)/i.exec(label)?.[1] ?? "";

function sectionNumbering(firstLine: string, number: number): string {
  if (PAREN_SECTION_LINE.test(firstLine)) return `(${number}) `;
  const separator = SECTION_LINE.exec(firstLine)?.[1];
  return separator ? `${number}${separator} ` : `${number} - `;
}

/** Where a new Section can be added to an Act: after the last Section of each Part. */
export function addableSections(sections: ActSection[]): AddableSection[] {
  const last = new Map<string, ActSection>();
  for (const section of sections) {
    if (SECTION_LABEL.test(section.label)) last.set(partOf(section.label), section);
  }
  return [...last].map(([part, section]) => {
    const after = SECTION_LABEL.exec(section.label)![2];
    const firstLine = (section.blocks[0]?.content ?? []).map((node) => node.text ?? "").join("");
    const number = Number(after) + 1;
    return { part: part || null, after, number, numbering: sectionNumbering(firstLine, number) };
  });
}

export type LaterAmendment = { threadId: number; title: string };

/** The Act being amended. */
export type ActInfo = {
  threadId: number;
  title: string;
  url: string;
  /** Amendment bills posted since the Act's text last changed, which it may not include yet. */
  later: LaterAmendment[];
};

const actAttrs = (act: ActInfo) => ({ threadId: act.threadId, title: act.title, url: act.url, later: act.later });

/** The amended text already in a bill for an Act, from an earlier edit. */
export function amendmentsIn(doc: PmNode, threadId: number): JSONContent[] {
  const found: JSONContent[] = [];
  doc.descendants((node) => {
    if (node.type.name !== "amendment") return true;
    if (node.attrs.threadId === threadId) found.push(node.toJSON());
    return false;
  });
  return found;
}

/**
 * The whole Act to edit, one amendment block per Part heading and Section,
 * with the changes already in the bill put back in their places. Sections
 * the bill adds follow the last Section of their Part.
 */
export function actDocument(act: ActInfo, sections: ActSection[], existing: JSONContent[]): JSONContent {
  const restated = existing.filter((node) => !node.attrs?.adds);
  const added = existing.filter((node) => node.attrs?.adds);
  const lastInPart = new Map(sections.map((section, index) => [partOf(section.label), index]));
  const content = sections.flatMap((section, index) => {
    const earlier = restated.find((node) => node.attrs?.index === index && node.attrs?.label === section.label);
    const block: JSONContent = {
      type: "amendment",
      attrs: { ...actAttrs(act), label: section.label, index },
      content: earlier
        ? [...(earlier.attrs?.before ?? []), ...(earlier.content ?? []), ...(earlier.attrs?.afterContext ?? [])]
        : (section.blocks.length > 0 ? section.blocks : [{ type: "paragraph" }]),
    };
    const part = partOf(section.label);
    const adds = lastInPart.get(part) === index ? added.filter((node) => (node.attrs?.label ?? "") === part) : [];
    return [block, ...adds];
  });
  return { type: "doc", content };
}

/** Whether a piece of the Act has changes the bill must restate. */
function isChanged(node: PmNode): boolean {
  if (node.attrs.adds) return true;
  let changed = false;
  node.descendants((child) => {
    if (child.marks.some((mark) => mark.type.name === "change")) changed = true;
    return !changed;
  });
  return changed;
}

/** A new Section for the Act, its number already marked added, after the last Section of its Part. */
export function addSection(state: EditorState, act: ActInfo, adding: AddableSection): Transaction {
  const part = adding.part ?? "";
  let at = state.doc.content.size;
  let alreadyAdded = 0;
  state.doc.forEach((node, offset) => {
    if (node.type.name !== "amendment") return;
    const label = String(node.attrs.label);
    if (node.attrs.adds ? label === part : partOf(label) === part) at = offset + node.nodeSize;
    if (node.attrs.adds && label === part) alreadyAdded++;
  });
  const number = adding.number + alreadyAdded;
  const numbering = adding.numbering.replace(/\d+/, String(number));
  const added = { type: "change", attrs: { kind: "added" } };
  const node = state.schema.nodeFromJSON({
    type: "amendment",
    attrs: { ...actAttrs(act), label: part, adds: true, after: alreadyAdded > 0 ? String(number - 1) : adding.after },
    content: [
      { type: "paragraph", content: [{ type: "text", text: numbering, marks: [added, { type: "bold" }] }] },
      { type: "paragraph", content: [{ type: "text", text: numbering.startsWith("(") ? "1. " : "(1) ", marks: [added] }] },
    ],
  });
  const tr = state.tr.setMeta(UNTRACKED, true).insert(at, node);
  return tr.setSelection(TextSelection.create(tr.doc, at + 1 + node.firstChild!.nodeSize - 1)).scrollIntoView();
}

const linkTo = (title: string, url: string): JSONContent => ({ type: "text", text: title, marks: [{ type: "link", attrs: { href: url } }] });

/**
 * Where a new amendment goes: the end of the "AMENDMENTS" Part, the end of a
 * bill without Parts, as some Towns write them, else after the block the
 * cursor is in.
 */
function amendmentPos(state: EditorState): number {
  const { doc } = state;
  let hasParts = false;
  let inAmendments = false;
  let found: number | null = null;
  doc.forEach((node, offset) => {
    if (found !== null || node.attrs.division !== "part") return;
    hasParts = true;
    if (inAmendments) found = offset;
    else inAmendments = /amendments?/i.test(node.textContent);
  });
  if (found !== null) return found;
  if (inAmendments || !hasParts) return doc.content.size;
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
  const item = schema.nodeFromJSON({ type: "listItem", content: [{ type: "paragraph", content: [linkTo(title, url)] }] });
  if (!target) {
    let part = 0;
    let inEnactment = false;
    let insertion: number | null = null;
    tr.doc.forEach((node, offset) => {
      if (node.attrs.division === "part") {
        part++;
        inEnactment = false;
      }
      if (node.attrs.division === "section") {
        // A bill without Parts, as some Towns write them, has its enactment Section first.
        inEnactment = part <= 1 && /short title|enactment/i.test(node.textContent);
      }
      if (inEnactment && node.type.name === "orderedList" && insertion === null) {
        insertion = offset + node.nodeSize - 1;
      }
    });
    if (insertion === null) return;
    const entry = schema.nodes.listItem.create(null, [
      schema.nodes.paragraph.create(null, schema.text("This Act amends the following Acts:")),
      schema.nodes.orderedList.create({ start: 1 }, item),
    ]);
    tr.insert(insertion, entry);
    return;
  }
  const { pos, node } = target as { pos: number; node: PmNode };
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

/** Takes an Act off the bill's Amends list once the bill no longer changes it. */
function removeFromAmendsList(tr: Transaction, url: string) {
  const ranges: [number, number][] = [];
  tr.doc.descendants((node, pos) => {
    if (node.type.name !== "listItem" || !/amends the following/i.test(node.firstChild?.textContent ?? "")) return true;
    const list = node.lastChild?.type.name === "orderedList" ? node.lastChild : null;
    if (!list) return false;
    let itemPos = pos + node.nodeSize - 1 - list.nodeSize + 1;
    list.forEach((item) => {
      let links = false;
      item.descendants((child) => {
        if (child.marks.some((mark) => mark.type.name === "link" && mark.attrs.href === url)) links = true;
        return !links;
      });
      if (links) ranges.push([itemPos, itemPos + item.nodeSize]);
      itemPos += item.nodeSize;
    });
    // The last Act leaves an empty line, as the template had.
    if (ranges.length > 0 && ranges.length === list.childCount) {
      const [start] = ranges[0];
      const end = ranges.at(-1)![1];
      ranges.length = 0;
      tr.replaceWith(start, end, tr.doc.type.schema.nodeFromJSON({ type: "listItem", content: [{ type: "paragraph" }] }));
    }
    return false;
  });
  for (const [start, end] of ranges.reverse()) tr.delete(start, end);
}

/** The bill's Section for an Act: the paragraph naming it and the list of instructions after it. */
function sectionFor(doc: PmNode, threadId: number): { from: number; to: number } | null {
  let found: { from: number; to: number } | null = null;
  let previous: { node: PmNode; offset: number } | null = null;
  doc.forEach((node, offset) => {
    if (!found && node.type.name === "orderedList" && amendmentsIn(node, threadId).length > 0) {
      const heading = previous?.node.attrs.division === "section" ? previous.offset : offset;
      found = { from: heading, to: offset + node.nodeSize };
    }
    previous = { node, offset };
  });
  return found;
}

/**
 * Rewrites the bill's Section for an Act from its edited text: the Act's name
 * as the Section, then for each changed Part heading or Section an
 * instruction, such as "(1) Part II, Section 3 of the Act is amended as
 * follows:", with the text restated under it. Sections the Reader added get
 * "is amended to add the following Section after Section 3:". The Act joins
 * the Amends list, or leaves it when nothing is changed any more.
 */
export function updateBill(state: EditorState, act: ActInfo, edited: PmNode): Transaction {
  const { schema } = state;
  const items: JSONContent[] = [];
  edited.forEach((node) => {
    if (node.type.name !== "amendment" || !isChanged(node)) return;
    const label = String(node.attrs.label);
    const instruction = node.attrs.adds
      ? [
          { type: "text", text: label ? `${label} of the ` : "The " },
          linkTo(act.title, act.url),
          { type: "text", text: ` is amended to add the following Section after Section ${String(node.attrs.after)}:` },
        ]
      : [{ type: "text", text: `${describeLabel(label)} of the ` }, linkTo(act.title, act.url), { type: "text", text: " is amended as follows:" }];
    const blocks: PmNode[] = [];
    node.forEach((block) => blocks.push(block));
    const first = node.attrs.adds ? 0 : blocks.findIndex(isChanged);
    const last = node.attrs.adds ? blocks.length - 1 : blocks.findLastIndex(isChanged);
    const amendment: JSONContent = {
      ...node.toJSON(),
      attrs: {
        ...node.attrs,
        ...actAttrs(act),
        before: blocks.slice(0, first).map((block) => block.toJSON()),
        afterContext: blocks.slice(last + 1).map((block) => block.toJSON()),
      },
      content: blocks.slice(first, last + 1).map((block) => block.toJSON()),
    };
    items.push({ type: "listItem", content: [{ type: "paragraph", content: instruction }, amendment] });
  });
  const nodes = items.length === 0 ? [] : [
    { type: "paragraph", attrs: { division: "section" }, content: [linkTo(act.title, act.url)] },
    { type: "orderedList", attrs: { start: 1, clauses: true }, content: items },
  ].map((json) => schema.nodeFromJSON(json));

  const tr = state.tr.setMeta(UNTRACKED, true);
  const existing = sectionFor(state.doc, act.threadId);
  if (existing) {
    // An emptied Part keeps a line to click in, as the template had.
    const before = state.doc.resolve(existing.from).nodeBefore;
    const after = state.doc.resolve(existing.to).nodeAfter;
    const isEmptyPart = before?.attrs.division === "part" && (!after || after.attrs.division === "part");
    tr.replaceWith(existing.from, existing.to, nodes.length === 0 && isEmptyPart ? [schema.nodes.paragraph.create()] : nodes);
  } else if (nodes.length > 0) {
    const pos = amendmentPos(state);
    // The empty line a template leaves for amendments is filled by the first.
    const before = state.doc.resolve(pos).nodeBefore;
    const from = before?.type.name === "paragraph" && before.content.size === 0 && !before.attrs.division ? pos - before.nodeSize : pos;
    tr.replaceWith(from, pos, nodes);
  }
  if (nodes.length > 0) addToAmendsList(tr, act.title, act.url);
  else removeFromAmendsList(tr, act.url);
  return tr;
}
