// Creates a separate local database of made-up forum threads for browser tests.
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { createDb } from "@/db/client";
import { createFileStore } from "@/sync/files";
import type { SyncScope } from "@/sync/scope";
import { runSync } from "@/sync/sync";
import { createXenForoClient } from "@/xenforo/client";
import { API_KEY, createFakeForum, USER_ID } from "../integration/fake-forum";

export const E2E_DATABASE = "webcite_e2e";
const ADMIN_URL = "postgres://webcite:webcite_local@127.0.0.1:54329/postgres";

const scope: SyncScope = {
  forums: new Map([
    [36, "legislation"],
    [141, "court"],
  ]),
  threads: new Map(),
};

function buildForum() {
  const forum = createFakeForum();
  forum.addThread({ id: 1, nodeId: 36, title: "Sample Harbour Act", prefix: "Act of Congress" });
  forum.addPost({
    id: 10,
    threadId: 1,
    message: [
      "[B]PART I[/B]",
      "1 - Short Title",
      "(1) This Act may be cited as the Sample Harbour Act.",
      "2 - Harbour Rules",
      "(1) A boat must not anchor in the harbour overnight.",
      "(a) A boat that anchors overnight pays a fine of 50 coins.",
    ].join("\n"),
  });
  forum.addPost({ id: 11, threadId: 1, message: "[sign]This bill has been signed into law.[/sign]" });
  forum.addPost({
    id: 12,
    threadId: 1,
    message: "2 - Harbour Rules\n(a) A boat pays a fine of [color=rgb(184, 49, 47)]50[/color] [color=rgb(97, 189, 109)]80[/color] coins.",
  });
  forum.addPost({ id: 13, threadId: 1, message: "[sign]Amendment signed.[/sign]" });

  forum.addThread({ id: 2, nodeId: 141, title: "Alpha v. Beta [2031] FCR 7", prefix: "Lawsuit: Adjourned" });
  forum.addPost({ id: 20, threadId: 2, message: "[case]Beta anchored in the harbour overnight.[/case]" });
  forum.addPost({ id: 21, threadId: 2, message: "[verdict]The court finds for Alpha.\nBeta must pay 80 coins.[/verdict]" });
  forum.addThread({ id: 3, nodeId: 141, title: "Gamma v. Delta [2031] FCR 7", prefix: "Lawsuit: Pending" });
  forum.addPost({ id: 30, threadId: 3, message: "[motion]A motion about lighthouse fees.[/motion]" });
  forum.addThread({ id: 4, nodeId: 36, title: "Secret Removed Act", prefix: "Act of Congress" });
  forum.addPost({ id: 40, threadId: 4, message: "1 - Text\n(1) This text was removed." });
  return forum;
}

export async function seed() {
  const admin = postgres(ADMIN_URL, { max: 1 });
  await admin`DROP DATABASE IF EXISTS ${admin(E2E_DATABASE)} WITH (FORCE)`;
  await admin`CREATE DATABASE ${admin(E2E_DATABASE)} TEMPLATE template0`;
  await admin.end();

  const db = createDb(ADMIN_URL.replace(/\/postgres$/, `/${E2E_DATABASE}`), { max: 2 });
  await migrate(db, { migrationsFolder: "./drizzle" });

  const forum = buildForum();
  let time = Date.parse("2031-01-01T00:00:00Z");
  const deps = {
    db,
    client: createXenForoClient({ apiKey: API_KEY, userId: USER_ID, fetch: forum.fetch, sleep: async () => undefined }),
    scope,
    files: createFileStore(await mkdtemp(path.join(tmpdir(), "webcite-e2e-"))),
    attachments: { enabled: false, maxBytes: 0 },
    now: () => new Date((time += 60 * 60 * 1000)),
  };
  await runSync(deps, "full");
  forum.threads.get(4)!.state = "deleted";
  await runSync(deps, "full");
  await db.$client.end();
}

await seed();
