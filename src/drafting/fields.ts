import type { JSONContent } from "@tiptap/core";
import { DEFAULT_LABELS, type FieldKey } from "./extensions";
import { needsFilling } from "./field-editing";

export type FieldValues = Partial<Record<FieldKey, string>>;

type FieldAttrs = { key: string; label: string; empty: boolean; options: string[] | null; fallback: string | null; caps: boolean };

/** An empty field showing its label, as a template has it. */
export function emptyField(key: FieldKey, label: string, attrs: Partial<FieldAttrs> = {}): JSONContent {
  return {
    type: "text",
    text: label,
    marks: [{ type: "field", attrs: { key, label, empty: true, options: null, fallback: null, caps: false, ...attrs } }],
  };
}

export const fieldOf = (node: JSONContent) => node.marks?.find((mark) => mark.type === "field")?.attrs;

/**
 * Groups a block's inline content into fields and other nodes. Formatting
 * part of a field splits it into several text nodes with the same field.
 */
function runs(content: JSONContent[]): JSONContent[][] {
  const grouped: JSONContent[][] = [];
  let last: string | null = null;
  for (const node of content) {
    const attrs = fieldOf(node);
    const id = attrs ? JSON.stringify(attrs) : null;
    if (id !== null && id === last) grouped.at(-1)!.push(node);
    else grouped.push([node]);
    last = id;
  }
  return grouped;
}

function mapContent(node: JSONContent, change: (content: JSONContent[]) => JSONContent[]): JSONContent {
  if (!node.content) return node;
  const content = node.content.map((child) => mapContent(child, change));
  return { ...node, content: change(content) };
}

/**
 * Fills a new Draft's fields from the Case and the Reader. A field marked to
 * fall back to the Reader, such as a complaint's plaintiff, gets their Name
 * for filings when the Case gives no value.
 */
export function fillFields(doc: JSONContent, values: FieldValues): JSONContent {
  return mapContent(doc, (content) =>
    runs(content).flatMap((run) => {
      const attrs = fieldOf(run[0]);
      if (!attrs?.empty) return run;
      const value = values[attrs.key as FieldKey] || (attrs.fallback === "filer" ? values.filer : "");
      if (!value) return run;
      const marks = (run[0].marks ?? []).map((mark) => (mark.type === "field" ? { ...mark, attrs: { ...attrs, empty: false } } : mark));
      return [{ ...run[0], text: value, marks }];
    }),
  );
}

/** Labels of fields still to fill in. */
export function emptyFields(doc: JSONContent): string[] {
  const labels: string[] = [];
  const visit = (node: JSONContent) => {
    if (!node.content) return;
    for (const run of runs(node.content)) {
      const attrs = fieldOf(run[0]);
      if (needsFilling(attrs)) labels.push(String(attrs?.label ?? ""));
    }
    node.content.forEach(visit);
  };
  visit(doc);
  return labels;
}

/** A field node from before fields were marked text, and its value or label as text. */
function upgradeField(node: JSONContent): JSONContent {
  const attrs = node.attrs ?? {};
  const key = String(attrs.key ?? "text");
  const label = String(attrs.label ?? "");
  const value = String(attrs.value ?? "");
  const field = { key, label, empty: !value, options: attrs.options ?? null, fallback: attrs.fallback ?? null, caps: false };
  const text = value || label || DEFAULT_LABELS[key as FieldKey] || "text";
  return { type: "text", text, marks: [...(node.marks ?? []), { type: "field", attrs: field }] };
}

/**
 * Brings content saved before fields were marked text up to date: field
 * nodes become marked text, and an empty line's placeholder an empty field.
 */
export function upgradeFields(node: JSONContent): JSONContent {
  if (node.type === "field") return upgradeField(node);
  if (node.type === "paragraph" && node.attrs && "placeholder" in node.attrs) {
    const { placeholder, ...attrs } = node.attrs;
    const content = node.content?.length
      ? node.content.map(upgradeFields)
      : typeof placeholder === "string" && placeholder
        ? [emptyField("text", placeholder)]
        : undefined;
    return { ...node, attrs, ...(content && { content }) };
  }
  return node.content ? { ...node, content: node.content.map(upgradeFields) } : node;
}

/** The charge, claim and sentence lines of the Criminal and Civil Action templates, as the forum's Templates guide words them. */
const CLAIM_LABELS: Record<string, FieldKey> = {
  "The law(s) the defendant is accused of violating and why": "charge",
  "Why these facts give rise to a claim. Explain which laws were broken if any.": "claim",
  "The sentencing that you advise the court issues": "sentence",
};

/** Makes a charge, claim or sentence line saved as text to fill in, before they were fields of their own, a field of its kind. */
export function upgradeClaimFields(node: JSONContent): JSONContent {
  const marks = node.marks?.map((mark) => {
    const key = mark.type === "field" && mark.attrs?.key === "text" ? CLAIM_LABELS[String(mark.attrs.label)] : undefined;
    return key ? { ...mark, attrs: { ...mark.attrs, key } } : mark;
  });
  return { ...node, ...(marks && { marks }), ...(node.content && { content: node.content.map(upgradeClaimFields) }) };
}

export const PLEAS = ["Guilty", "Not Guilty", "No Contest"];

export type CaseLists = { facts: string[]; charges: string[] };

const paragraph = (content: JSONContent[]): JSONContent => ({ type: "listItem", content: [{ type: "paragraph", content }] });

/**
 * Fills a new Draft's Case lists: an Answer gets one paragraph per fact in
 * the complaint, to admit or deny, and a Plea one line per charge with the
 * plea to choose. Lists stay as the template wrote them when the Case has none.
 */
export function fillCaseLists(node: JSONContent, lists: CaseLists): JSONContent {
  if (node.type === "orderedList" && node.attrs?.fill === "facts" && lists.facts.length > 0) {
    return { ...node, content: lists.facts.map((fact) => paragraph([{ type: "text", text: fact }])) };
  }
  if (node.type === "orderedList" && node.attrs?.fill === "charges" && lists.charges.length > 0) {
    const plea = emptyField("text", "plea", { options: PLEAS });
    return { ...node, content: lists.charges.map((charge) => paragraph([{ type: "text", text: `${charge} - ` }, plea])) };
  }
  return node.content ? { ...node, content: node.content.map((child) => fillCaseLists(child, lists)) } : node;
}
