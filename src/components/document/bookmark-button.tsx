"use client";

import { Bookmark, BookmarkCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { savedActions, useSaved } from "@/lib/saved";

export function BookmarkButton({ threadId, title }: { threadId: number; title: string }) {
  const isSaved = useSaved().bookmarks.some((item) => item.threadId === threadId);
  return (
    <Button
      variant="outline"
      size="sm"
      className="w-full"
      aria-pressed={isSaved}
      onClick={() => savedActions.toggleBookmark({ threadId, title })}
    >
      {isSaved ? <BookmarkCheck data-icon="inline-start" /> : <Bookmark data-icon="inline-start" />}
      {isSaved ? "Bookmarked" : "Bookmark"}
    </Button>
  );
}
