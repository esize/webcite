"use client";

import { HocuspocusProvider, WebSocketStatus } from "@hocuspocus/provider";
import { useEffect, useState } from "react";
import * as Y from "yjs";
import { ACCESS_ENDED, isStored, readStored } from "@/drafting/stored";

export type SyncState = "connecting" | "saved" | "saving" | "offline" | "denied";

/** The collab server, on the site's own address so the login cookie goes with it. Dev runs it on its own port. */
function collabUrl() {
  if (process.env.NEXT_PUBLIC_COLLAB_URL) return process.env.NEXT_PUBLIC_COLLAB_URL;
  return `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/collab`;
}

type Progress = { status: WebSocketStatus; hasLoaded: boolean; isSaved: boolean };

function syncState(provider: HocuspocusProvider, { status, hasLoaded, isSaved }: Progress): SyncState {
  if (status !== WebSocketStatus.Connected) return hasLoaded ? "offline" : "connecting";
  if (!hasLoaded) return "connecting";
  return provider.hasUnsyncedChanges || !isSaved ? "saving" : "saved";
}

/**
 * Connects to a Draft's shared document, which the collab server keeps and
 * saves. Gives the document and its connection once it has loaded, and whether edits made here
 * have reached the server. It's only "saved" once the server has stored them,
 * so other pages, such as the list of Drafts, show them too.
 */
export function useDraftDoc(draftId: number) {
  const [loaded, setLoaded] = useState<{ doc: Y.Doc; provider: HocuspocusProvider } | null>(null);
  const [state, setState] = useState<SyncState>("connecting");
  const [hasUnsynced, setHasUnsynced] = useState(false);

  useEffect(() => {
    const ydoc = new Y.Doc();
    let status = WebSocketStatus.Connecting;
    let hasLoaded = false;
    let isDenied = false;
    let stored = new Map<number, number>();
    const update = () => {
      const progress = { status, hasLoaded, isSaved: isStored(stored, ydoc) };
      setState(isDenied ? "denied" : syncState(provider, progress));
      setHasUnsynced(provider.hasUnsyncedChanges);
    };
    const deny = () => {
      isDenied = true;
      provider.disconnect();
      update();
    };
    const provider = new HocuspocusProvider({
      url: collabUrl(),
      name: `draft:${draftId}`,
      document: ydoc,
      onStatus: (event) => {
        status = event.status;
        update();
      },
      onSynced: ({ state: isSynced }) => {
        if (isSynced && !hasLoaded) {
          hasLoaded = true;
          setLoaded({ doc: ydoc, provider });
        }
        update();
      },
      onUnsyncedChanges: update,
      onStateless: ({ payload }) => {
        stored = readStored(payload) ?? stored;
        update();
      },
      onAuthenticationFailed: deny,
      // The server closes the Draft, leaving the connection open, when an editor is removed or loses access.
      onClose: ({ event }) => {
        if (event.reason === ACCESS_ENDED) deny();
      },
    });
    ydoc.on("update", update);
    return () => {
      ydoc.off("update", update);
      provider.destroy();
      ydoc.destroy();
    };
  }, [draftId]);

  return { doc: loaded?.doc ?? null, provider: loaded?.provider ?? null, state, hasUnsynced };
}
