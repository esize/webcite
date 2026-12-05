import { createDb } from "@/db/client";
import { createOrganizations } from "@/sync/organizations";
import { describeError, log } from "./log";

/** Makes organization Persons from unlinked Case names. Safe to run again: names already linked are skipped. */
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const db = createDb(url, { max: 2 });
  try {
    const created = await createOrganizations(db);
    log("organizations_created", { count: created.length, names: created.join("; ") });
  } finally {
    await db.$client.end();
  }
}

main().catch((error: unknown) => {
  log("organizations_failed", describeError(error));
  process.exitCode = 1;
});
