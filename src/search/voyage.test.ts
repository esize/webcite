import { expect, it } from "vitest";
import { createQueryEmbedder, createVoyageEmbedder } from "./voyage";

const reply = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

it("embeds texts in order, retrying when rate limited", async () => {
  const sent: unknown[] = [];
  const responses = [reply(429), reply(200, { data: [{ index: 1, embedding: [2] }, { index: 0, embedding: [1] }] })];
  const embed = createVoyageEmbedder("sample-key", {
    request: (async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return responses.shift()!;
    }) as typeof fetch,
    sleep: async () => undefined,
  });
  expect(await embed(["a", "b"], "document")).toEqual([[1], [2]]);
  expect(sent).toHaveLength(2);
  expect(sent[0]).toMatchObject({ input: ["a", "b"], model: "voyage-4-large", input_type: "document" });
});

it("reports failures without the key or the text", async () => {
  const embed = createVoyageEmbedder("secret-sample-key", { request: (async () => reply(401)) as typeof fetch });
  await expect(embed(["private text"], "query")).rejects.toThrow("status 401");
  await expect(embed(["private text"], "query")).rejects.not.toThrow(/secret|private/);
});

it("falls back to keywords when there's no key or Voyage fails", async () => {
  expect(createQueryEmbedder(undefined)).toBeUndefined();
  const failing = createQueryEmbedder("sample-key", (async () => reply(503)) as typeof fetch)!;
  expect(await failing("a question")).toBeNull();
  const down = createQueryEmbedder("sample-key", (async () => {
    throw new Error("offline");
  }) as typeof fetch)!;
  expect(await down("a question")).toBeNull();
});
