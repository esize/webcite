import { describe, expect, it, vi } from "vitest";
import { createXenForoClient, type ClientOptions } from "./client";

const thread = {
  thread_id: 1,
  node_id: 36,
  title: "Sample",
  prefix: "",
  discussion_state: "visible",
  user_id: 1,
  username: "Author",
  post_date: 1,
  last_post_date: 1,
  last_post_id: 1,
  first_post_id: 1,
  reply_count: 0,
};

function setup(
  responses: (Response | Error)[],
  options: Partial<ClientOptions> = {},
) {
  const request = vi.fn<typeof fetch>(async () => {
    const next = responses.shift();
    if (!next) throw new Error("No response left");
    if (next instanceof Error) throw next;
    return next;
  });
  const sleep = vi.fn(async () => undefined);
  const client = createXenForoClient({
    apiKey: "secret-key",
    userId: 1,
    fetch: request,
    sleep,
    ...options,
  });
  return { client, request, sleep };
}

const ok = () => Response.json({ thread });

describe("XenForo client", () => {
  it("only sends read requests to the forum and never follows redirects", async () => {
    const { client, request } = setup([ok()]);
    await client.getThread(1);

    const [url, init] = request.mock.calls[0];
    expect(String(url)).toBe("https://www.democracycraft.net/api/threads/1/");
    expect(init).toMatchObject({ method: "GET", redirect: "manual" });
  });

  it("waits between requests", async () => {
    const { client, sleep } = setup([ok(), ok()]);
    await client.getThread(1);
    expect(sleep).not.toHaveBeenCalled();
    await client.getThread(1);
    expect(sleep.mock.calls).toEqual([[2_000]]);
  });

  it("retries temporary errors and follows Retry-After", async () => {
    const { client, request, sleep } = setup([
      new Error("network"),
      new Response(null, { status: 429, headers: { "retry-after": "60" } }),
      ok(),
    ]);
    expect(await client.getThread(1)).toMatchObject({ threadId: 1 });
    expect(request).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.flat()).toEqual([5_000, 2_000, 60_000, 2_000]);
  });

  it("stops instead of retrying before a long Retry-After ends", async () => {
    const { client, request } = setup([
      new Response(null, { status: 429, headers: { "retry-after": "3600" } }),
      ok(),
    ]);
    await expect(client.getThread(1)).rejects.toMatchObject({
      reason: "forum_unavailable",
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("counts retries towards the request limit", async () => {
    const { client, request } = setup(
      [new Response(null, { status: 503 }), new Response(null, { status: 503 }), ok()],
      { maxRequests: 2 },
    );
    await expect(client.getThread(1)).rejects.toMatchObject({
      reason: "request_limit",
    });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("rejects attachments that do not match their listed size", async () => {
    const { client } = setup([new Response("too long"), new Response("x")]);
    expect(await client.download(1, 3, 10)).toEqual({ status: "unavailable" });
    expect(await client.download(1, 3, 10)).toEqual({ status: "unavailable" });
  });

  it("does not request attachments over the size limit", async () => {
    const { client, request } = setup([]);
    expect(await client.download(1, 11, 10)).toEqual({ status: "too_large" });
    expect(request).not.toHaveBeenCalled();
  });

  it("stops if a download is interrupted", async () => {
    const body = new ReadableStream({
      pull: (controller) => controller.error(new Error("interrupted")),
    });
    const { client } = setup([new Response(body)]);
    await expect(client.download(1, 3, 10)).rejects.toMatchObject({
      reason: "forum_unavailable",
    });
  });
});
