import type { CitationSet } from "@/components/document/cite-panel";
import { postUrl, threadUrl } from "./describe";

/** Links the document's title to its first post on the forum. */
export function documentCitation(thread: { threadId: number; title: string; firstPostId: number }): CitationSet {
  const url = thread.firstPostId ? postUrl(thread.firstPostId) : threadUrl(thread.threadId);
  return {
    bbcode: `[URL=${url}]${thread.title}[/URL]`,
    plain: `${thread.title} (${url})`,
    markdown: `[${thread.title}](${url})`,
  };
}
