/** What a Case Filing points to: the documents it cites, the Exhibits it submits, and the Case an appeal challenges. */
import { type BbNode, plainText } from "@/bbcode/parse";
import { type Citation, linesWithLinks } from "./claims";
import { spoilerExhibits } from "./exhibits";

const CASE_NUMBER = /\[(\d{4})\]\s*(SCR|FCR|DCR)\s*0*(\d+)/gi;

/** Case numbers such as "[2025] FCR 47", written the same way every time. */
export function caseNumbersIn(text: string): string[] {
  return [...new Set([...text.matchAll(CASE_NUMBER)].map(([, year, court, number]) => `[${year}] ${court.toUpperCase()} ${number}`))];
}

/** Splits text into plain parts and case numbers, each with the number written the usual way. */
export function splitCaseNumbers(text: string): (string | { text: string; number: string })[] {
  const parts: (string | { text: string; number: string })[] = [];
  let last = 0;
  for (const match of text.matchAll(CASE_NUMBER)) {
    const [whole, year, court, number] = match;
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push({ text: whole, number: `[${year}] ${court.toUpperCase()} ${number}` });
    last = match.index + whole.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export type CitedDocuments = {
  /** Links to forum threads or posts, such as Acts and earlier Cases. */
  links: Citation[];
  caseNumbers: string[];
};

/** What a filing cites: forum links and case numbers outside quotes. */
export function citedIn(nodes: BbNode[]): CitedDocuments {
  const links = new Map<string, Citation>();
  for (const citation of linesWithLinks(nodes).flatMap((line) => line.citations)) {
    if ((citation.threadId || citation.postId) && !links.has(citation.url)) links.set(citation.url, citation);
  }
  return { links: [...links.values()], caseNumbers: caseNumbersIn(plainText(nodes)) };
}

export type Exhibit = { label: string; description: string; url: string | null };

const EXHIBIT_LINE = /^(?:[-*•]\s*)?((?:P|D)-\s?\d{1,3}|exhibit\s+[A-Z0-9]{1,4})\b\s*[:.)\-–—]?\s*(.*)$/i;

const shorten = (text: string) => (text.length > 100 ? `${text.slice(0, 99)}…` : text);

/**
 * Exhibits a filing submits: spoilers titled with a number such as "P-001",
 * and lines that start with a label such as "P-001" or "Exhibit A".
 */
export function exhibitsIn(nodes: BbNode[]): Exhibit[] {
  const exhibits = new Map<string, Exhibit>();
  for (const exhibit of spoilerExhibits(nodes)) {
    if (!exhibits.has(exhibit.label)) exhibits.set(exhibit.label, { label: exhibit.label, description: shorten(exhibit.description), url: null });
  }
  for (const line of linesWithLinks(nodes)) {
    const match = EXHIBIT_LINE.exec(line.text);
    if (!match) continue;
    const label = match[1].toUpperCase().replace(/\s+/g, " ").replace(/^([PD])-\s?/, "$1-");
    if (exhibits.has(label)) continue;
    const description = match[2].trim();
    exhibits.set(label, {
      label,
      description: shorten(description),
      url: line.citations[0]?.url ?? null,
    });
  }
  return [...exhibits.values()];
}

export type AppealOf = { threadId: number | null; postId: number | null; caseNumber: string | null };

/**
 * The Case an appeal challenges: the appeal form's "Link to the Original
 * Case", else the case number it names, else the first one in its title.
 */
export function detectAppealOf(nodes: BbNode[], title: string): AppealOf | null {
  const lines = linesWithLinks(nodes);
  const linked = lines.find((line) => /original case/i.test(line.text) && line.citations.some((citation) => citation.threadId || citation.postId));
  const link = linked?.citations.find((citation) => citation.threadId || citation.postId);
  const named = lines.find((line) => /appealing/i.test(line.text) && caseNumbersIn(line.text).length);
  const caseNumber = (named && caseNumbersIn(named.text)[0]) ?? caseNumbersIn(title)[0] ?? null;
  if (!link && !caseNumber) return null;
  return { threadId: link?.threadId ?? null, postId: link?.postId ?? null, caseNumber };
}
