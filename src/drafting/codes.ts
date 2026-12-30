import type { JSONContent } from "@tiptap/core";
import { type EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import type { ActSection } from "./amendments";
import { type FieldRun, fieldRuns } from "./field-editing";

/**
 * The forum threads of the Acts a complaint's claims are chosen from, by the
 * field that lists them: the Criminal Code Act for a criminal action's
 * charges, and the Redmont Civil Code Act for a civil action's claims.
 */
export const CODE_THREADS = { charge: 41697, claim: 34107 } as const;
export type CodeField = keyof typeof CODE_THREADS;

export const isCodeField = (key: unknown): key is CodeField => typeof key === "string" && Object.hasOwn(CODE_THREADS, key);

/** A crime in the Criminal Code Act or a violation in the Redmont Civil Code Act, read from the Act's Latest Forum Text. */
export type Wrong = {
  /** Where the Act sets it out, such as "Part VI § 5". */
  label: string;
  name: string;
  /** "Indictable" or "Summary" for a crime, or how a violation is proven, such as "Strict Liability". */
  type: string;
  /** A crime's penalty or a violation's remedy. */
  penalty: string;
  /** Its legal test, line by line, as the Act words it. */
  test: string[];
};

export type LegalCode = { title: string; url: string; wrongs: Wrong[] };

const HEADING = /^\d+(?:\.|\s+-)\s+(.+)$/;
const TYPE = /^(?:Offen[cs]e|Violation) Type:\s*(.*)$/i;
const PENALTY = /^(?:Penalty|Remed(?:y|ies)):\s*(.*)$/i;
const CLAUSE = /^\((?:\d+|[a-z]+|#)\)\s/i;
const RELEVANT_LAW = /^Relevant law:/i;

const textOf = (block: JSONContent) => (block.content ?? []).map((node) => node.text ?? "").join("").trim();

function readWrong(section: ActSection): Wrong[] {
  const lines = section.blocks.map(textOf).filter(Boolean);
  const name = HEADING.exec(lines[0] ?? "")?.[1];
  const typeAt = lines.findIndex((line) => TYPE.test(line));
  const penaltyAt = lines.findIndex((line) => PENALTY.test(line));
  if (!name || typeAt === -1 || penaltyAt === -1) return [];
  // A Section of clauses that shows the format to follow, as each Code has, is not itself a wrong.
  if (lines.slice(1, typeAt).some((line) => CLAUSE.test(line))) return [];
  // A penalty with several cases lists them as clauses under "Penalty:".
  let testAt = penaltyAt + 1;
  while (testAt < lines.length && CLAUSE.test(lines[testAt])) testAt++;
  const rest = lines.slice(testAt);
  const end = rest.findIndex((line) => RELEVANT_LAW.test(line));
  const penalty = [PENALTY.exec(lines[penaltyAt])![1], ...lines.slice(penaltyAt + 1, testAt)].filter(Boolean).join(" ");
  return [{ label: section.label, name, type: TYPE.exec(lines[typeAt])![1], penalty, test: end === -1 ? rest : rest.slice(0, end) }];
}

/** The wrongs among a Code's Sections: each one headed with its name that gives its type and a penalty or remedy. */
export const readWrongs = (sections: ActSection[]): Wrong[] => sections.flatMap(readWrong);

/** Whether a charge or claim field still stands alone on its line, so a wrong can be chosen for it. */
export function takesWrong(state: EditorState, run: FieldRun): boolean {
  const $from = state.doc.resolve(run.from);
  return isCodeField(run.mark.attrs.key) && run.from === $from.start() && run.to === $from.end();
}

/**
 * A plain line of its own in a list of charges or claims, such as the one
 * Enter starts after a charge, takes a wrong as the list's fields do. It is
 * returned as a field holding whatever the line says so far.
 */
export function claimLine(state: EditorState): FieldRun | null {
  const { $from, $to } = state.selection;
  if ($from.depth < 2 || !$from.sameParent($to) || $from.parent.type.name !== "paragraph") return null;
  const item = $from.node(-1);
  if (item.type.name !== "listItem" || item.childCount !== 1 || fieldRuns($from.parent).length > 0) return null;
  const field = fieldRuns($from.node(-2)).find((run) => isCodeField(run.mark.attrs.key));
  if (!field) return null;
  const text = $from.parent.textContent;
  return { from: $from.start(), to: $from.end(), text, mark: field.mark.type.create({ ...field.mark.attrs, empty: text === "" }) };
}

/** What a chosen wrong's claim still asks the Reader to write. */
export const CLAIM_REASON = "Explain how the Defendant's actions meet this test.";

/**
 * Recommends a charged crime's penalty, as the Code states it for the Reader
 * to settle, as a sentence: in the Draft's sentence field while it is empty,
 * and on a line of its own after the last sentence once it is not.
 */
function writeSentence(tr: Transaction, crime: Wrong) {
  const sentences = fieldRuns(tr.doc).filter((run) => run.mark.attrs.key === "sentence");
  const last = sentences.at(-1);
  if (!last) return;
  const { schema } = tr.doc.type;
  const text = schema.text(`${crime.name}: ${crime.penalty}`, [last.mark.type.create({ ...last.mark.attrs, empty: false })]);
  const open = sentences.find((run) => run.mark.attrs.empty);
  if (open) {
    tr.replaceWith(open.from, open.to, text);
    return;
  }
  const $last = tr.doc.resolve(last.from);
  const line = schema.nodes.paragraph.create(null, text);
  const listed = $last.depth > 1 && $last.node(-1).type.name === "listItem";
  tr.insert($last.after(listed ? -1 : undefined), listed ? schema.nodes.listItem.create(null, line) : line);
}

/**
 * Writes a chosen wrong as a claim, in place of the field's line: its name,
 * its Code cited to the Section and linked to the forum, its legal test
 * quoted, and a line for how the Defendant meets it. A charge also adds its
 * crime's penalty to the sentence the Draft recommends.
 */
export function writeClaim(state: EditorState, run: FieldRun, wrong: Wrong, code: Pick<LegalCode, "title" | "url">): Transaction {
  const { schema } = state;
  const { paragraph, blockquote } = schema.nodes;
  const $from = state.doc.resolve(run.from);
  const name = schema.text(wrong.name, [run.mark.type.create({ ...run.mark.attrs, empty: false })]);
  const act = schema.text(code.title, [schema.marks.link.create({ href: code.url })]);
  const cited = schema.text(`, ${wrong.label}${wrong.test.length > 0 ? ":" : "."}`);
  const reason = schema.text(CLAIM_REASON, [schema.marks.field.create({ label: CLAIM_REASON, empty: true })]);
  const blocks = [
    paragraph.create($from.parent.attrs, [name, schema.text(", "), act, cited]),
    ...(wrong.test.length > 0 ? [blockquote.create(null, wrong.test.map((line) => paragraph.create(null, schema.text(line))))] : []),
    paragraph.create(null, reason),
  ];
  const tr = state.tr.replaceWith($from.before(), $from.after(), blocks);
  if (run.mark.attrs.key === "charge") writeSentence(tr, wrong);
  const end = tr.mapping.slice(1).map($from.before() + blocks.reduce((size, block) => size + block.nodeSize, 0) - 1, -1);
  return tr.setSelection(TextSelection.create(tr.doc, end - CLAIM_REASON.length, end)).scrollIntoView();
}

const fieldsOf = (state: EditorState, key: CodeField) => fieldRuns(state.doc).filter((run) => run.mark.attrs.key === key);

/** The end of the numbered list holding the Draft's last charge or claim, where another one goes. */
function claimListEnd(state: EditorState, key: CodeField): { pos: number; last: FieldRun } | null {
  const last = fieldsOf(state, key).at(-1);
  if (!last) return null;
  const $from = state.doc.resolve(last.from);
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === "listItem") return { pos: $from.end(depth - 1), last };
  }
  return null;
}

export const hasClaimList = (state: EditorState, key: CodeField) => claimListEnd(state, key) !== null;

/** Goes to a charge or claim still to choose, or starts another after the last one. */
export function addClaim(state: EditorState, key: CodeField): Transaction | null {
  const open = fieldsOf(state, key).find((run) => run.mark.attrs.empty);
  if (open) return state.tr.setSelection(TextSelection.create(state.doc, open.from, open.to)).scrollIntoView();
  const list = claimListEnd(state, key);
  if (!list) return null;
  const { schema } = state;
  const label = String(list.last.mark.attrs.label) || key;
  const field = schema.text(label, [list.last.mark.type.create({ ...list.last.mark.attrs, empty: true })]);
  const tr = state.tr.insert(list.pos, schema.nodes.listItem.create(null, schema.nodes.paragraph.create(null, field)));
  return tr.setSelection(TextSelection.create(tr.doc, list.pos + 2, list.pos + 2 + label.length)).scrollIntoView();
}
