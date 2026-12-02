import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { serveAttachment, sniffType, viewForumPdf } from "@/content/attachments";
import { attachments, posts, threads } from "@/db/schema";
import { createFileStore, type FileStore } from "@/sync/files";
import { createTestDatabase } from "./database";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const HTML = new TextEncoder().encode("<html><script>alert(1)</script></html>");
const now = new Date("2026-01-01T00:00:00Z");

describe("serving attachments", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let directory: string;
  let files: FileStore;

  beforeAll(async () => {
    database = await createTestDatabase();
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    directory = await mkdtemp(path.join(tmpdir(), "webcite-serve-"));
    files = createFileStore(directory);

    const base = { authorId: 1, authorName: "A", postedAt: now, checkedAt: now };
    await database.db.insert(threads).values({
      threadId: 1, nodeId: 140, title: "T", lastPostAt: now, lastPostId: 10,
      firstPostId: 10, replyCount: 0, ...base,
    });
    await database.db.insert(posts).values([
      { postId: 10, threadId: 1, position: 0, ...base },
      // PDFs are on their own post, which no test hides.
      { postId: 11, threadId: 1, position: 1, ...base },
    ]);
    const file = { postId: 10, fileSize: 10 };
    await database.db.insert(attachments).values([
      { attachmentId: 1, filename: "evidence.png", fileStatus: "stored", ...file },
      { attachmentId: 2, filename: "fake.png", fileStatus: "stored", ...file },
      { attachmentId: 3, filename: "pending.png", fileStatus: "pending", ...file },
      { attachmentId: 4, filename: "hidden.png", fileStatus: "stored", hiddenAt: now, ...file },
      { attachmentId: 5, filename: "Exhibit D-001.PDF", fileStatus: "pending", ...file, postId: 11 },
      { attachmentId: 6, filename: "hidden.pdf", fileStatus: "pending", hiddenAt: now, ...file, postId: 11 },
    ]);
    await files.save(1, PNG);
    await files.save(2, HTML);
    await files.save(3, PNG);
    await files.save(4, PNG);
  });

  afterAll(async () => {
    await database?.drop();
    await rm(directory, { recursive: true, force: true });
  });

  it("shows real images inline, without caching", async () => {
    const response = await serveAttachment(database.db, files, 1);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("content-disposition")).toBe('inline; filename="attachment-1.png"');
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG);
  });

  it("downloads files that only claim to be images", async () => {
    const response = await serveAttachment(database.db, files, 2);
    expect(response.headers.get("content-type")).toBe("application/octet-stream");
    expect(response.headers.get("content-disposition")).toMatch(/^attachment;/);
    expect(response.headers.get("content-security-policy")).toContain("sandbox");
  });

  it.each([
    ["not downloaded", 3],
    ["hidden", 4],
    ["unknown", 99],
  ])("returns 404 for a file that is %s", async (_name, id) => {
    expect((await serveAttachment(database.db, files, id)).status).toBe(404);
  });

  it("stops serving files once their post is hidden", async () => {
    await database.db.update(posts).set({ hiddenAt: now }).where(eq(posts.postId, 10));
    expect((await serveAttachment(database.db, files, 1)).status).toBe(404);
  });

  describe("showing PDFs from the forum", () => {
    const PDF = new TextEncoder().encode("%PDF-1.7 sample");
    /** A fake forum: answers at the given address, as if after a redirect. */
    const forum = (body: Uint8Array<ArrayBuffer>, url = "https://www.democracycraft.net/attachments/exhibit-pdf.5/", status = 200) => {
      const calls: string[] = [];
      const request = (async (input: string | URL | Request) => {
        calls.push(String(input));
        const response = new Response(body, { status, headers: { "Content-Type": "application/octet-stream" } });
        Object.defineProperty(response, "url", { value: url });
        return response;
      }) as typeof fetch;
      return { request, calls };
    };

    it("shows a forum PDF inline, only in Webcite's own pages", async () => {
      const { request, calls } = forum(PDF);
      const response = await viewForumPdf(database.db, 5, request);
      expect(calls).toEqual(["https://www.democracycraft.net/attachments/5/"]);
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe("application/pdf");
      expect(response.headers.get("Content-Disposition")).toMatch(/^inline;/);
      expect(response.headers.get("Content-Security-Policy")).toBe("frame-ancestors 'self'");
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(PDF);
    });

    it("refuses anything that isn't a visible PDF Webcite knows, or doesn't come from the forum", async () => {
      // Not a PDF, hidden, or unknown: the forum isn't asked at all.
      for (const attachmentId of [1, 6, 999]) {
        const { request, calls } = forum(PDF);
        expect((await viewForumPdf(database.db, attachmentId, request)).status).toBe(404);
        expect(calls).toEqual([]);
      }
      expect((await viewForumPdf(database.db, 5, forum(HTML).request)).status).toBe(415);
      expect((await viewForumPdf(database.db, 5, forum(PDF, "https://evil.test/x.pdf").request)).status).toBe(502);
      expect((await viewForumPdf(database.db, 5, forum(PDF, undefined, 404).request)).status).toBe(502);
    });
  });
});

it.each([
  [[0xff, 0xd8, 0xff, 0xe0], "image/jpeg"],
  [[...new TextEncoder().encode("GIF89a")], "image/gif"],
  [[...new TextEncoder().encode("RIFF1234WEBP")], "image/webp"],
  [[...new TextEncoder().encode("%PDF-1.7")], "application/pdf"],
  [[0x50, 0x4b, 0x03, 0x04], "application/octet-stream"],
])("identifies files by content: %s", (bytes, type) => {
  expect(sniffType(Uint8Array.from(bytes)).type).toBe(type);
});

