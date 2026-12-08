import type { Node as PmNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { formatShortTitles, shortTitleClause } from "@/content/short-titles";

type Clause = { names: string[]; from: number; to: number };

/** Text written in a paragraph, leaving out the labels of empty fields. */
const written = (child: PmNode) =>
  child.isText && !child.marks.some((mark) => mark.type.name === "field" && mark.attrs.empty) ? child.text! : "";

/** The position of a character in a paragraph's written text. */
function textPos(paragraph: PmNode, paragraphPos: number, index: number): number {
  let rest = index;
  let pos = paragraphPos + 1;
  for (let i = 0; i < paragraph.childCount; i++) {
    const child = paragraph.child(i);
    const { length } = written(child);
    if (child.isText && rest <= length) return pos + rest;
    rest -= length;
    pos += child.nodeSize;
  }
  return pos;
}

/** The Draft's "This Act may be cited as" line: its names, and where they are, to the end of the line. */
export function findShortTitleClause(doc: PmNode): Clause | null {
  let found: Clause | null = null;
  doc.descendants((node, pos) => {
    if (found) return false;
    if (node.type.name !== "paragraph") return true;
    let text = "";
    node.forEach((child) => (text += written(child)));
    const clause = shortTitleClause(text);
    if (clause) found = { names: clause.names, from: textPos(node, pos, clause.start), to: pos + node.nodeSize - 1 };
    return false;
  });
  return found;
}

const SUBJECTS: Record<string, string> = { resolution: "This Resolution", executive_order: "This Order" };

/**
 * Writes the Short Titles into the Draft's "may be cited as" line, or adds
 * that line where the cursor is when there is none.
 */
export function setShortTitles(state: EditorState, names: string[], kind: string | null): Transaction {
  const text = `${formatShortTitles(names)}.`;
  const clause = findShortTitleClause(state.doc);
  if (clause) return state.tr.insertText(text, clause.from, clause.to);
  const subject = SUBJECTS[kind ?? ""] ?? "This Act";
  return state.tr.insertText(`${subject} may be cited as ${text}`);
}
