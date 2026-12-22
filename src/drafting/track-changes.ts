import { isChangeOrigin } from "@tiptap/extension-collaboration";
import type { Node as PmNode, MarkType } from "@tiptap/pm/model";
import { type EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import { ReplaceStep } from "@tiptap/pm/transform";

export const CHANGES = ["added", "removed", "reworded"] as const;
export type ChangeKind = (typeof CHANGES)[number];

export const isChange = (value: unknown): value is ChangeKind => CHANGES.some((change) => change === value);

/** Set on a transaction whose edits to amended text aren't changes, such as inserting the text. */
export const UNTRACKED = "untracked";

function amendmentAround(doc: PmNode, pos: number): number | null {
  const $pos = doc.resolve(pos);
  for (let depth = $pos.depth; depth > 0; depth--) {
    if ($pos.node(depth).type.name === "amendment") return $pos.before(depth);
  }
  return null;
}

const isAdded = (node: PmNode, type: MarkType) => node.marks.some((mark) => mark.type === type && mark.attrs.kind === "added");

/** Whether the range holds text the Act already had, as opposed to text the Reader added. */
function hasOriginalText(doc: PmNode, from: number, to: number, type: MarkType): boolean {
  let found = false;
  doc.nodesBetween(from, to, (node) => {
    if (node.isText && !isAdded(node, type)) found = true;
    return !found;
  });
  return found;
}

/** A paragraph the Reader made, which can be joined to another: empty or all added text. */
function isAddedBlock(node: PmNode | null | undefined, type: MarkType): boolean {
  if (!node?.isTextblock) return false;
  let original = false;
  node.forEach((child) => {
    if (child.isText && !isAdded(child, type)) original = true;
  });
  return !original;
}

const isRemoved = (node: PmNode | null | undefined, type: MarkType) =>
  Boolean(node?.isText && node.marks.some((mark) => mark.type === type && mark.attrs.kind === "removed"));

/**
 * Text typed just before removed text goes after it instead, so a change
 * reads as the old words in red, then the new in green.
 */
function moveAfterRemoved(fix: Transaction, from: number, to: number): Transaction | null {
  const type = fix.doc.type.schema.marks.change;
  let end = to;
  while (end < fix.doc.content.size && isRemoved(fix.doc.resolve(end).nodeAfter, type)) {
    end += fix.doc.resolve(end).nodeAfter!.nodeSize;
  }
  if (end === to) return null;
  const typed = fix.doc.slice(from, to);
  fix.insert(end, typed.content).delete(from, to);
  return fix.setSelection(TextSelection.create(fix.doc, end));
}

/**
 * Turns an edit inside amended text into marked changes, as the Legislative
 * Standards Act requires: typed text is marked added, and the Act's own text
 * stays where it was, marked removed, instead of disappearing. Deleting text
 * the Reader added deletes it. Returns the transaction that does this, or null.
 */
export function trackChanges(transactions: readonly Transaction[], oldState: EditorState, state: EditorState): Transaction | null {
  if (transactions.length !== 1) return null;
  const [tr] = transactions;
  // Another editor's change arrives already marked by their browser.
  if (!tr.docChanged || isChangeOrigin(tr) || tr.getMeta(UNTRACKED) || tr.getMeta("history$") || tr.steps.length !== 1) return null;
  const step = tr.steps[0];
  if (!(step instanceof ReplaceStep)) return null;
  const { from, to, slice } = step;
  const before = tr.before;
  const amendment = amendmentAround(before, from);
  if (amendment === null || amendmentAround(before, to) !== amendment) return null;

  const type = state.schema.marks.change;
  const fix = state.tr.setMeta(UNTRACKED, true);
  if (slice.size > 0) fix.addMark(from, from + slice.size, type.create({ kind: "added" }));
  if (to === from && slice.size > 0) return moveAfterRemoved(fix, from, from + slice.size) ?? fix;

  const removesOriginal = to > from && hasOriginalText(before, from, to, type);
  // Joining two of the Act's paragraphs can't be shown in colour, so it is undone.
  const joinsOriginal =
    to > from && !removesOriginal && before.textBetween(from, to) === "" &&
    !isAddedBlock(before.resolve(from).parent, type) && !isAddedBlock(before.resolve(to).parent, type);
  if (!removesOriginal && !joinsOriginal) return slice.size > 0 ? fix : null;

  const sizeBefore = fix.doc.content.size;
  fix.replace(from, from, before.slice(from, to));
  const end = from + fix.doc.content.size - sizeBefore;
  const addedRanges: [number, number][] = [];
  fix.doc.nodesBetween(from, end, (node, pos) => {
    if (!node.isText) return true;
    const start = Math.max(pos, from);
    const stop = Math.min(pos + node.nodeSize, end);
    if (isAdded(node, type)) addedRanges.push([start, stop]);
    else fix.addMark(start, stop, type.create({ kind: "removed" }));
    return false;
  });
  for (const [start, stop] of addedRanges.reverse()) fix.delete(start, stop);

  // A deletion leaves the cursor beside the text it marked, so the next one carries on past it.
  if (slice.size === 0) {
    const kept = from + fix.doc.content.size - state.doc.content.size;
    const isForward = oldState.selection.empty && oldState.selection.head === from;
    fix.setSelection(TextSelection.create(fix.doc, isForward ? kept : from));
  }
  return fix;
}
