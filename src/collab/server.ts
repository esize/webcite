import { type Connection, type Document, Server } from "@hocuspocus/server";
import * as Y from "yjs";
import { viewerFromHeaders } from "@/auth/viewer";
import type { Db } from "@/db/client";
import { type PresenceUser, colorOf, safeImage } from "@/drafting/presence";
import { ACCESS_ENDED, storedMessage } from "@/drafting/stored";
import { draftRole, getDraftDoc, storeDraftDoc } from "@/drafting/store";
import { readDraft } from "@/drafting/ydoc";
import { describeError, log } from "@/worker/log";

/** Who is editing, kept with each connection so their access can be checked again. */
type Context = { userId: string; draftId: number; headers: Headers; user: PresenceUser };

const RECHECK_MS = 5 * 60 * 1000;
const ACCESS_CHANNEL = "draft_access";
const DOCUMENT_NAME = /^draft:(\d{1,10})$/;

export const draftDocumentName = (draftId: number) => `draft:${draftId}`;

function draftIdOf(documentName: string): number {
  const id = Number(DOCUMENT_NAME.exec(documentName)?.[1]);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Not a Draft");
  return id;
}

/** The Reader who sent the headers, if they own or edit the Draft. */
async function editorOf(db: Db, headers: Headers, draftId: number): Promise<PresenceUser | null> {
  const viewer = await viewerFromHeaders(headers);
  if (viewer.status !== "reader") return null;
  if (!(await draftRole(db, viewer.userId, draftId))) return null;
  return { id: viewer.userId, name: viewer.name, image: safeImage(viewer.image), color: colorOf(viewer.userId) };
}

/** Closes the connections of anyone who has lost access since they joined. */
async function recheck(db: Db, documents: Iterable<Document>) {
  for (const document of documents) {
    for (const connection of document.getConnections() as Connection<Context>[]) {
      const { headers, draftId, userId } = connection.context;
      const editor = await editorOf(db, headers, draftId).catch(() => null);
      if (editor?.id !== userId) connection.close({ code: 4403, reason: ACCESS_ENDED });
    }
  }
}

export function createCollabServer(db: Db, options: { port: number; address: string; allowedOrigin: string }) {
  // How far each open Draft is stored, sent to editors as they join so they know what's saved.
  const stored = new Map<string, string>();

  const recheckAll = (documents: Iterable<Document>) =>
    recheck(db, documents).catch((error: unknown) => log("collab_recheck_failed", describeError(error)));

  const timer = setInterval(() => void recheckAll(server.hocuspocus.documents.values()), RECHECK_MS);
  timer.unref();

  // The app announces removals and deletions, so those editors are closed at once.
  // Without it, those editors still lose the connection at the next five-minute check.
  const listening = db.$client
    .listen(ACCESS_CHANNEL, (draftId) => {
      const document = server.hocuspocus.documents.get(draftDocumentName(Number(draftId)));
      if (document) void recheckAll([document]);
    })
    .catch((error: unknown) => {
      log("collab_listen_failed", describeError(error));
      return null;
    });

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
      const user = await editorOf(db, requestHeaders, draftId);
      if (!user) throw new Error("No access");
      return { userId: user.id, draftId, headers: requestHeaders, user } satisfies Context;
    },

    // Names and avatars on cursors come from the login, so nobody can show up as someone else.
    async beforeHandleAwareness({ context, states }) {
      if (!context) return;
      for (const state of states.values()) state.user = context.user;
    },

    async onLoadDocument({ documentName }) {
      const draft = await getDraftDoc(db, draftIdOf(documentName));
      if (!draft) throw new Error("No such Draft");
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

    async onDestroy() {
      clearInterval(timer);
      await (await listening)?.unlisten();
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

  return server;
}
