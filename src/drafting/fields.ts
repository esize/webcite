import type { JSONContent } from "@tiptap/core";
import { type FieldKey, fieldChoices } from "./extensions";

export type FieldValues = Partial<Record<FieldKey, string>>;

const DATE_KEYS = new Set(["day", "month", "year"]);

function mapFields(node: JSONContent, change: (attrs: Record<string, unknown>) => Record<string, unknown>): JSONContent {
  if (node.type === "field") return { ...node, attrs: change(node.attrs ?? {}) };
  if (!node.content) return node;
  return { ...node, content: node.content.map((child) => mapFields(child, change)) };
}

/**
 * Fills a new Draft's fields from the Case and the Reader. A field marked to
 * fall back to the Reader, such as a complaint's plaintiff, gets their Name
 * for filings when the Case gives no value.
 */
export function fillFields(doc: JSONContent, values: FieldValues): JSONContent {
  return mapFields(doc, (attrs) => {
    if (attrs.value) return attrs;
    const key = attrs.key as FieldKey;
    const value = values[key] || (attrs.fallback === "filer" ? values.filer : "") || "";
    return { ...attrs, value };
  });
}

/** Whether a field still needs filling in. Dates fill themselves when copied. */
export const needsFilling = (attrs: Record<string, unknown> | undefined) =>
  !attrs?.value && !DATE_KEYS.has(String(attrs?.key));

/** Whether a paragraph is an empty placeholder, such as "(Explain what happened.)" in a numbered list. */
export const isEmptyPlaceholder = (node: JSONContent) =>
  node.type === "paragraph" && typeof node.attrs?.placeholder === "string" && !(node.content ?? []).length;

/**
 * A Draft's numbered-list lines that are only a free-text field become
 * placeholders the Reader types over, instead of fields that open a popover.
 */
export function listPlaceholders(node: JSONContent, inListItem = false): JSONContent {
  if (inListItem && node.type === "paragraph" && node.content?.length === 1) {
    const [field] = node.content;
    if (field.type === "field" && !field.attrs?.value && fieldChoices(field.attrs ?? {}).length === 0) {
      return { type: "paragraph", attrs: { ...node.attrs, placeholder: String(field.attrs?.label ?? "") } };
    }
  }
  if (!node.content) return node;
  return { ...node, content: node.content.map((child) => listPlaceholders(child, node.type === "listItem")) };
}

/** Labels of fields and placeholders still to fill in. */
export function emptyFields(doc: JSONContent): string[] {
  const labels: string[] = [];
  const visit = (node: JSONContent) => {
    if (node.type === "field" && needsFilling(node.attrs)) {
      labels.push(String(node.attrs?.label ?? ""));
    }
    if (isEmptyPlaceholder(node)) labels.push(String(node.attrs?.placeholder));
    node.content?.forEach(visit);
  };
  visit(doc);
  return labels;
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
    const plea = { type: "field", attrs: { key: "text", label: "plea", value: "", options: PLEAS } };
    return { ...node, content: lists.charges.map((charge) => paragraph([{ type: "text", text: `${charge} - ` }, plea])) };
  }
  return node.content ? { ...node, content: node.content.map((child) => fillCaseLists(child, lists)) } : node;
}
