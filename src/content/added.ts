/** An Added Document as the rest of WebCite reads it. */
export type AddedDocument = {
  threadId: number;
  /** The forum it must stay in, once the worker has read it. */
  nodeId: number | null;
  town: string | null;
  forum: number | null;
  label: string | null;
};

export const COURT_GUIDE_LABEL = "Court Guide";
/** The label that makes a Town document an Act of Council, with numbered sections. */
export const ACT_OF_COUNCIL_LABEL = "Act of Council";

// Kept on globalThis so every copy of this module in the server process sees the same list.
const store = globalThis as typeof globalThis & { webciteAddedDocuments?: ReadonlyMap<number, AddedDocument> };

/** Replaces the Added Documents this process knows about. */
export function setAddedDocuments(documents: readonly AddedDocument[]) {
  store.webciteAddedDocuments = new Map(documents.map((document) => [document.threadId, document]));
}

export const addedDocuments = (): AddedDocument[] => [...(store.webciteAddedDocuments?.values() ?? [])];

export const addedDocument = (threadId: number): AddedDocument | null => store.webciteAddedDocuments?.get(threadId) ?? null;

/** The forum a thread counts as posted in: the one an Admin listed it in, or its own. */
export function listedNode(thread: { threadId: number; nodeId: number }): number {
  return addedDocument(thread.threadId)?.forum ?? thread.nodeId;
}
