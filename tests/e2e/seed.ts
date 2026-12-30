// Creates a separate local database of made-up forum threads for browser tests.
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { createDb } from "@/db/client";
import { authAccounts, authSessions, authUsers, memberAccess } from "@/db/schema";
import { CODE_THREADS } from "@/drafting/codes";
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
    [2060, "court"],
    [2003, "legislation"],
    [37, "archive"],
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
      "(1) This Act may be cited as the Sample Harbour Act, or the SHA.",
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
  forum.addPost({
    id: 20,
    threadId: 2,
    message: '[case]Beta anchored in the harbour overnight, as shown in P-001.\n[SPOILER="P-001: Harbour log"]Moored at the pier at 2am.[/SPOILER][/case]',
  });
  forum.addPost({ id: 21, threadId: 2, message: "[verdict]The court finds for Alpha.\nBeta must pay 80 coins.[/verdict]" });
  forum.addThread({ id: 3, nodeId: 141, title: "Gamma v. Delta [2031] FCR 7", prefix: "Lawsuit: Pending" });
  forum.addPost({ id: 30, threadId: 3, message: "[motion]A motion about lighthouse fees.[/motion]" });
  forum.addThread({ id: 5, nodeId: 141, title: "Eta v. Theta [2031] FCR 11", prefix: "Lawsuit: Pending" });
  forum.addPost({ id: 50, threadId: 5, message: "CIVIL ACTION\nEta\nPlaintiff\nv.\nTheta\nDefendant\nII. FACTS\n1. Theta blocked the sample pier.\n2. The pier stayed closed for a week.\nIII. CLAIMS FOR RELIEF\n1. Theta broke the [URL='https://www.democracycraft.net/threads/sample-harbour-act.1/']Sample Harbour Act[/URL] § 2(1)(a).\nIV. PRAYER FOR RELIEF\n1. $50 in damages" });
  forum.addPost({ id: 51, threadId: 5, message: "[motion]MOTION TO DISMISS\nThe pier claim is frivolous.[/motion]" });
  forum.addPost({ id: 52, threadId: 5, message: '[QUOTE="Author, post: 51, member: 1"]MOTION TO DISMISS[/QUOTE]\nRESPONSE TO MOTION TO DISMISS\nThe pier was blocked.' });
  forum.addPost({ id: 53, threadId: 5, message: "Denied." });
  forum.addPost({
    id: 54,
    threadId: 5,
    message: "EVIDENCE\nP-001: [URL='https://example.test/pier.png']Photo of the sample pier[/URL]\nThis follows [2031] FCR 7.\n[attach]900[/attach]\n[img]https://example.test/pier.png[/img]",
    attachments: [{ id: 900, filename: "Sample pier lease.pdf", data: "%PDF-1.4 sample" }],
  });
  forum.addThread({ id: 6, nodeId: 2060, title: "In re [2031] FCR 11 | [2031] SCR 1", prefix: "Appeal: Pending" });
  forum.addPost({
    id: 60,
    threadId: 6,
    message: "Username: Author\nWhat Case are you Appealing?: [2031] FCR 11\nLink to the Original Case: [URL='https://www.democracycraft.net/threads/eta-v-theta.5/']Eta v. Theta[/URL]\nBasis for Appeal: The sample pier was public.",
  });
  forum.addThread({ id: 7, nodeId: 36, title: "Sample Pier Act", prefix: "Act of Congress" });
  forum.addPost({
    id: 70,
    threadId: 7,
    message: "1 - Piers\n(1) Piers follow the [URL='https://www.democracycraft.net/threads/sample-harbour-act.1/']Sample Harbour Act[/URL].",
  });
  forum.addPost({ id: 71, threadId: 7, message: "A comment linking the [URL='https://www.democracycraft.net/threads/sample-harbour-act.1/']Act[/URL] is not a citation." });
  forum.addThread({ id: 8, nodeId: 2003, title: "Sample Harbour Fees Amendment Act", prefix: "Act of Congress" });
  forum.addPost({
    id: 80,
    threadId: 8,
    message: "1 - Amendment\n(1) The [URL='https://www.democracycraft.net/threads/sample-harbour-act.1/']Sample Harbour Act[/URL] § 2 is amended to raise the fine.",
  });
  forum.addThread({ id: 9, nodeId: 37, title: "Sample Lighthouse Act", prefix: "Repealed" });
  forum.addPost({ id: 90, threadId: 9, message: "1 - Lighthouses\n(1) Every harbour must keep a lighthouse lit." });
  forum.addThread({ id: 4, nodeId: 36, title: "Secret Removed Act", prefix: "Act of Congress" });
  forum.addPost({ id: 40, threadId: 4, message: "1 - Text\n(1) This text was removed." });  // The thread charges are chosen from, with made-up crimes.
  forum.addThread({ id: CODE_THREADS.charge, nodeId: 36, title: "Sample Criminal Code Act", prefix: "Act of Congress" });
  forum.addPost({
    id: 4169,
    threadId: CODE_THREADS.charge,
    message: [
      "[B]PART I: INTERPRETATION[/B]",
      "1 - Purpose",
      "(1) This Code lists every made-up crime.",
      "[B]PART II: MARKET OFFENCES[/B]",
      "[B]1 - Kite Flying[/B]",
      "Offence Type: Summary",
      "Penalty: Up to 2 Penalty Units",
      "A person commits an offence if the person:",
      "(a) flies a kite in the market square.",
      "Relevant Law:",
      "[HR][/HR]",
      "[B]2 - Bell Ringing[/B]",
      "Offence Type: Indictable",
      "Penalty: Up to 9 Penalty Units; Up to 5 minutes imprisonment",
      "A person commits an offence if the person:",
      "(a) rings the market bell at night; or",
      "(b) hides the bell.",
      "This offence shall not occur where:",
      "(c) the town crier asked for it.",
      "Relevant Law:",
    ].join("\n"),
  });
  // The thread a civil action's claims are chosen from, with made-up violations.
  forum.addThread({ id: CODE_THREADS.claim, nodeId: 36, title: "Sample Civil Code Act", prefix: "Act of Congress" });
  forum.addPost({
    id: 3410,
    threadId: CODE_THREADS.claim,
    message: [
      "[HEADING=1]PART I — PRELIMINARIES[/HEADING]",
      "[B]1. Purpose[/B]",
      "(1) This Code lists every made-up violation.",
      "[HEADING=1]PART II — MARKET TORTS[/HEADING]",
      "[B]1. Stall Crowding[/B]",
      "Violation Type: Negligent",
      "Remedy: Up to 3 Civil Penalty Units; Restitution",
      "A person commits a violation if the person:",
      "(a) sets up a stall across another's.",
      "This violation shall not occur where:",
      "(b) the market warden allowed it.",
      "Relevant Law:",
      "[HR][/HR]",
      "[B]2. Awning Tearing[/B]",
      "Violation Type: Intentional",
      "Remedy: No Fixed Remedy",
      "A person commits a violation if the person:",
      "(a) tears a stallholder's awning.",
      "Relevant Law:",
    ].join("\n"),
  });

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
  await seedPeople(db);
  await db.$client.end();
}

/** Test people. Their role checks are dated in the future, so Discord is never called. */
export const PEOPLE = {
  reader: { discordId: "9001", isAdmin: false, mfaEnabled: false, isReader: true },
  admin: { discordId: "9002", isAdmin: true, mfaEnabled: true, isReader: true },
  former: { discordId: "9003", isAdmin: false, mfaEnabled: false, isReader: false },
  /** An admin without two-factor login, who can read but not change anything. */
  admin_no_mfa: { discordId: "9005", isAdmin: true, mfaEnabled: false, isReader: true },
  /** Signs out during a test, which ends this person's sessions. */
  leaver: { discordId: "9004", isAdmin: false, mfaEnabled: false, isReader: true },
} as const;

async function seedPeople(db: ReturnType<typeof createDb>) {
  const now = new Date();
  const later = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const tokens: Record<string, string> = {};
  for (const [name, person] of Object.entries(PEOPLE)) {
    const userId = `user-${name}`;
    const token = randomBytes(24).toString("hex");
    tokens[name] = token;
    await db.insert(authUsers).values({
      id: userId,
      name: `Test ${name}`,
      email: `${person.discordId}@discord-users.invalid`,
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(authAccounts).values({
      id: `account-${name}`,
      accountId: person.discordId,
      providerId: "discord",
      userId,
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(authSessions).values({ id: `session-${name}`, userId, token, expiresAt: later, createdAt: now, updatedAt: now });
    await db.insert(memberAccess).values({
      discordId: person.discordId,
      isReader: person.isReader,
      isAdmin: person.isAdmin,
      mfaEnabled: person.mfaEnabled,
      checkedAt: later,
    });
  }
  await writeFile(".next-e2e-sessions.json", JSON.stringify(tokens));
}

await seed();
