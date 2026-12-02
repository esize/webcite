/** Voyage AI embeddings, for searching by meaning. See ADR 0004 and "Voyage AI" in docs/deploy.md. */

export const EMBEDDING_MODEL = "voyage-4-large";
const ENDPOINT = "https://api.voyageai.com/v1/embeddings";

export type EmbedTexts = (texts: string[], inputType: "document" | "query") => Promise<number[][]>;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Embeds texts with Voyage AI. Retries when rate limited or the service has a
 * hiccup, up to `attempts` times. Errors never include the key or the text.
 */
export function createVoyageEmbedder(
  apiKey: string,
  options: { attempts?: number; timeoutMs?: number; request?: typeof fetch; sleep?: (ms: number) => Promise<unknown> } = {},
): EmbedTexts {
  const { attempts = 5, timeoutMs = 30_000, request = fetch, sleep = wait } = options;
  return async (texts, inputType) => {
    for (let attempt = 1; ; attempt += 1) {
      const response = await request(ENDPOINT, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({ input: texts, model: EMBEDDING_MODEL, input_type: inputType, truncation: true }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok) {
        const body = (await response.json()) as { data: { embedding: number[]; index: number }[] };
        return body.data.toSorted((a, b) => a.index - b.index).map((item) => item.embedding);
      }
      if ((response.status === 429 || response.status >= 500) && attempt < attempts) {
        await sleep(1_000 * 2 ** attempt);
        continue;
      }
      throw new Error(`Voyage AI request failed with status ${response.status}`);
    }
  };
}

/**
 * Embeds a search for the web app, or gives null so search falls back to
 * keywords: when no key is set, or Voyage is slow or unreachable.
 */
export function createQueryEmbedder(apiKey: string | undefined, request: typeof fetch = fetch) {
  if (!apiKey) return undefined;
  const embed = createVoyageEmbedder(apiKey, { attempts: 1, timeoutMs: 2_500, request });
  return async (query: string): Promise<number[] | null> => {
    try {
      const [vector] = await embed([query], "query");
      return vector ?? null;
    } catch {
      return null;
    }
  };
}

export type EmbedQuery = NonNullable<ReturnType<typeof createQueryEmbedder>>;
