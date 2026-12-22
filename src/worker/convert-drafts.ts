import type { JSONContent } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { eq, isNull } from "drizzle-orm";
import { createDb } from "@/db/client";
import { drafts } from "@/db/schema";
import { draftSchema } from "@/drafting/extensions";
import { upgradeFields } from "@/drafting/fields";
import { syncParties } from "@/drafting/parties";
import { encodeDraft } from "@/drafting/ydoc";
import { describeError, log } from "./log";

/** The Draft as the editor used to open it: fields upgraded, and the Parties list following the caption. */
function opened(saved: JSONContent): JSONContent {
  const content = upgradeFields(saved);
  const state = EditorState.create({ doc: draftSchema().nodeFromJSON(content) });
  return (syncParties(state)?.doc.toJSON() as JSONContent | undefined) ?? content;
}

/**
 * Gives each Draft saved before co-editing its shared document, so the collab
 * server can open it. Runs after migrations on deploy, and does nothing once
 * every Draft has one. To be removed once production has run it.
 */
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const db = createDb(url, { max: 1 });
  try {
    const rows = await db.select({ id: drafts.draftId }).from(drafts).where(isNull(drafts.ydoc));
    let failed = 0;
    for (const { id } of rows) {
      const [draft] = await db.select({ title: drafts.title, content: drafts.content }).from(drafts).where(eq(drafts.draftId, id));
      if (!draft) continue;
      try {
        const content = opened(draft.content as JSONContent);
        await db
          .update(drafts)
          .set({ content, ydoc: Buffer.from(encodeDraft(draft.title, content)) })
          .where(eq(drafts.draftId, id));
      } catch (error) {
        failed += 1;
        log("draft_not_converted", { draftId: id, ...describeError(error) });
      }
    }
    log("drafts_converted", { converted: rows.length - failed, failed });
  } finally {
    await db.$client.end();
  }
}

main().catch((error: unknown) => {
  log("convert_failed", describeError(error));
  process.exitCode = 1;
});
