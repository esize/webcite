import { useSyncExternalStore } from "react";
import { z } from "zod";

const KEY = "webcite:saved";
const EVENT = "webcite:saved";

const citationSet = z.object({ bbcode: z.string(), plain: z.string(), markdown: z.string() });

const bookmark = z.object({
  threadId: z.number().int().positive(),
  title: z.string().max(500),
  savedAt: z.string(),
  note: z.string().max(5_000).default(""),
});

const savedCitation = z.object({
  id: z.string().max(100),
  threadId: z.number().int().positive(),
  title: z.string().max(500),
  citation: citationSet,
  /** Reopens the passage and version that was cited. */
  href: z.string().startsWith("/").max(300),
  savedAt: z.string(),
  note: z.string().max(5_000).default(""),
});

const savedData = z.object({
  version: z.literal(1),
  bookmarks: z.array(bookmark).max(5_000),
  citations: z.array(savedCitation).max(5_000),
});

export type Bookmark = z.infer<typeof bookmark>;
export type SavedCitation = z.infer<typeof savedCitation>;
export type SavedData = z.infer<typeof savedData>;

const EMPTY: SavedData = { version: 1, bookmarks: [], citations: [] };

/** Reads saved items, ignoring anything that is not valid. */
export function parseSaved(raw: string | null): SavedData {
  if (!raw) return EMPTY;
  try {
    const result = savedData.safeParse(JSON.parse(raw));
    return result.success ? result.data : EMPTY;
  } catch {
    return EMPTY;
  }
}

function write(data: SavedData) {
  localStorage.setItem(KEY, JSON.stringify(data));
  window.dispatchEvent(new Event(EVENT));
}

function update(change: (data: SavedData) => SavedData) {
  write(change(parseSaved(localStorage.getItem(KEY))));
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

let cache: { raw: string | null; data: SavedData } = { raw: null, data: EMPTY };

function snapshot(): SavedData {
  const raw = localStorage.getItem(KEY);
  if (raw !== cache.raw) cache = { raw, data: parseSaved(raw) };
  return cache.data;
}

/** Saved items for this browser. Empty during server rendering. */
export function useSaved(): SavedData {
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY);
}

export const savedActions = {
  toggleBookmark(item: Omit<Bookmark, "savedAt" | "note">) {
    update((data) => {
      const exists = data.bookmarks.some((saved) => saved.threadId === item.threadId);
      return {
        ...data,
        bookmarks: exists
          ? data.bookmarks.filter((saved) => saved.threadId !== item.threadId)
          : [{ ...item, savedAt: new Date().toISOString(), note: "" }, ...data.bookmarks],
      };
    });
  },

  saveCitation(item: Omit<SavedCitation, "id" | "savedAt" | "note">) {
    update((data) => ({
      ...data,
      citations: [
        { ...item, id: crypto.randomUUID(), savedAt: new Date().toISOString(), note: "" },
        ...data.citations,
      ],
    }));
  },

  setNote(kind: "bookmarks" | "citations", key: string | number, note: string) {
    update((data) =>
      kind === "bookmarks"
        ? { ...data, bookmarks: data.bookmarks.map((item) => (item.threadId === key ? { ...item, note } : item)) }
        : { ...data, citations: data.citations.map((item) => (item.id === key ? { ...item, note } : item)) },
    );
  },

  remove(kind: "bookmarks" | "citations", key: string | number) {
    update((data) =>
      kind === "bookmarks"
        ? { ...data, bookmarks: data.bookmarks.filter((item) => item.threadId !== key) }
        : { ...data, citations: data.citations.filter((item) => item.id !== key) },
    );
  },

  /** Adds imported items, skipping ones already saved. */
  importData(raw: string): { added: number } | { error: string } {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { error: "That file is not valid JSON." };
    }
    const result = savedData.safeParse(parsed);
    if (!result.success) return { error: "That file is not a Webcite export." };

    let added = 0;
    update((data) => {
      const bookmarkIds = new Set(data.bookmarks.map((item) => item.threadId));
      const citationIds = new Set(data.citations.map((item) => item.id));
      const bookmarks = result.data.bookmarks.filter((item) => !bookmarkIds.has(item.threadId));
      const citations = result.data.citations.filter((item) => !citationIds.has(item.id));
      added = bookmarks.length + citations.length;
      return { ...data, bookmarks: [...data.bookmarks, ...bookmarks], citations: [...data.citations, ...citations] };
    });
    return { added };
  },

  exportData(): string {
    return JSON.stringify(parseSaved(localStorage.getItem(KEY)), null, 2);
  },
};
