import { Download } from "lucide-react";
import type { Metadata } from "next";
import { requireReader } from "@/auth/access";
import { getDb } from "@/db/client";
import { listBookmarks, listSavedCitations } from "@/reader/store";
import { SavedItems } from "./saved-items";

export const metadata: Metadata = { title: "Saved · Webcite" };

export default async function SavedPage() {
  const viewer = await requireReader();
  const db = getDb();
  const [bookmarks, citations] = await Promise.all([
    listBookmarks(db, viewer.userId),
    listSavedCitations(db, viewer.userId),
  ]);
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold">Saved</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Only you can see your bookmarks and saved citations. They are deleted 30 days after you lose access to
          Webcite.{" "}
          <a href="/settings/export" className="inline-flex items-center gap-1 underline">
            <Download className="size-3" aria-hidden /> Download a copy
          </a>
        </p>
      </div>
      <SavedItems bookmarks={bookmarks} citations={citations} />
    </main>
  );
}
