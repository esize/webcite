import { HocuspocusProvider } from "@hocuspocus/provider";
import type { Server } from "@hocuspocus/server";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import type { Viewer } from "@/auth/viewer";
import { createCollabServer } from "@/collab/server";
import { authUsers } from "@/db/schema";
import * as drafts from "@/drafting/store";
import { isStored, readStored } from "@/drafting/stored";
import { BODY_FIELD, readDraft, TITLE_FIELD } from "@/drafting/ydoc";
import { createTestDatabase } from "./database";

const ORIGIN = "http://127.0.0.1:3000";
const NOW = new Date("2030-06-01T00:00:00Z");

// Each test Reader signs in with a cookie of their own name.
vi.mock("@/auth/viewer", () => ({
  viewerFromHeaders: async (headers: Headers): Promise<Viewer> => {
    const userId = headers.get("cookie");
    if (userId !== "alice" && userId !== "bob") return { status: "signed_out" };
    return { status: "reader", userId, discordId: userId, name: userId, image: null, isAdmin: false, canEdit: false };
  },
}));

/** Node's WebSocket can send the headers a browser would: the login cookie and the page's origin. */
const socketWith = (headers: Record<string, string>) =>
  class extends WebSocket {
    constructor(url: string | URL) {
      super(url, { headers } as unknown as string[]);
    }
  };

const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }] };

describe("the collab server", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let server: Server;
  let draftId: number;
  const providers: HocuspocusProvider[] = [];

  /** Opens the Draft as a browser would, and says whether it loaded or was refused. */
  function connect(cookie: string, { origin = ORIGIN, id = draftId } = {}) {
    const doc = new Y.Doc();
    let provider: HocuspocusProvider | undefined;
    let stored = new Map<number, number>();
    const result = new Promise<"loaded" | "refused">((resolve) => {
      provider = new HocuspocusProvider({
        url: `ws://127.0.0.1:${server.address.port}`,
        name: `draft:${id}`,
        document: doc,
        WebSocketPolyfill: socketWith({ cookie, origin }),
        onSynced: () => resolve("loaded"),
        onStateless: ({ payload }) => {
          stored = readStored(payload) ?? stored;
        },
        onAuthenticationFailed: () => resolve("refused"),
      });
      providers.push(provider);
    });
    /** Whether the server has every edit made here. */
    const isSent = () => provider?.hasUnsyncedChanges === false;
    /** Whether the server says it stored every edit made here. */
    const isSaved = () => isStored(stored, doc);
    return { doc, result, isSent, isSaved };
  }

  const until = async (check: () => boolean | Promise<boolean>) => {
    for (let tries = 0; tries < 300; tries += 1) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("Timed out");
  };

  beforeAll(async () => {
    database = await createTestDatabase();
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    for (const id of ["alice", "bob"]) {
      await database.db.insert(authUsers).values({ id, name: id, email: `${id}@invalid`, createdAt: NOW, updatedAt: NOW });
    }
    draftId = await drafts.createDraft(database.db, "alice", "Motion", content);
    server = createCollabServer(database.db, { port: 0, address: "127.0.0.1", allowedOrigin: ORIGIN });
    await server.listen();
  });

  afterAll(async () => {
    for (const provider of providers) provider.destroy();
    await server?.destroy();
    await database?.drop();
  });

  it("opens a Draft for its owner, and shares each edit with their other tabs", async () => {
    const first = connect("alice");
    const second = connect("alice");
    expect(await first.result).toBe("loaded");
    expect(await second.result).toBe("loaded");
    expect(readDraft(first.doc)).toMatchObject({ title: "Motion", content });

    first.doc.getText(TITLE_FIELD).insert(6, " to dismiss");
    await until(() => second.doc.getText(TITLE_FIELD).toString() === "Motion to dismiss");
  });

  it("stores the shared document with the title and JSON read from it", async () => {
    const tab = connect("alice");
    await tab.result;
    tab.doc.getText(TITLE_FIELD).delete(0, tab.doc.getText(TITLE_FIELD).length);
    tab.doc.getText(TITLE_FIELD).insert(0, "Stored");
    expect(tab.isSaved()).toBe(false);
    await until(tab.isSaved);
    expect((await drafts.getDraft(database.db, "alice", draftId))?.title).toBe("Stored");
  });

  it("keeps the last good version when the text is something the editor can't open", async () => {
    const tab = connect("alice");
    await tab.result;
    await until(async () => (await drafts.getDraft(database.db, "alice", draftId))?.title === "Stored");
    tab.doc.transact(() => {
      tab.doc.getXmlFragment(BODY_FIELD).insert(0, [new Y.XmlElement("script")]);
      tab.doc.getText(TITLE_FIELD).insert(0, "Broken ");
    });
    const stored = vi.spyOn(drafts, "storeDraftDoc");
    await until(tab.isSent);
    server.hocuspocus.flushPendingStores();
    await until(() => stored.mock.results.length > 0);
    expect(await stored.mock.results[0].value).toBe(false);
    stored.mockRestore();
    expect(await drafts.getDraft(database.db, "alice", draftId)).toMatchObject({ title: "Stored", content });
  });

  it("refuses other Readers, people signed out, other sites and other documents", async () => {
    expect(await connect("bob").result).toBe("refused");
    expect(await connect("").result).toBe("refused");
    expect(await connect("alice", { origin: "https://elsewhere.test" }).result).toBe("refused");
    expect(await connect("alice", { id: draftId + 1 }).result).toBe("refused");
  });
});
