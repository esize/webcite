import { LIST_ITEM, tagSpec } from "./tags";

export type TextNode = { type: "text"; text: string; start: number; end: number };
export type TagNode = {
  type: "tag";
  name: string;
  option: string | null;
  children: BbNode[];
  start: number;
  end: number;
};
export type BbNode = TagNode | TextNode;

const MAX_DEPTH = 64;
const ATTRIBUTE = String.raw`\s+[a-z][a-z0-9_-]*=(?:"[^"\]]*"|'[^'\]]*'|[^\s\]]*)`;
// Matches [name], [name=option] and [name attribute="value"]. Attributes are ignored.
const TAG_PATTERN = new RegExp(
  String.raw`\[(\/?)([a-z][a-z0-9_]{0,19}|\*)(?:=("[^"\]]*"|'[^'\]]*'|[^\]]*)|(?:${ATTRIBUTE})+)?\]`,
  "gi",
);

type OpenTag = TagNode & { openEnd: number };

function toNode({ openEnd, ...node }: OpenTag): TagNode {
  void openEnd;
  return node;
}

function unquote(value: string | undefined): string | null {
  if (value === undefined) return null;
  const quoted = /^(["'])([\s\S]*)\1$/.exec(value);
  return (quoted ? quoted[2] : value).trim();
}

function findRawEnd(source: string, name: string, from: number) {
  const pattern = new RegExp(`\\[/${name}\\]`, "gi");
  pattern.lastIndex = from;
  const match = pattern.exec(source);
  return match ? { start: match.index, end: pattern.lastIndex } : null;
}

export function parseBbCode(source: string): BbNode[] {
  const root: OpenTag = {
    type: "tag",
    name: "",
    option: null,
    children: [],
    start: 0,
    end: source.length,
    openEnd: 0,
  };
  const stack: OpenTag[] = [root];
  const top = () => stack[stack.length - 1];

  const addText = (start: number, end: number) => {
    if (start >= end) return;
    const children = top().children;
    const last = children.at(-1);
    if (last?.type === "text" && last.end === start) {
      last.text += source.slice(start, end);
      last.end = end;
      return;
    }
    children.push({ type: "text", text: source.slice(start, end), start, end });
  };

  const close = (end: number) => {
    const tag = stack.pop()!;
    tag.end = end;
    top().children.push(toNode(tag));
  };

  const isListItemOpen = () => top().name === LIST_ITEM;

  let position = 0;
  TAG_PATTERN.lastIndex = 0;
  for (let match = TAG_PATTERN.exec(source); match; match = TAG_PATTERN.exec(source)) {
    const [raw, slash, rawName, rawOption] = match;
    const name = rawName.toLowerCase();
    const start = match.index;
    const end = start + raw.length;
    const spec = tagSpec(name);
    const isListItem = name === LIST_ITEM && !slash;
    // A list item belongs to the nearest list, unless a quote, spoiler or card is in between.
    const nearest = stack.findLast(
      (tag) => tag.name === "list" || tagSpec(tag.name)?.kind === "container",
    );
    const inList = nearest?.name === "list";

    if (!spec && !(isListItem && inList)) continue;

    addText(position, start);
    position = end;

    if (slash) {
      const index = stack.findLastIndex((tag) => tag.name === name);
      if (index <= 0) continue; // Stray closing tags are dropped.
      while (stack.length - 1 > index) close(start);
      close(end);
      continue;
    }

    if (isListItem) {
      if (isListItemOpen()) close(start);
      stack.push({ type: "tag", name, option: null, children: [], start, end, openEnd: end });
      continue;
    }

    if (stack.length > MAX_DEPTH) {
      addText(start, end);
      continue;
    }

    const node = {
      type: "tag" as const,
      name,
      option: unquote(rawOption),
      children: [] as BbNode[],
      start,
      end,
    };

    if (spec!.kind === "void") {
      top().children.push(node);
      continue;
    }

    if (spec!.kind === "raw") {
      const rawEnd = findRawEnd(source, name, end);
      if (!rawEnd) {
        addText(start, end);
        continue;
      }
      if (rawEnd.start > end) {
        node.children.push({
          type: "text",
          text: source.slice(end, rawEnd.start),
          start: end,
          end: rawEnd.start,
        });
      }
      node.end = rawEnd.end;
      top().children.push(node);
      position = rawEnd.end;
      TAG_PATTERN.lastIndex = rawEnd.end;
      continue;
    }

    stack.push({ ...node, openEnd: end });
  }
  addText(position, source.length);

  // Unclosed tags become text, so one broken tag cannot swallow the post.
  while (stack.length > 1) {
    const tag = stack.pop()!;
    if (tag.name === LIST_ITEM && top().name === "list") {
      top().children.push({ ...toNode(tag), end: tag.children.at(-1)?.end ?? tag.openEnd });
      continue;
    }
    const children = top().children;
    children.push(
      { type: "text", text: source.slice(tag.start, tag.openEnd), start: tag.start, end: tag.openEnd },
      ...tag.children,
    );
  }

  return mergeText(root.children);
}

function mergeText(nodes: BbNode[]): BbNode[] {
  const merged: BbNode[] = [];
  for (const node of nodes) {
    const last = merged.at(-1);
    if (node.type === "text" && last?.type === "text" && last.end === node.start) {
      merged[merged.length - 1] = { ...last, text: last.text + node.text, end: node.end };
      continue;
    }
    merged.push(node.type === "tag" ? { ...node, children: mergeText(node.children) } : node);
  }
  return merged;
}

/** Visible text, without quotes or markup. */
export function plainText(nodes: BbNode[]): string {
  return nodes
    .map((node) => {
      if (node.type === "text") return node.text;
      if (node.name === "quote" || node.name === "attach" || node.name === "img") return "";
      if (node.name === "hr") return "\n";
      return plainText(node.children);
    })
    .join("");
}
