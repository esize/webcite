import { Extension } from "@tiptap/core";
import { isChangeOrigin } from "@tiptap/extension-collaboration";
import type { Mark, Node as PmNode } from "@tiptap/pm/model";
import { type EditorState, Plugin, PluginKey, TextSelection, type Transaction } from "@tiptap/pm/state";

export type EditorMode = "draft" | "template";

/** A Fill-in field in the document: text with one field mark, which formatting can split into several text nodes. */
export type FieldRun = { from: number; to: number; mark: Mark; text: string };

const DATE_KEYS = new Set(["day", "month", "year"]);

/** Whether a field still needs filling in. Dates fill themselves when copied. */
export const needsFilling = (attrs: Record<string, unknown> | undefined) => attrs?.empty === true && !DATE_KEYS.has(String(attrs.key));

/** The fields inside a node, with positions offset by where its content starts. */
export function fieldRuns(node: PmNode, offset = 0): FieldRun[] {
  const runs: FieldRun[] = [];
  node.descendants((child, pos) => {
    if (!child.isText) return true;
    const mark = child.marks.find((item) => item.type.name === "field");
    const from = offset + pos;
    const last = runs.at(-1);
    if (mark && last?.to === from && last.mark.eq(mark)) {
      last.to += child.nodeSize;
      last.text += child.text;
    } else if (mark) {
      runs.push({ from, to: from + child.nodeSize, mark, text: child.text ?? "" });
    }
    return false;
  });
  return runs;
}

/** The field holding the whole selection, if any. */
export function fieldAtSelection(state: EditorState): FieldRun | null {
  const { $from, to } = state.selection;
  if (!$from.parent.isTextblock) return null;
  return fieldRuns($from.parent, $from.start()).find((run) => run.from <= $from.pos && to <= run.to) ?? null;
}

const selectRun = (tr: Transaction, run: { from: number; to: number }) => tr.setSelection(TextSelection.create(tr.doc, run.from, run.to));

/**
 * The field Tab moves to from the selection, wrapping around: in a Draft, the
 * next one still to fill in; in a template, the next one of all.
 */
export function nextField(state: EditorState, mode: EditorMode, backwards: boolean): FieldRun | null {
  const targets = fieldRuns(state.doc).filter((run) => mode === "template" || needsFilling(run.mark.attrs));
  const { from, to } = state.selection;
  if (backwards) return targets.findLast((run) => run.from < from) ?? targets.at(-1) ?? null;
  return targets.find((run) => run.from >= to) ?? targets[0] ?? null;
}

/** Selects a field, so typing replaces it. */
export const selectField = (state: EditorState, run: FieldRun) => selectRun(state.tr, run).scrollIntoView();

/** A field's text as written in, or null while it still shows its label. */
const valueOf = (run: FieldRun) => (run.mark.attrs.empty && run.text === run.mark.attrs.label ? null : run.text);

/** A field's new text, keeping its formatting: a value, or its label again when null. */
function fieldText(doc: PmNode, run: FieldRun, value: string | null) {
  const marks = run.mark.removeFromSet(doc.nodeAt(run.from)?.marks ?? []);
  const mark = run.mark.type.create({ ...run.mark.attrs, empty: value === null });
  return doc.type.schema.text(value ?? (String(run.mark.attrs.label) || "text"), mark.addToSet(marks));
}

/** Fills a field in with a value, such as a choice picked from its list, and puts the cursor after it. */
export function fillField(state: EditorState, run: FieldRun, value: string): Transaction {
  const tr = state.tr.replaceWith(run.from, run.to, fieldText(state.doc, run, value));
  return tr.setSelection(TextSelection.create(tr.doc, run.from + value.length));
}

/**
 * Deleting all of a filled-in field empties it, showing its label again,
 * instead of removing it. Deleting an empty field removes it.
 */
export function clearField(state: EditorState, backward: boolean): Transaction | null {
  const { from, to, empty } = state.selection;
  const run = fieldRuns(state.doc).find((item) =>
    empty ? item.to - item.from === 1 && (backward ? item.to === from : item.from === from) : item.from === from && item.to === to,
  );
  if (!run || valueOf(run) === null) return null;
  const text = fieldText(state.doc, run, null);
  return selectRun(state.tr.replaceWith(run.from, run.to, text), { from: run.from, to: run.from + text.nodeSize });
}

/** Fields that each hold their own text, however many a Draft has. */
const UNLINKED = new Set(["text", "charge", "claim", "sentence"]);

/**
 * When the Reader changes one field, such as the plaintiff in the caption,
 * other fields for the same thing that matched it change too.
 */
function linkFields(oldDoc: PmNode, tr: Transaction) {
  const byKey = (doc: PmNode) => {
    const groups = new Map<string, FieldRun[]>();
    for (const run of fieldRuns(doc)) {
      const key = String(run.mark.attrs.key);
      if (!UNLINKED.has(key)) groups.set(key, [...(groups.get(key) ?? []), run]);
    }
    return groups;
  };
  const before = byKey(oldDoc);
  const changes: { run: FieldRun; value: string | null }[] = [];
  for (const [key, after] of byKey(tr.doc)) {
    const old = before.get(key) ?? [];
    if (old.length !== after.length) continue;
    const changed = after.flatMap((run, index) => (valueOf(run) === valueOf(old[index]) ? [] : [index]));
    if (changed.length !== 1) continue;
    const [index] = changed;
    const was = valueOf(old[index]);
    const value = valueOf(after[index]);
    for (const run of after) if (run !== after[index] && valueOf(run) === was) changes.push({ run, value });
  }
  for (const { run, value } of changes.sort((a, b) => b.run.from - a.run.from)) {
    tr.replaceWith(run.from, run.to, fieldText(tr.doc, run, value));
  }
}

/** In a Draft, an empty field typed over is filled in. In a template, its text is its label. */
function markWritten(tr: Transaction, mode: EditorMode) {
  for (const run of fieldRuns(tr.doc)) {
    if (!run.mark.attrs.empty || run.text === run.mark.attrs.label) continue;
    const attrs = mode === "draft" ? { empty: false } : { label: run.text.slice(0, 200) };
    tr.addMark(run.from, run.to, run.mark.type.create({ ...run.mark.attrs, ...attrs }));
  }
}

/**
 * Clicking an empty field, or moving the cursor into one, selects all of it,
 * so typing replaces its label. The keyboard can still stop at its edges.
 */
function selectEmptyField(state: EditorState, pointer: boolean): Transaction | null {
  const { selection } = state;
  if (!(selection instanceof TextSelection) || !selection.empty || !selection.$from.parent.isTextblock) return null;
  const { $from } = selection;
  const pos = $from.pos;
  const run = fieldRuns($from.parent, $from.start()).find(
    (item) => item.mark.attrs.empty && (pointer ? item.from <= pos && pos <= item.to : item.from < pos && pos < item.to),
  );
  return run ? selectRun(state.tr, run) : null;
}

/** Typing at the edge of an empty field writes beside it, not into its label. */
export function besideEmptyField(state: EditorState, from: number, to: number, text: string): Transaction | null {
  if (from !== to) return null;
  const $pos = state.doc.resolve(from);
  const field = (state.storedMarks ?? $pos.marks()).find((mark) => mark.type.name === "field");
  if (!field?.attrs.empty) return null;
  const inside = Boolean($pos.nodeBefore && field.isInSet($pos.nodeBefore.marks) && $pos.nodeAfter && field.isInSet($pos.nodeAfter.marks));
  if (inside) return null;
  return state.tr.insertText(text, from, to).removeMark(from, from + text.length, field.type);
}

/** How Fill-in fields behave while editing a Draft or a template. */
export function fieldEditingPlugin(mode: EditorMode): Plugin {
  return new Plugin({
    key: new PluginKey("fieldEditing"),
    appendTransaction: (all, oldState, newState) => {
      // Another editor's browser already did this for their change, and moving the cursor for it would be wrong here.
      const transactions = all.filter((item) => !isChangeOrigin(item));
      const tr = newState.tr;
      if (transactions.some((item) => item.docChanged)) {
        if (mode === "draft") linkFields(oldState.doc, tr);
        markWritten(tr, mode);
      }
      if (tr.docChanged) return tr;
      if (mode !== "draft" || !transactions.some((item) => item.selectionSet)) return null;
      return selectEmptyField(newState, transactions.some((item) => item.getMeta("pointer")));
    },
    props: {
      handleTextInput: (view, from, to, text) => {
        const tr = besideEmptyField(view.state, from, to, text);
        if (tr) view.dispatch(tr);
        return Boolean(tr);
      },
      handleKeyDown: (view, event) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return false;
        const { state } = view;
        if (mode === "draft" && (event.key === "Backspace" || event.key === "Delete")) {
          const tr = clearField(state, event.key === "Backspace");
          if (tr) view.dispatch(tr);
          return Boolean(tr);
        }
        // Enter on a selected empty field starts a new line after it, keeping the field.
        const run = event.key === "Enter" && !state.selection.empty ? fieldAtSelection(state) : null;
        if (run?.mark.attrs.empty && run.from === state.selection.from && run.to === state.selection.to) {
          view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, run.to)));
        }
        return false;
      },
    },
  });
}

export const FieldEditing = Extension.create<{ mode: EditorMode }>({
  name: "fieldEditing",
  addOptions() {
    return { mode: "draft" };
  },
  addProseMirrorPlugins() {
    return [fieldEditingPlugin(this.options.mode)];
  },
});
