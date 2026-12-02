import type { BbNode } from "@/bbcode/parse";

/** A link in a filing, read as the forum thread or post it points to. */
export type Citation = { text: string; url: string; threadId: number | null; postId: number | null };
export type Line = { text: string; citations: Citation[] };
export type Claim = Line;
export type ClaimsSummary = { kind: "claims" | "charges"; claims: Claim[]; relief: string[]; reliefKind: "relief" | "sentence" };

const FORUM_LINK = /democracycraft\.net\/(threads|posts)\/(?:[^/]*\.)?(\d+)/i;

export function readCitation(url: string, text: string): Citation {
  const match = FORUM_LINK.exec(url);
  return {
    text: text.trim() || url,
    url,
    threadId: match?.[1] === "threads" ? Number(match[2]) : null,
    postId: match?.[1] === "posts" ? Number(match[2]) : null,
  };
}

/** Splits a post into lines of plain text, keeping each line's links. Quotes and images are left out. */
export function linesWithLinks(nodes: BbNode[]): Line[] {
  const lines: Line[] = [{ text: "", citations: [] }];
  const walk = (items: BbNode[]) => {
    for (const node of items) {
      if (node.type === "text") {
        const [first, ...rest] = node.text.split("\n");
        lines.at(-1)!.text += first;
        for (const part of rest) lines.push({ text: part, citations: [] });
        continue;
      }
      if (node.name === "quote" || node.name === "img" || node.name === "attach") continue;
      if (node.name === "url") {
        const text = node.children.map((child) => (child.type === "text" ? child.text : "")).join("");
        const url = node.option ?? text;
        lines.at(-1)!.citations.push(readCitation(url, text));
        lines.at(-1)!.text += text;
        continue;
      }
      if (node.name === "*" || node.name === "tr") lines.push({ text: "", citations: [] });
      walk(node.children);
    }
  };
  walk(nodes);
  return lines
    .map((line) => ({ ...line, text: line.text.replace(/\s+/g, " ").trim() }))
    .filter((line) => line.text || line.citations.length);
}

const SECTION = /^(?:[IVX]+\.|\d+\.)?\s*[A-Z][A-Za-z'’ ]{2,50}:?$/;
// Evidence, witnesses and the closing statement of truth follow the template's last section.
const SECTION_END = /^(evidence|supporting evidence|exhibits?|witness(es| list)?|by making this submission|dated\b|\(attach)/i;
const BOILERPLATE = /^the (plaintiffs?|prosecution|petitioners?)('s)? (seeks?|hereby|alleges?|recommends?|requests?)\b[^:]*(:|$)\s*/i;
const CLAIMS = /^(?:[IVX]+\.\s*)?(claims? for relief|claims|causes? of action|charges|counts|alleged (?:charges|violations))\b/i;
const FACTS = /^(?:[IVX]+\.\s*)?((statement of )?facts|factual (background|allegations)|background)\s*:?$/i;
const RELIEF = /^(?:[IVX]+\.\s*)?(prayer for relief|relief sought|remed(?:y|ies)( sought)?|sentencing|sentence sought|requested sentence)\b/i;

/** The lines under a heading, up to the next section heading. */
function section(lines: Line[], heading: RegExp): Line[] | null {
  const start = lines.findIndex((line) => heading.test(line.text));
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(
    (line) =>
      /^[IVX]+\.\s/.test(line.text) ||
      SECTION_END.test(line.text) ||
      (SECTION.test(line.text) && line.text === line.text.toUpperCase() && line.text.length > 3),
  );
  return end === -1 ? rest.slice(0, 40) : rest.slice(0, end);
}

/** Joins numbered items with the lines that continue them. */
function items(lines: Line[], limits = { length: 400, count: 20 }): Line[] {
  const result: Line[] = [];
  for (const line of lines) {
    const isNew = /^(\d+|[a-z]|[ivx]+)[.)]\s|^(count|claim|charge)\s+[ivx\d]+\b/i.test(line.text) || result.length === 0;
    if (isNew) result.push({ text: line.text, citations: [...line.citations] });
    else {
      const last = result.at(-1)!;
      last.text = `${last.text} ${line.text}`;
      last.citations.push(...line.citations);
    }
  }
  return result
    .map((item) => ({ ...item, text: item.text.replace(/^(\d+|[a-z])[.)]\s*/i, "") }))
    .map((item) => ({ ...item, text: item.text.replace(BOILERPLATE, "").trim() }))
    .filter((item) => item.text.length > 2 && !/^\(.*\)$/.test(item.text) && item.text !== "...")
    .map((item) => ({ ...item, text: item.text.length > limits.length ? `${item.text.slice(0, limits.length - 1)}…` : item.text }))
    .slice(0, limits.count);
}

/** Reads a complaint's claims or charges and the relief or sentence it asks for. */
export function detectClaims(nodes: BbNode[]): ClaimsSummary | null {
  const lines = linesWithLinks(nodes);
  const claimLines = section(lines, CLAIMS);
  const reliefLines = section(lines, RELIEF);
  if (!claimLines && !reliefLines) return null;
  const claimsHeading = lines.find((line) => CLAIMS.test(line.text))?.text ?? "";
  const reliefHeading = lines.find((line) => RELIEF.test(line.text))?.text ?? "";
  return {
    kind: /charge|count|violation/i.test(claimsHeading) ? "charges" : "claims",
    claims: claimLines ? items(claimLines) : [],
    relief: reliefLines ? items(reliefLines).map((item) => item.text) : [],
    reliefKind: /sentenc/i.test(reliefHeading) ? "sentence" : "relief",
  };
}

/** A complaint's numbered facts, in full, for an Answer to respond to one by one. */
export function detectFacts(nodes: BbNode[]): string[] {
  const lines = section(linesWithLinks(nodes), FACTS);
  return lines ? items(lines, { length: 4_000, count: 100 }).map((item) => item.text) : [];
}
