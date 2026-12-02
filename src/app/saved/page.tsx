import type { Metadata } from "next";
import { requireReader } from "@/auth/access";
import { SavedItems } from "./saved-items";

export const metadata: Metadata = { title: "Saved · Webcite" };

export default async function SavedPage() {
  await requireReader();
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold">Saved</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Bookmarks and saved citations stay in this browser and are never sent to Webcite. Clearing your browser data
          deletes them, so export a copy to keep them or move them to another device.
        </p>
      </div>
      <SavedItems />
    </main>
  );
}
