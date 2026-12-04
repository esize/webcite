"use client";

import type { Editor, JSONContent } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { type EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { useEffect, useMemo, useRef, useState } from "react";
import { parseBbCode } from "@/bbcode/parse";
import { segment } from "@/bbcode/segment";
import { Segments } from "@/components/bbcode/render";
import { HoverCard, HoverCardContent } from "@/components/ui/hover-card";
import { type ImageWriter, toBbCode } from "@/drafting/bbcode";
import { EXHIBIT_MENTION, exhibitNumber, formatExhibit, nextExhibit } from "@/drafting/exhibits";

/** Draft images in previews, which Webcite's renderer shows from the Reader's own store. */
export const previewImage: ImageWriter = (imageId) => `[ATTACH]draft-${imageId}[/ATTACH]`;

/** Renders part of a Draft as the forum would, with its images. */
export function DraftPreview({ content }: { content: JSONContent }) {
  const segments = useMemo(() => segment(parseBbCode(toBbCode(content, new Date(), previewImage))), [content]);
  return (
    <Segments
      segments={segments}
      context={{ isAmendmentMaterial: false, postUrl: "", anchorFor: () => undefined, hasDraftImages: true }}
    />
  );
}

/**
 * Where a new exhibit goes: after the last exhibit, else after an "Evidence"
 * heading, else before the closing perjury statement, else at the end.
 */
export function evidencePos(doc: PmNode): number {
  let afterExhibit: number | null = null;
  let afterHeading: number | null = null;
  let beforeStatement: number | null = null;
  doc.descendants((node, pos) => {
    if (node.type.name === "exhibit") {
      afterExhibit = pos + node.nodeSize;
      return false;
    }
    if (!node.isTextblock) return true;
    const text = node.textContent.trim();
    if (/\bevidence\b/i.test(text) && text.length < 120) afterHeading = pos + node.nodeSize;
    if (beforeStatement === null && /^by making this submission/i.test(text)) beforeStatement = pos;
    return false;
  });
  const first = doc.firstChild;
  const end = first?.type.name === "card" && doc.childCount === 1 ? first.nodeSize - 1 : doc.content.size;
  return afterExhibit ?? afterHeading ?? beforeStatement ?? end;
}

const exhibitTitles = (doc: PmNode) => {
  const titles: string[] = [];
  doc.descendants((node) => {
    if (node.type.name !== "exhibit") return true;
    titles.push(String(node.attrs.title));
    return false;
  });
  return titles;
};

/** The exhibit the selection is in, if any. */
function exhibitAround(state: EditorState) {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === "exhibit") return $from.after(depth);
  }
  return null;
}

/** Whether the caption names the filer as the Applicant, as petitions do. */
function namesApplicant(doc: PmNode): boolean {
  let found = false;
  doc.descendants((node) => {
    if (found) return false;
    if (node.isTextblock && node.textContent.trim() === "Applicant") found = true;
    return !node.isTextblock;
  });
  return found;
}

export type ExhibitOptions = { kind: string | null; filed: Record<string, number> };

/**
 * Adds an exhibit holding `blocks` to the evidence list, numbered after the
 * others, and writes its number where the selection is. When the selection
 * is already inside an exhibit, the blocks are added to that exhibit instead.
 */
export function addExhibit(state: EditorState, blocks: PmNode[], options: ExhibitOptions): { tr: Transaction; bodyPos: number } {
  const { tr, schema } = state;
  const inside = exhibitAround(state);
  if (inside !== null && blocks.length > 0) {
    const at = inside - 1;
    tr.insert(at, blocks);
    return { tr, bodyPos: at };
  }
  const title = nextExhibit(exhibitTitles(state.doc), options.kind, options.filed, namesApplicant(state.doc));
  const label = exhibitNumber(title)?.label ?? title;
  const { from, to } = state.selection;
  tr.insertText(label, from, to);
  const pos = evidencePos(tr.doc);
  const content = blocks.length > 0 ? blocks : [schema.nodes.paragraph.create()];
  tr.insert(pos, schema.nodes.exhibit.create({ title }, content));
  return { tr, bodyPos: pos + 1 };
}

const REPRESENTATION = /^\s*["']?\s*proof of representation/i;

/**
 * Adds the unnumbered "Proof of Representation" spoiler to the evidence list,
 * where the Reader pastes their screenshot, or finds the one already there.
 */
export function addRepresentation(state: EditorState, tr: Transaction): number {
  let existing: number | null = null;
  tr.doc.descendants((node, pos) => {
    if (existing !== null) return false;
    if (node.type.name === "exhibit" && REPRESENTATION.test(String(node.attrs.title))) existing = pos + 1;
    return node.type.name !== "exhibit";
  });
  if (existing !== null) return existing;
  const pos = evidencePos(tr.doc);
  tr.insert(pos, state.schema.nodes.exhibit.create({ title: "Proof of Representation" }, state.schema.nodes.paragraph.create()));
  return pos + 1;
}

/** Puts the cursor in a new exhibit's first paragraph, so its evidence can be typed. */
export function selectExhibitBody(tr: Transaction, bodyPos: number) {
  const $pos = tr.doc.resolve(Math.min(bodyPos + 1, tr.doc.content.size));
  tr.setSelection(TextSelection.near($pos)).scrollIntoView();
}

/** Finds an uploading image by its key and gives it the stored image, or removes it if the upload failed. */
export function finishUpload(view: EditorView, uploadKey: string, imageId: number | null) {
  const { state } = view;
  let found: { pos: number; node: PmNode } | null = null;
  state.doc.descendants((node, pos) => {
    if (found) return false;
    if (node.type.name === "draftImage" && node.attrs.uploadKey === uploadKey) found = { pos, node };
    return true;
  });
  if (!found) return;
  const { pos, node } = found as { pos: number; node: PmNode };
  const tr = imageId === null
    ? state.tr.delete(pos, pos + node.nodeSize)
    : state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, imageId, uploadKey: null });
  // The image arriving isn't a change to undo.
  view.dispatch(tr.setMeta("addToHistory", false));
}

function findExhibit(doc: PmNode, label: string): JSONContent | null {
  let found: JSONContent | null = null;
  doc.descendants((node) => {
    if (found) return false;
    if (node.type.name !== "exhibit") return true;
    if (exhibitNumber(node.attrs.title)?.label === label) found = node.toJSON();
    return false;
  });
  return found;
}

const CLOSE_DELAY = 200;

/**
 * Shows an exhibit's content when the mouse rests on a mention of it, such as
 * "P-001", or when the cursor is moved into one. Touch taps only move the cursor.
 */
export function ExhibitHover({ editor }: { editor: Editor }) {
  const [shown, setShown] = useState<{ element: HTMLElement; exhibit: JSONContent } | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const dom = editor.view.dom;
    const show = (element: HTMLElement | null | undefined) => {
      if (!element) return false;
      clearTimeout(closeTimer.current);
      const exhibit = findExhibit(editor.state.doc, element.dataset.exhibitRef ?? "");
      if (exhibit) setShown({ element, exhibit });
      return Boolean(exhibit);
    };
    const over = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      show((event.target as HTMLElement).closest<HTMLElement>("[data-exhibit-ref]"));
    };
    const out = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || !(event.target as HTMLElement).closest("[data-exhibit-ref]")) return;
      clearTimeout(closeTimer.current);
      closeTimer.current = setTimeout(() => setShown(null), CLOSE_DELAY);
    };
    // Moving the cursor into a mention shows it too, but typing one doesn't.
    const moved = ({ transaction }: { transaction: Transaction }) => {
      if (transaction.docChanged) return setShown(null);
      if (!transaction.selectionSet) return;
      const { from, empty } = editor.state.selection;
      const { node } = editor.view.domAtPos(from);
      const element = node instanceof HTMLElement ? node : node.parentElement;
      if (!empty || !show(element?.closest<HTMLElement>("[data-exhibit-ref]"))) setShown(null);
    };
    dom.addEventListener("pointerover", over);
    dom.addEventListener("pointerout", out);
    editor.on("transaction", moved);
    return () => {
      dom.removeEventListener("pointerover", over);
      dom.removeEventListener("pointerout", out);
      editor.off("transaction", moved);
      clearTimeout(closeTimer.current);
    };
  }, [editor]);

  return (
    <HoverCard open={shown !== null} onOpenChange={(open) => !open && setShown(null)}>
      {shown && (
        <HoverCardContent
          anchor={shown.element}
          align="start"
          className="max-h-96 w-96 overflow-y-auto"
          onMouseEnter={() => clearTimeout(closeTimer.current)}
          onMouseLeave={() => setShown(null)}
        >
          <p className="mb-2 text-xs font-medium text-muted-foreground">{String(shown.exhibit.attrs?.title ?? "")}</p>
          <div className="bb-content">
            <DraftPreview content={{ type: "doc", content: shown.exhibit.content }} />
          </div>
        </HoverCardContent>
      )}
    </HoverCard>
  );
}

const TITLE_NUMBER = /^(\s*["']?\s*(?:exhibit\s+)?)([A-Z]{1,3})-0*(\d{1,4})(?!\d)/i;

/**
 * Numbers the Draft's exhibits in the order they appear, after those already
 * filed in the Case, and updates every mention of them to match. Returns null
 * when they are already in order.
 */
export function renumberExhibits(state: EditorState, filed: Record<string, number>): Transaction | null {
  const next: Record<string, number> = { ...filed };
  const renamed = new Map<string, string>();
  const titles: { pos: number; node: PmNode; title: string }[] = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name !== "exhibit") return true;
    const found = exhibitNumber(node.attrs.title);
    if (found && !renamed.has(found.label)) {
      next[found.prefix] = (next[found.prefix] ?? 0) + 1;
      const label = formatExhibit(found.prefix, next[found.prefix]);
      renamed.set(found.label, label);
      titles.push({ pos, node, title: String(node.attrs.title).replace(TITLE_NUMBER, `$1${label}`) });
    }
    return false;
  });
  if ([...renamed].every(([from, to]) => from === to)) return null;

  const { tr } = state;
  for (const { pos, node, title } of titles) tr.setNodeMarkup(pos, undefined, { ...node.attrs, title });
  // Mentions are replaced from the end, so earlier positions stay correct.
  const mentions: { from: number; to: number; text: string; node: PmNode }[] = [];
  tr.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return true;
    for (const part of node.text.matchAll(EXHIBIT_MENTION)) {
      const label = renamed.get(formatExhibit(part[1], Number(part[2])));
      if (label && label !== part[0]) mentions.push({ from: pos + part.index, to: pos + part.index + part[0].length, text: label, node });
    }
    return true;
  });
  for (const mention of mentions.reverse()) {
    tr.replaceWith(mention.from, mention.to, state.schema.text(mention.text, mention.node.marks));
  }
  return tr;
}
