import type { Mark, Node as PmNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { fieldRuns } from "./field-editing";

/** The caption fields a Parties list is built from, in the order parties are listed. */
export const PARTY_KEYS = ["plaintiff", "defendant"] as const;
const DEFAULT_ROLES: Record<string, string> = { plaintiff: "Plaintiff", defendant: "Defendant" };

type Side = { key: string; field: Mark; names: string[]; role: string };

/** Counsel for one side of the caption, written after each of that side's parties. */
export type Counsel = { side: string; name: string; firm: string };

const representedBy = (counsel: Counsel) => `, represented by ${counsel.name}${counsel.firm ? ` of ${counsel.firm}` : ""}`;

function counselOf(list: PmNode): Counsel | null {
  const value: unknown = list.attrs.counsel;
  if (!value || typeof value !== "object") return null;
  const { side, name, firm } = value as Record<string, unknown>;
  return typeof side === "string" && typeof name === "string" && name ? { side, name, firm: typeof firm === "string" ? firm : "" } : null;
}

/** Names in a caption field, one per person: "Texansontop, maks.2023" is two parties. */
export const partyNames = (value: string) =>
  value
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

/** "Plaintiffs" under a name reads as each person's role "Plaintiff". */
function roleBelow(container: PmNode, index: number, key: string): string {
  const text = container.maybeChild(index + 1)?.textContent.trim() ?? "";
  return /^[A-Za-z][A-Za-z ]{2,29}$/.test(text) ? text.replace(/s$/i, "") : DEFAULT_ROLES[key];
}

/** The caption's plaintiff and defendant fields, outside any Parties list. */
function captionSides(doc: PmNode): Side[] {
  const sides = new Map<string, Side>();
  const visit = (container: PmNode) => {
    container.forEach((child, _offset, index) => {
      if (child.type.name === "orderedList" && child.attrs.parties) return;
      if (!child.isTextblock) {
        visit(child);
        return;
      }
      for (const run of fieldRuns(child)) {
        const key = String(run.mark.attrs.key);
        if (!DEFAULT_ROLES[key] || sides.has(key)) continue;
        const names = run.mark.attrs.empty ? [] : partyNames(run.text);
        sides.set(key, { key, field: run.mark, names, role: roleBelow(container, index, key) });
      }
    });
  };
  visit(doc);
  return PARTY_KEYS.flatMap((key) => sides.get(key) ?? []);
}

function findPartiesList(doc: PmNode): { pos: number; node: PmNode } | null {
  let found: { pos: number; node: PmNode } | null = null;
  doc.descendants((node, pos) => {
    if (found) return false;
    if (node.type.name === "orderedList" && node.attrs.parties) found = { pos, node };
    return !found;
  });
  return found;
}

/**
 * Rebuilds a Parties list's lines from the caption, one per person, such as
 * "1. Eta (Plaintiff)". A side with no name yet gets its caption's field to
 * fill in. Lines the Reader added stay after them. Returns null when the list
 * already matches the caption.
 */
export function syncParties(state: EditorState): Transaction | null {
  const list = findPartiesList(state.doc);
  if (!list) return null;
  const sides = captionSides(state.doc);
  if (sides.length === 0) return null;
  const counsel = counselOf(list.node);
  const source = JSON.stringify([sides.map((side) => [side.key, side.names, side.role]), counsel]);
  if (list.node.attrs.partiesSource === source) return null;

  const { schema } = state;
  const line = (key: string, content: PmNode[]) =>
    schema.nodes.listItem.create(null, schema.nodes.paragraph.create({ party: key }, content));
  const generated = sides.flatMap((side) => {
    const after = `(${side.role})${counsel?.side === side.key ? representedBy(counsel) : ""}`;
    return side.names.length > 0
      ? side.names.map((name) => line(side.key, [schema.text(`${name} ${after}`)]))
      : [line(side.key, [schema.text(String(side.field.attrs.label) || side.key, [side.field.type.create({ ...side.field.attrs, empty: true })]), schema.text(` ${after}`)])];
  });
  const added: PmNode[] = [];
  list.node.forEach((item) => {
    if (!item.firstChild?.attrs.party) added.push(item);
  });
  const rebuilt = list.node.type.create({ ...list.node.attrs, partiesSource: source }, [...generated, ...added]);
  return state.tr.replaceWith(list.pos, list.pos + list.node.nodeSize, rebuilt);
}

/** Adds a party the Reader names, such as a witness, after the others in the Parties list. */
export function addParty(state: EditorState, name: string, role: string): Transaction | null {
  const list = findPartiesList(state.doc);
  if (!list) return null;
  const { schema } = state;
  const text = role ? `${name} (${role})` : name;
  const item = schema.nodes.listItem.create(null, schema.nodes.paragraph.create(null, schema.text(text)));
  return state.tr.insert(list.pos + list.node.nodeSize - 1, item);
}

export const hasPartiesList = (doc: PmNode) => findPartiesList(doc) !== null;

/** The caption's sides, for choosing which one the Reader represents. */
export function captionParties(doc: PmNode): { key: string; label: string }[] {
  return captionSides(doc).map((side) => ({
    key: side.key,
    label: side.names.length > 0 ? `${side.names.join(", ")} (${side.role})` : side.role,
  }));
}

/** Records the Reader as counsel for one side; the Parties list then says who they represent. */
export function setCounsel(state: EditorState, counsel: Counsel): Transaction | null {
  const list = findPartiesList(state.doc);
  return list ? state.tr.setNodeMarkup(list.pos, undefined, { ...list.node.attrs, counsel }) : null;
}
