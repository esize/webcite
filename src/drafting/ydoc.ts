import type { JSONContent } from "@tiptap/core";
import { prosemirrorJSONToYXmlFragment, yXmlFragmentToProsemirrorJSON } from "@tiptap/y-tiptap";
import * as Y from "yjs";
import { draftSchema } from "./extensions";

/** The collaboration extension's default field, which holds the Draft's text. */
export const BODY_FIELD = "default";
export const TITLE_FIELD = "title";
export const TITLE_MAX = 200;
/** The document's own attributes, such as a bill's Town, which the text's shared fragment can't hold. */
const ATTRS_FIELD = "attrs";

/** The shared document that editors of a Draft change together, encoded for storing. */
export function encodeDraft(title: string, content: JSONContent): Uint8Array {
  const doc = new Y.Doc();
  prosemirrorJSONToYXmlFragment(draftSchema(), content, doc.getXmlFragment(BODY_FIELD));
  doc.getText(TITLE_FIELD).insert(0, title);
  const attrs = doc.getMap(ATTRS_FIELD);
  for (const [key, value] of Object.entries(content.attrs ?? {})) if (value !== null) attrs.set(key, value);
  const state = Y.encodeStateAsUpdate(doc);
  doc.destroy();
  return state;
}

/** Adds the document's own attributes to the editor's JSON of the text. */
export function withDocAttrs(doc: Y.Doc, content: JSONContent): JSONContent {
  const attrs = doc.getMap(ATTRS_FIELD).toJSON();
  return Object.keys(attrs).length > 0 ? { ...content, attrs: { ...content.attrs, ...attrs } } : content;
}

export function readDraft(doc: Y.Doc): { title: string; content: JSONContent } {
  return {
    title: doc.getText(TITLE_FIELD).toString(),
    content: withDocAttrs(doc, yXmlFragmentToProsemirrorJSON(doc.getXmlFragment(BODY_FIELD))),
  };
}

export function decodeDraft(state: Uint8Array): { title: string; content: JSONContent } {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  const draft = readDraft(doc);
  doc.destroy();
  return draft;
}
