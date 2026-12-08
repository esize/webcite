import type { CitationSet } from "@/components/document/cite-panel";
import { postUrl, threadUrl } from "./describe";

export type CitationTarget = {
  title: string;
  /** Forum link: the post that contains the cited text. */
  url: string;
  /** Pinpoint such as "Part II § 3(1)(a)" or "Post #14". */
  pinpoint?: string | null;
};

const escapeMarkdown = (text: string) => text.replace(/[[\]\\*_`]/g, "\\$&");

/** Formats a citation. It links only to the forum, never to WebCite. */
export function formatCitation({ title, url, pinpoint }: CitationTarget): CitationSet {
  const suffix = pinpoint ? `, ${pinpoint}` : "";
  return {
    bbcode: `[URL=${url}]${title}[/URL]${suffix}`,
    plain: `${title}${suffix} (${url})`,
    markdown: `[${escapeMarkdown(title)}](${url})${escapeMarkdown(suffix)}`,
  };
}

/** Links the document's title to its first post on the forum. */
export function documentTarget(thread: { threadId: number; title: string; firstPostId: number }): CitationTarget {
  return { title: thread.title, url: thread.firstPostId ? postUrl(thread.firstPostId) : threadUrl(thread.threadId) };
}

export const documentCitation = (thread: { threadId: number; title: string; firstPostId: number }): CitationSet =>
  formatCitation(documentTarget(thread));

export type PassageInfo = {
  postId: number;
  /** The forum's post number, starting at 1. */
  postNumber: number;
  label: string | null;
  isFirstPost: boolean;
};

/**
 * Cites one passage. Legislation in the first post uses its section label
 * and links to that post. Everything else is cited by post number and links
 * to the exact post.
 */
export function passageCitation(title: string, isCourt: boolean, passage: PassageInfo): CitationTarget {
  const url = postUrl(passage.postId);
  if (!isCourt && passage.isFirstPost) return { title, url, pinpoint: passage.label };
  return { title, url, pinpoint: `Post #${passage.postNumber}` };
}

/** Cites a whole post, such as one filing in a Case, by its post number and links to it. */
export function postCitation(title: string, postId: number, postNumber: number): CitationTarget {
  return { title, url: postUrl(postId), pinpoint: `Post #${postNumber}` };
}

const CASE_NUMBER = /\[(\d{4})\]\s*(SCR|FCR|DCR)\s*0*(\d+)/i;

export function caseNumber(title: string): string | null {
  const match = CASE_NUMBER.exec(title);
  return match ? `[${match[1]}] ${match[2].toUpperCase()} ${match[3]}` : null;
}
