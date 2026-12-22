import { type Connection, type Document, Server } from "@hocuspocus/server";
import * as Y from "yjs";
import { viewerFromHeaders } from "@/auth/viewer";
import type { Db } from "@/db/client";
import { storedMessage } from "@/drafting/stored";
import { getDraftDoc, storeDraftDoc } from "@/drafting/store";
import { readDraft } from "@/drafting/ydoc";
import { describeError, log } from "@/worker/log";

/** Who is editing, kept with each connection so their access can be checked again. */
type Context = { userId: string; draftId: number; headers: Headers };

const RECHECK_MS = 5 * 60 * 1000;
const DOCUMENT_NAME = /^draft:(\d{1,10})$/;

export const draftDocumentName = (draftId: number) => `draft:${draftId}`;

function draftIdOf(documentName: string): number {
  const id = Number(DOCUMENT_NAME.exec(documentName)?.[1]);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Not a Draft");
  return id;
}

/** The Reader who sent the headers, if they may edit the Draft. */
async function editorOf(db: Db, headers: Headers, draftId: number): Promise<string | null> {
  const viewer = await viewerFromHeaders(headers);
  if (viewer.status !== "reader") return null;
  const draft = await getDraftDoc(db, draftId);
  return draft?.userId === viewer.userId ? viewer.userId : null;
}

/** Closes the connections of anyone who has lost access since they joined. */
async function recheck(db: Db, documents: Iterable<Document>) {
  for (const document of documents) {
    for (const connection of document.getConnections() as Connection<Context>[]) {
      const { headers, draftId, userId } = connection.context;
      const editor = await editorOf(db, headers, draftId).catch(() => null);
      if (editor !== userId) connection.close();
    }
  }
}

export function createCollabServer(db: Db, options: { port: number; address: string; allowedOrigin: string }) {
  // How far each open Draft is stored, sent to editors as they join so they know what's saved.
  const stored = new Map<string, string>();

  const server = new Server<Context>({
    port: options.port,
    address: options.address,
    quiet: true,
    // Saves about two seconds after editing stops, and at least every ten seconds while it goes on.
    debounce: 2_000,
    maxDebounce: 10_000,
    websocketOptions: { maxPayload: 2 * 1024 * 1024 },

    async onAuthenticate({ documentName, requestHeaders }) {
      // A page on another site can't open a Reader's Drafts with their login cookie.
      if (requestHeaders.get("origin") !== options.allowedOrigin) throw new Error("Wrong origin");
      const draftId = draftIdOf(documentName);
      const userId = await editorOf(db, requestHeaders, draftId);
      if (!userId) throw new Error("No access");
      return { userId, draftId, headers: requestHeaders } satisfies Context;
    },

    async onLoadDocument({ documentName }) {
      const draft = await getDraftDoc(db, draftIdOf(documentName));
      if (!draft?.ydoc) throw new Error("Draft has no shared document");
      return new Uint8Array(draft.ydoc);
    },

    async afterLoadDocument({ documentName, document }) {
      stored.set(documentName, storedMessage(document));
    },

    async connected({ documentName, connection }) {
      const message = stored.get(documentName);
      if (message) connection.sendStateless(message);
    },

    async afterUnloadDocument({ documentName }) {
      stored.delete(documentName);
    },

    async onStoreDocument({ documentName, document }) {
      const draftId = draftIdOf(documentName);
      // Taken together, before waiting, so the message says exactly what was stored.
      const state = Y.encodeStateAsUpdate(document);
      const message = storedMessage(document);
      try {
        const isStored = await storeDraftDoc(db, draftId, state, readDraft(document));
        if (!isStored) {
          log("draft_not_stored", { draftId, reason: "invalid" });
          return;
        }
        stored.set(documentName, message);
        document.broadcastStateless(message);
      } catch (error) {
        log("draft_not_stored", { draftId, ...describeError(error) });
        throw error;
      }
    },
  });

  const timer = setInterval(() => {
    void recheck(db, server.hocuspocus.documents.values()).catch((error: unknown) => log("collab_recheck_failed", describeError(error)));
  }, RECHECK_MS);
  timer.unref();

  return server;
}
