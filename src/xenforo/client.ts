import { ItemUnavailableError, SyncStoppedError } from "./errors";
import {
  parseKey,
  parsePost,
  parseThread,
  parseThreadList,
  parseThreadPage,
} from "./schemas";

const API_URL = "https://www.democracycraft.net/api/";
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_RETRY_WAIT_MS = 5 * 60_000;
const REQUIRED_SCOPES = ["attachment:read", "node:read", "thread:read"];

export type ThreadOrder = "oldest" | "recently_active";

export type ClientOptions = {
  apiKey: string;
  userId: number;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  delayMs?: number;
  maxAttempts?: number;
  maxRequests?: number;
};

export type DownloadResult =
  | { status: "ok"; data: Uint8Array }
  | { status: "too_large" | "unavailable" };

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function isJson(response: Response) {
  const type = response.headers.get("content-type") ?? "";
  return type.split(";")[0].trim() === "application/json";
}

function retryWait(response: Response | null, attempt: number) {
  const header = response?.headers.get("retry-after");
  if (!header) return 5_000 * 2 ** (attempt - 1);

  const seconds = Number(header);
  if (Number.isFinite(seconds)) return seconds * 1000;

  const date = Date.parse(header);
  return Number.isNaN(date) ? MAX_RETRY_WAIT_MS : Math.max(0, date - Date.now());
}

export function createXenForoClient(options: ClientOptions) {
  const {
    apiKey,
    userId,
    fetch: request = fetch,
    sleep = wait,
    delayMs = 2_000,
    maxAttempts = 4,
    maxRequests = Infinity,
  } = options;
  let requests = 0;

  async function sendOnce(path: string): Promise<Response | null> {
    if (requests >= maxRequests) throw new SyncStoppedError("request_limit");
    if (requests > 0) await sleep(delayMs);
    requests += 1;

    try {
      return await request(new URL(path, API_URL), {
        method: "GET",
        redirect: "manual",
        headers: { "XF-Api-Key": apiKey },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      return null;
    }
  }

  async function send(path: string): Promise<Response> {
    for (let attempt = 1; ; attempt += 1) {
      const response = await sendOnce(path);
      if (response && response.status !== 429 && response.status < 500) {
        return response;
      }

      const delay = retryWait(response, attempt);
      await response?.body?.cancel();
      if (attempt >= maxAttempts || delay > MAX_RETRY_WAIT_MS) {
        const detail = response ? `status ${response.status}` : "network error";
        throw new SyncStoppedError("forum_unavailable", detail);
      }
      await sleep(delay);
    }
  }

  async function rejectErrors(response: Response) {
    if (response.ok) return;

    await response.body?.cancel();
    if (response.status === 401) throw new SyncStoppedError("wrong_key");
    if (isJson(response) && [403, 404].includes(response.status)) {
      throw new ItemUnavailableError(response.status);
    }
    throw new SyncStoppedError(
      "unexpected_response",
      `status ${response.status}`,
    );
  }

  async function getJson<T>(
    path: string,
    parse: (body: unknown) => T,
  ): Promise<T> {
    const response = await send(path);
    await rejectErrors(response);
    if (!isJson(response)) {
      await response.body?.cancel();
      throw new SyncStoppedError("unexpected_response", "not JSON");
    }

    try {
      return parse(await response.json());
    } catch {
      // The original error could contain forum text, so it is not kept.
      throw new SyncStoppedError("unexpected_response", "invalid data");
    }
  }

  return {
    get requestCount() {
      return requests;
    },

    async verifyKey() {
      const key = await getJson("index/", parseKey).catch((error: unknown) => {
        if (error instanceof ItemUnavailableError) {
          throw new SyncStoppedError("wrong_key");
        }
        throw error;
      });

      const isExpected =
        key.type === "user" &&
        key.userId === userId &&
        !key.allowAllScopes &&
        key.scopes.toSorted().join() === REQUIRED_SCOPES.join();
      if (!isExpected) throw new SyncStoppedError("wrong_key");
    },

    listThreads(nodeId: number, page: number, order: ThreadOrder) {
      const sort =
        order === "oldest"
          ? "order=post_date&direction=asc"
          : "order=last_post_date&direction=desc";
      return getJson(`forums/${nodeId}/threads?page=${page}&${sort}`, (body) =>
        parseThreadList(body, page),
      );
    },

    getThread(threadId: number) {
      return getJson(`threads/${threadId}/`, parseThread);
    },

    getThreadPage(threadId: number, page: number) {
      return getJson(
        `threads/${threadId}/?with_posts=1&page=${page}`,
        (body) => parseThreadPage(body, page),
      );
    },

    getPost(postId: number) {
      return getJson(`posts/${postId}/`, parsePost);
    },

    async download(
      attachmentId: number,
      expectedBytes: number,
      maxBytes: number,
    ): Promise<DownloadResult> {
      if (expectedBytes > maxBytes) return { status: "too_large" };

      const response = await send(`attachments/${attachmentId}/data`);
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel();
        return { status: "unavailable" };
      }
      await rejectErrors(response);

      const chunks: Uint8Array[] = [];
      let size = 0;
      const reader = response.body?.getReader();
      try {
        while (reader && size <= expectedBytes) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          chunks.push(value);
        }
        await reader?.cancel();
      } catch {
        throw new SyncStoppedError("forum_unavailable", "download interrupted");
      }

      // A size mismatch could mean the forum sent an error page instead.
      if (size !== expectedBytes) return { status: "unavailable" };
      return { status: "ok", data: Buffer.concat(chunks) };
    },
  };
}

export type XenForoClient = ReturnType<typeof createXenForoClient>;
