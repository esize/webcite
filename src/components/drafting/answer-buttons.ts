import type { Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import type { AnswerMark } from "@/drafting/extensions";

const CHOICES: { answer: AnswerMark; label: string; title: string }[] = [
  { answer: "admit", label: "Affirm", title: "Affirm this claim (AFFIRMS that …)" },
  { answer: "deny", label: "Deny", title: "Deny this claim (DENIES that …)" },
  { answer: "neither", label: "Neither", title: "Neither affirm nor deny this claim" },
];

/** A claim to answer: a paragraph in the complaint's facts, or one already answered. */
function isClaim(node: PmNode, parent: PmNode, list: PmNode | null): boolean {
  if (node.type.name !== "paragraph") return false;
  if (node.attrs.answer) return true;
  return parent.type.name === "listItem" && parent.firstChild === node && list?.attrs.fill === "facts";
}

function setAnswer(view: EditorView, getPos: () => number | undefined, answer: AnswerMark) {
  const pos = getPos();
  if (pos === undefined) return;
  const $pos = view.state.doc.resolve(pos);
  const paragraph = $pos.parent;
  const value = paragraph.attrs.answer === answer ? null : answer;
  view.dispatch(view.state.tr.setNodeMarkup($pos.before(), undefined, { ...paragraph.attrs, answer: value }));
}

/**
 * Splits a claim into two paragraphs with the same words, the first affirmed
 * and the second denied, for the Reader to cut down to the part each answers,
 * starting at the end of the affirmed part.
 * Courts want each part answered on its own, not "in part".
 */
function splitClaim(view: EditorView, getPos: () => number | undefined) {
  const pos = getPos();
  if (pos === undefined) return;
  const $pos = view.state.doc.resolve(pos);
  const paragraph = $pos.parent;
  const denied = paragraph.type.create({ ...paragraph.attrs, answer: "deny" }, paragraph.content, paragraph.marks);
  const tr = view.state.tr
    .setNodeMarkup($pos.before(), undefined, { ...paragraph.attrs, answer: "admit" })
    .insert($pos.after(), denied);
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, $pos.end())));
  view.focus();
}

function button(label: string, title: string, isPressed: boolean | null, onClick: () => void, answer?: string): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  if (answer) element.dataset.answer = answer;
  element.textContent = label;
  element.title = title;
  if (isPressed !== null) element.setAttribute("aria-pressed", String(isPressed));
  element.addEventListener("mousedown", (event) => event.preventDefault());
  element.addEventListener("click", onClick);
  return element;
}

function buttons(answer: string | null) {
  return (view: EditorView, getPos: () => number | undefined) => {
    const group = document.createElement("span");
    group.className = "draft-answer-buttons";
    group.contentEditable = "false";
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", "Answer this claim");
    for (const choice of CHOICES) {
      group.append(button(choice.label, choice.title, answer === choice.answer, () => setAnswer(view, getPos, choice.answer), choice.answer));
    }
    group.append(button("Split", "Affirm part and deny part separately: copies the claim to cut down to each part", null, () => splitClaim(view, getPos)));
    return group;
  };
}

function decorate(doc: PmNode): DecorationSet {
  const decorations: Decoration[] = [];
  const visit = (node: PmNode, contentStart: number, list: PmNode | null) => {
    node.forEach((child, offset) => {
      const pos = contentStart + offset;
      if (isClaim(child, node, list)) {
        const answer = (child.attrs.answer as string | null) ?? null;
        decorations.push(
          Decoration.widget(pos + child.nodeSize - 1, buttons(answer), {
            side: 1,
            key: `answer-${pos}-${answer}`,
            stopEvent: () => true,
            ignoreSelection: true,
          }),
        );
        return;
      }
      if (!child.isTextblock && !child.isAtom) visit(child, pos + 1, child.type.name === "orderedList" ? child : list);
    });
  };
  visit(doc, 0, null);
  return DecorationSet.create(doc, decorations);
}

/** Affirm, Deny, Neither and Split buttons beside each claim of an Answer. */
export const ANSWER_BUTTONS = new PluginKey<DecorationSet>("answerButtons");

export function answerButtons(): Plugin {
  const key = ANSWER_BUTTONS;
  return new Plugin({
    key,
    state: {
      init: (_config, state) => decorate(state.doc),
      apply: (tr, value) => (tr.docChanged ? decorate(tr.doc) : value),
    },
    props: { decorations: (state) => key.getState(state) },
  });
}
