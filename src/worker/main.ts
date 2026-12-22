import { setTimeout as delay } from "node:timers/promises";
import { createDb } from "@/db/client";
import { createFileStore } from "@/sync/files";
import { loadAddedDocuments, pinAddedDocuments } from "@/content/added-documents";
import { APPROVED_SCOPE, withAddedDocuments } from "@/sync/scope";
import { runSync, type SyncKind, type SyncResult } from "@/sync/sync";
import { createXenForoClient } from "@/xenforo/client";
import { readConfig } from "./config";
import { runDeployTasks } from "./deploy-tasks";
import { describeError, log } from "./log";
import {
  afterRun,
  FULL_SLICE_MS,
  initialSchedule,
  nextKind,
} from "./schedule";

/** Sends a short alert with no forum content. Failures are ignored. */
async function sendAlert(url: string, text: string) {
  try {
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: text, allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    log("alert_failed");
  }
}

const USAGE = "Usage: pnpm sync recent | full | thread <id...> | watch";
const CHECK_EVERY_MS = 30_000;
const PROGRESS_EVERY_MS = 5 * 60_000;

function parseThreadIds(values: string[]) {
  const ids = values.map(Number);
  const isValid = ids.length > 0 && ids.every((id) => Number.isInteger(id) && id > 0);
  if (!isValid) throw new Error(USAGE);
  return ids;
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!["full", "recent", "thread", "watch"].includes(command)) {
    throw new Error(USAGE);
  }
  const threadIds = command === "thread" ? parseThreadIds(args) : [];

  const config = readConfig(process.env);
  const db = createDb(config.DATABASE_URL, { max: 4 });
  const client = createXenForoClient({
    apiKey: config.XENFORO_API_KEY,
    userId: config.XENFORO_USER_ID,
    maxRequests: config.SYNC_MAX_REQUESTS,
  });

  const stop = new AbortController();
  process.once("SIGINT", () => stop.abort());
  process.once("SIGTERM", () => stop.abort());

  log("worker_started", {
    command,
    alerts: Boolean(config.ALERT_WEBHOOK_URL),
  });

  async function run(kind: SyncKind, pauseAt = Infinity): Promise<SyncResult> {
    const requestsBefore = client.requestCount;
    const startedAt = Date.now();
    log("sync_started", { kind });
    const progress = setInterval(() => {
      log("sync_progress", {
        kind,
        minutes: Math.round((Date.now() - startedAt) / 60_000),
        requests: client.requestCount - requestsBefore,
      });
    }, PROGRESS_EVERY_MS);
    try {
      return await runAndReport(kind, pauseAt, requestsBefore);
    } finally {
      clearInterval(progress);
    }
  }

  /** Added Documents can change between runs, so each run reads them again. */
  async function addedScope() {
    await pinAddedDocuments(db, client);
    return withAddedDocuments(APPROVED_SCOPE, await loadAddedDocuments(db));
  }

  async function runAndReport(
    kind: SyncKind,
    pauseAt: number,
    requestsBefore: number,
  ): Promise<SyncResult> {
    const result = await addedScope()
      .then((scope) =>
        runSync(
          {
            db,
            client,
            scope,
            files: createFileStore(config.ATTACHMENTS_DIR),
            attachments: {
              enabled: config.STORE_ATTACHMENTS === "true",
              maxBytes: config.ATTACHMENT_MAX_BYTES,
            },
            shouldStop: () => stop.signal.aborted || Date.now() >= pauseAt,
          },
          kind,
          threadIds,
        ),
      )
      .catch(
        (error: unknown): SyncResult => ({
          status: "stopped",
          reason: "internal_error",
          error,
        }),
      );

    if (result.status === "stopped" && result.reason !== "paused" && config.ALERT_WEBHOOK_URL) {
      await sendAlert(config.ALERT_WEBHOOK_URL, `WebCite sync stopped (${kind}): ${result.reason}`);
    }

    log("sync_finished", {
      kind,
      status: result.status,
      requests: client.requestCount - requestsBefore,
      ...(result.status === "stopped" && { reason: result.reason }),
      ...(result.status === "stopped" &&
        result.reason === "internal_error" &&
        describeError(result.error)),
    });
    return result;
  }

  async function watch() {
    let state = initialSchedule();

    while (!stop.signal.aborted) {
      const kind = nextKind(state, Date.now());
      if (!kind) {
        await delay(CHECK_EVERY_MS, undefined, { signal: stop.signal }).catch(
          () => undefined,
        );
        continue;
      }

      const startedAt = Date.now();
      const pauseAt = kind === "full" ? startedAt + FULL_SLICE_MS : Infinity;
      const result = await run(kind, pauseAt);
      state = afterRun(state, kind, result, startedAt, Date.now());
    }
  }

  try {
    const failedTask = await runDeployTasks(db);
    if (failedTask && config.ALERT_WEBHOOK_URL) {
      await sendAlert(config.ALERT_WEBHOOK_URL, `WebCite deploy task failed: ${failedTask}`);
    }
    if (command === "watch") return await watch();

    const kind = command === "thread" ? "selected" : (command as "full" | "recent");
    const result = await run(kind);
    if (result.status !== "completed") process.exitCode = 1;
  } finally {
    await db.$client.end();
  }
}

main().catch((error: unknown) => {
  const isSetupError =
    error instanceof Error &&
    (error.message === USAGE ||
      error.message.startsWith("Missing or invalid settings:"));
  if (isSetupError) console.error(error.message);
  else log("worker_failed", describeError(error));
  process.exitCode = 1;
});
