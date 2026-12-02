import { type BbNode, plainText, type TagNode } from "./parse";
import { tagSpec } from "./tags";

/** A line or block that can be cited on its own. */
export type PassageSegment = {
  type: "passage";
  ordinal: number;
  nodes: BbNode[];
  text: string;
  isBlock: boolean;
};

/** A quote, spoiler or court card around other segments. */
export type ContainerSegment = {
  type: "container";
  tag: TagNode;
  wrappers: TagNode[];
  children: Segment[];
};

/** Shown but not citable, such as a quote, horizontal rule or blank line (no nodes). */
export type StaticSegment = { type: "static"; nodes: BbNode[] };

export type Segment = ContainerSegment | PassageSegment | StaticSegment;

const NOT_CITABLE = new Set(["hr", "quote"]);

function wrap(nodes: BbNode[], wrappers: TagNode[]): BbNode[] {
  return wrappers.reduceRight<BbNode[]>(
    (children, wrapper) => [{ ...wrapper, children }],
    nodes,
  );
}

export function segment(nodes: BbNode[]): Segment[] {
  const output: Segment[] = [];
  let ordinal = 0;

  function addPassage(target: Segment[], nodes: BbNode[], isBlock: boolean) {
    const text = plainText(nodes).trim();
    if (!text) {
      if (nodes.some((node) => node.type === "tag")) target.push({ type: "static", nodes });
      return;
    }
    target.push({ type: "passage", ordinal: ordinal++, nodes, text, isBlock });
  }

  function walk(nodes: BbNode[], wrappers: TagNode[], target: Segment[]) {
    let line: BbNode[] = [];
    // The line break right after a block, such as "[case]" or "[/CENTER]", only ends that block.
    let isAfterBlock = true;
    const flush = () => {
      if (line.length) addPassage(target, line, false);
      line = [];
      isAfterBlock = true;
    };
    const lineBreak = () => {
      if (line.length) {
        addPassage(target, line, false);
        line = [];
      } else if (!isAfterBlock) {
        target.push({ type: "static", nodes: [] });
      }
      isAfterBlock = false;
    };

    const visit = (nodes: BbNode[], wrappers: TagNode[]) => {
      for (const node of nodes) {
        if (node.type === "text") {
          const parts = node.text.split("\n");
          let offset = node.start;
          parts.forEach((part, index) => {
            if (index > 0) lineBreak();
            if (part) {
              const piece = { ...node, text: part, start: offset, end: offset + part.length };
              line.push(...wrap([piece], wrappers));
            }
            offset += part.length + 1;
          });
          continue;
        }

        const kind = tagSpec(node.name)?.kind ?? "atomic";
        if (kind === "inline") {
          visit(node.children, [...wrappers, { ...node, children: [] }]);
          if (tagSpec(node.name)?.isBlockLayout) flush();
          continue;
        }
        if (kind === "atomic" || (kind === "raw" && isInlineRaw(node))) {
          line.push(...wrap([node], wrappers));
          continue;
        }

        flush();
        if (kind === "container" && !NOT_CITABLE.has(node.name)) {
          const children: Segment[] = [];
          walk(node.children, [], children);
          target.push({ type: "container", tag: { ...node, children: [] }, wrappers, children });
        } else if (NOT_CITABLE.has(node.name)) {
          target.push({ type: "static", nodes: wrap([node], wrappers) });
        } else if (node.name === "list" || node.name === "table") {
          addRows(node, wrappers, target);
        } else {
          addPassage(target, wrap([node], wrappers), true);
        }
      }
    };

    visit(nodes, wrappers);
    flush();
    // Blank lines at the end of a post or card take no space on the forum.
    while (isBlankLine(target.at(-1))) target.pop();
  }

  /** Each list item or table row is its own passage. */
  function addRows(node: TagNode, wrappers: TagNode[], target: Segment[]) {
    const rowName = node.name === "list" ? "*" : "tr";
    const children: Segment[] = [];
    for (const child of node.children) {
      if (child.type === "tag" && child.name === rowName) {
        addPassage(children, [child], true);
      } else if (plainText([child]).trim()) {
        // Tables and lists cannot hold other content, so it is shown before them.
        target.push({ type: "static", nodes: wrap([child], wrappers) });
      }
    }
    target.push({ type: "container", tag: { ...node, children: [] }, wrappers, children });
  }

  walk(nodes, [], output);
  return output;
}

const isBlankLine = (item: Segment | undefined) => item?.type === "static" && item.nodes.length === 0;

const INLINE_RAW = new Set(["icode", "plain", "img", "attach"]);
const isInlineRaw = (node: TagNode) => INLINE_RAW.has(node.name);

export function passages(segments: Segment[]): PassageSegment[] {
  return segments.flatMap((item) => {
    if (item.type === "passage") return [item];
    if (item.type === "container") return passages(item.children);
    return [];
  });
}
