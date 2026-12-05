import { Download } from "lucide-react";
import type { Metadata } from "next";
import { requireReader } from "@/auth/access";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { listBookmarks, listSavedCitations } from "@/reader/store";
import { SavedItems } from "./saved-items";

export const metadata: Metadata = { title: "Saved · WebCite" };

export default async function SavedPage() {
  const viewer = await requireReader();
  const db = getDb();
  const [bookmarks, citations] = await Promise.all([
    listBookmarks(db, viewer.userId),
    listSavedCitations(db, viewer.userId),
  ]);
  return (
    <Page>
      <PageHeader
        title="Saved"
        description="Only you can see your bookmarks and saved citations. They are deleted 30 days after you lose access to WebCite."
        actions={
          <Button variant="outline" size="sm" nativeButton={false} render={<a href="/settings/export" />}>
            <Download data-icon="inline-start" />
            Download a copy
          </Button>
        }
      />
      <SavedItems bookmarks={bookmarks} citations={citations} />
    </Page>
  );
}
