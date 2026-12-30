"use server";

import { z } from "zod";
import { requireReader } from "@/auth/access";
import { parseBbCode } from "@/bbcode/parse";
import { passages, segment } from "@/bbcode/segment";
import { type CitationTarget, passageCitation, postCitation } from "@/content/citations";
import { loadAmendedBy, loadCitingDocuments } from "@/content/citator";
import { listedNode } from "@/content/added";
import { describeThread, isAmendable, LEGISLATION_FORUMS, postUrl, threadUrl } from "@/content/describe";
import { loadThread } from "@/content/documents";
import { describePosts } from "@/content/history";
import { searchDocuments } from "@/content/search";
import { otherShortTitles } from "@/content/short-titles";
import { isTownKey, type TownKey } from "@/content/towns";
import { getDb } from "@/db/client";
import { listSavedCitations } from "@/reader/store";
import { type ActInfo, type ActSection, actSections } from "./amendments";
import { CODE_THREADS, type CodeField, isCodeField, type LegalCode, readWrongs } from "./codes";

export type CiteDocument = {
  threadId: number;
  title: string;
  kindLabel: string;
  /** "Repealed" or "Rescinded" when the document is archived as one. */
  status: string | null;
  /** Other names the document may be cited by. */
  shortTitles?: string[];
};

export type CiteOption = { label: string; detail: string; target: CitationTarget };

const query = z.string().trim().min(2).max(200);
const RESULTS = 8;

const archivedStatus = (thread: { threadId: number; nodeId: number; prefix: string | null }) =>
  describeThread(thread).isArchived ? thread.prefix : null;

/** Documents matching the words typed, for the citation picker. */
export async function findDocuments(text: string): Promise<CiteDocument[]> {
  await requireReader();
  const parsed = query.safeParse(text);
  if (!parsed.success) return [];
  const result = await searchDocuments(getDb(), { query: parsed.data });
  const seen = new Set<number>();
  return [...result.hits, ...result.similar]
    .filter((hit) => !seen.has(hit.threadId) && seen.add(hit.threadId))
    .slice(0, RESULTS)
    .map((hit) => {
      const thread = { threadId: hit.threadId, nodeId: hit.nodeId, prefix: hit.prefix };
      return { threadId: hit.threadId, title: hit.title, kindLabel: describeThread(thread).kindLabel, status: archivedStatus(thread) };
    });
}

/**
 * What can be cited in a document: the whole document, then each labelled
 * section of legislation, or each post of a Case. All link to the forum.
 */
export async function citeOptions(threadId: number): Promise<{ document: CiteDocument; options: CiteOption[] } | null> {
  await requireReader();
  if (!Number.isSafeInteger(threadId) || threadId <= 0) return null;
  const data = await loadThread(threadId);
  if (data.status !== "ok") return null;
  const { thread } = data;
  const { info, summaries } = describePosts(data);
  const firstPostId = data.posts[0]?.postId;
  const options: CiteOption[] = [
    {
      label: "Whole document",
      detail: info.isCourt ? "Links to the first post" : "Links to the Act's first post",
      target: { title: thread.title, url: firstPostId ? postUrl(firstPostId) : threadUrl(thread.threadId) },
    },
  ];

  if (info.isCourt) {
    for (const summary of summaries) {
      const { post } = summary;
      options.push({
        label: `Post #${post.position + 1} · ${summary.cards[0]?.title ?? post.authorName}`,
        detail: summary.excerpt,
        target: postCitation(thread.title, post.postId, post.position + 1),
      });
    }
  } else if (data.posts[0]) {
    const first = data.posts[0];
    const labels = new Map(first.passages.map((passage) => [passage.ordinal, passage.label]));
    for (const item of passages(segment(parseBbCode(first.message)))) {
      const label = labels.get(item.ordinal);
      if (!label) continue;
      options.push({
        label,
        detail: item.text.length > 120 ? `${item.text.slice(0, 120)}…` : item.text,
        target: passageCitation(thread.title, false, {
          postId: first.postId,
          postNumber: first.position + 1,
          label,
          isFirstPost: true,
        }),
      });
    }
  }

  return {
    document: {
      threadId,
      title: thread.title,
      kindLabel: info.kindLabel,
      status: archivedStatus(thread),
      shortTitles: otherShortTitles(thread.shortTitles.current, thread.title),
    },
    options,
  };
}

export type SavedCite = { id: number; label: string; note: string; target: CitationTarget };

const SAVED = /^\[URL=([^\]]+)\]([\s\S]*?)\[\/URL\](?:, ([\s\S]+))?$/;

/** The Reader's Saved Citations, ready to insert. */
export async function savedCites(): Promise<SavedCite[]> {
  const viewer = await requireReader();
  const items = await listSavedCitations(getDb(), viewer.userId);
  return items.flatMap((item) => {
    const match = SAVED.exec(item.citation.bbcode);
    if (!match) return [];
    const target = { url: match[1], title: match[2], pinpoint: match[3] ?? null };
    return [{ id: item.id, label: target.pinpoint ? `${target.title}, ${target.pinpoint}` : target.title, note: item.note, target }];
  });
}

/** Only a Town's own bills name one; anything else from the browser counts as Congress. */
const townFrom = (value: unknown): TownKey | null => (isTownKey(value) ? value : null);

/** Documents a bill can amend matching the words typed: Acts of Congress in force, or a Town's own documents. */
export async function findActs(text: string, forTown: TownKey | null = null): Promise<CiteDocument[]> {
  await requireReader();
  const parsed = query.safeParse(text);
  if (!parsed.success) return [];
  const town = townFrom(forTown);
  const result = await searchDocuments(getDb(), { query: parsed.data, kind: town ? "town" : "legislation" });
  const seen = new Set<number>();
  return [...result.hits, ...result.similar]
    .filter((hit) => isAmendable({ threadId: hit.threadId, nodeId: hit.nodeId, prefix: hit.prefix }, town))
    .filter((hit) => !seen.has(hit.threadId) && seen.add(hit.threadId))
    .slice(0, RESULTS)
    .map((hit) => ({
      threadId: hit.threadId,
      title: hit.title,
      kindLabel: town ? describeThread(hit).kindLabel : (LEGISLATION_FORUMS[listedNode(hit)] ?? "Act of Congress"),
      status: null,
    }));
}

export type AmendableAct = ActInfo & { sections: ActSection[] };

/**
 * An Act's Parts and Sections from its Latest Forum Text, to edit in an
 * amendment bill, with the amendment bills posted since that text last
 * changed, which it may not include yet. Null unless the Act can be amended,
 * by Congress or by the Town given.
 */
export async function amendableAct(threadId: number, forTown: TownKey | null = null): Promise<AmendableAct | null> {
  await requireReader();
  if (!Number.isSafeInteger(threadId) || threadId <= 0) return null;
  const data = await loadThread(threadId);
  if (data.status !== "ok" || !isAmendable(data.thread, townFrom(forTown))) return null;
  const { thread } = data;
  const first = data.posts[0];
  if (!first) return null;

  const labels = new Map(first.passages.map((passage) => [passage.ordinal, passage.label]));
  const sections = actSections(passages(segment(parseBbCode(first.message))), labels);
  const changed = first.editedAt ?? first.postedAt;
  const amendments = await loadAmendedBy(threadId, await loadCitingDocuments(threadId, thread.title));
  return {
    threadId,
    title: thread.title,
    url: postUrl(first.postId),
    sections,
    later: amendments
      .filter((amendment) => amendment.postedAt > changed)
      .map((amendment) => ({ threadId: amendment.threadId, title: amendment.title })),
  };
}

/**
 * The wrongs in a Code's Latest Forum Text, for a complaint to allege: the
 * Criminal Code Act's crimes for charges, or the Redmont Civil Code Act's
 * violations for claims.
 */
export async function legalCode(field: CodeField): Promise<LegalCode | null> {
  await requireReader();
  if (!isCodeField(field)) return null;
  const data = await loadThread(CODE_THREADS[field]);
  const first = data.status === "ok" ? data.posts[0] : undefined;
  if (data.status !== "ok" || !first) return null;
  const labels = new Map(first.passages.map((passage) => [passage.ordinal, passage.label]));
  const sections = actSections(passages(segment(parseBbCode(first.message))), labels);
  return { title: data.thread.title, url: postUrl(first.postId), wrongs: readWrongs(sections) };
}
