import * as Y from "yjs";

/**
 * What the collab server tells editors after storing a Draft: how far it got
 * in each editor's changes. An editor's changes are saved once it covers them.
 */
export const storedMessage = (doc: Y.Doc) => JSON.stringify({ stored: [...Y.decodeStateVector(Y.encodeStateVector(doc))] });

/** The stored point from a collab server message, or null for any other message. */
export function readStored(payload: string): Map<number, number> | null {
  try {
    const { stored } = JSON.parse(payload) as { stored?: unknown };
    if (!Array.isArray(stored)) return null;
    return new Map(stored.filter((entry): entry is [number, number] => Array.isArray(entry) && entry.length === 2 && entry.every(Number.isInteger)));
  } catch {
    return null;
  }
}

/** Whether every change made in this document has been stored. */
export const isStored = (stored: Map<number, number>, doc: Y.Doc) => (stored.get(doc.clientID) ?? 0) >= Y.getState(doc.store, doc.clientID);

/** Why the collab server closed an editor's connection: they can no longer open the Draft. */
export const ACCESS_ENDED = "Access ended";
