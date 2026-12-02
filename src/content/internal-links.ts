/** A passage of a cited document: its page anchor, its section label if any, and how it starts. */
export type Section = { anchor: string; label: string | null; lead: string };

/** Webcite pages for forum threads and posts that Webcite has, by forum ID, and the sections of cited documents. */
export type InternalLinks = {
  threads: ReadonlyMap<number, string>;
  posts: ReadonlyMap<number, string>;
  sections?: ReadonlyMap<number, Section[]>;
  /** Case numbers that exactly one Case uses, and that Case's page. */
  caseNumbers?: ReadonlyMap<string, string>;
};

/** A case number's Case, if only one uses it, or else a search for the number. */
export function caseNumberHref(links: InternalLinks, number: string): string {
  return links.caseNumbers?.get(number) ?? `/search?${new URLSearchParams({ q: number })}`;
}

const THREAD_LINK = /democracycraft\.net\/threads\/(?:[^/?#\s\]"']*\.)?(\d+)/gi;
const POST_LINK = /democracycraft\.net\/(?:posts\/|threads\/[^\s\]"']*?[/#]post-)(\d+)/gi;
const QUOTED_POST = /\[quote="[^"\]]*\bpost:\s*(\d+)/gi;

/** Every forum thread and post a set of posts links to or quotes. */
export function forumTargets(messages: string[]): { threadIds: number[]; postIds: number[] } {
  const threadIds = new Set<number>();
  const postIds = new Set<number>();
  for (const message of messages) {
    for (const match of message.matchAll(THREAD_LINK)) threadIds.add(Number(match[1]));
    for (const match of message.matchAll(POST_LINK)) postIds.add(Number(match[1]));
    for (const match of message.matchAll(QUOTED_POST)) postIds.add(Number(match[1]));
  }
  return { threadIds: [...threadIds], postIds: [...postIds] };
}

/**
 * The Webcite page for a forum link, if Webcite has it. A link to a post
 * wins over its thread. A link to a thread that names a section, in its
 * fragment, its text or the words just after it, goes to that section.
 */
export function internalHref(links: InternalLinks, url: string, linkText = "", after = ""): string | null {
  const post = new RegExp(POST_LINK.source, "i").exec(url);
  if (post) {
    const path = links.posts.get(Number(post[1]));
    if (path) return path;
  }
  const thread = new RegExp(THREAD_LINK.source, "i").exec(url);
  if (!thread) return null;
  const threadId = Number(thread[1]);
  const path = links.threads.get(threadId);
  if (!path) return null;
  const reference = sectionReference(url, linkText, after);
  const section = reference ? findSection(links.sections?.get(threadId) ?? [], reference) : undefined;
  return section ? `${path}#${section.anchor}` : path;
}

export type SectionReference =
  | { kind: "rule"; rule: string }
  | { kind: "section"; part: string | null; section: string; subsections: string[] }
  | { kind: "part"; part: string };

const RULE = /\brule\s+(\d+(?:\.\d+)*)/i;
const SECTION = /(?:\bpart\s+([ivxlc]+|\d+)\b[\s,]*)?(?:§+|\bsec(?:tion)?s?\.?|\bs\.)\s*§?\s*(\d+)((?:\.[0-9a-z]+\b)*)((?:\s*\(\s*[0-9a-z]+\s*\))*)/i;
const PART = /\bpart\s+([ivxlc]+|\d+)\b/i;
const ROMAN: [number, string][] = [[50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];

/** Parts are labeled in Roman numerals; filings sometimes write "Part 1". */
function romanPart(part: string): string {
  if (!/^\d+$/.test(part)) return part.toUpperCase();
  let value = Number(part);
  let roman = "";
  for (const [size, numeral] of ROMAN) {
    while (value >= size) {
      roman += numeral;
      value -= size;
    }
  }
  return roman;
}

function fromText(text: string): SectionReference | null {
  const rule = RULE.exec(text);
  if (rule) return { kind: "rule", rule: rule[1] };
  const section = SECTION.exec(text);
  if (section) {
    // "§ 9.1.a" means § 9(1)(a).
    const dotted = section[3].split(".").filter(Boolean);
    const bracketed = [...section[4].matchAll(/\(\s*([0-9a-z]+)\s*\)/gi)].map((match) => match[1]);
    const subsections = [...dotted, ...bracketed].map((sub) => sub.toLowerCase());
    return { kind: "section", part: section[1] ? romanPart(section[1]) : null, section: section[2], subsections };
  }
  const part = PART.exec(text);
  return part ? { kind: "part", part: romanPart(part[1]) } : null;
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** The section a link points to: its fragment, its text, or words that directly follow it. */
export function sectionReference(url: string, linkText: string, after: string): SectionReference | null {
  // What the author wrote comes before the anchor the link happens to use.
  const inLink = fromText(linkText);
  const following = followingReference(after);
  // "[RCCA, Part XI][/URL], Section 7" names the part in the link and the section after it.
  if (inLink?.kind === "part" && following?.kind === "section" && !following.part) return { ...following, part: inLink.part };
  if (inLink) return inLink;
  const fragment = decoded(url.split("#")[1] ?? "").toLowerCase();
  if (fragment && !/^post-\d+$/.test(fragment)) {
    const words = fragment.replace(/^-+/, "");
    const rule = /^(?:rule-)?(\d+(?:-\d+)+|\d+)(?:-|$)/.exec(words);
    if (/^rule-/.test(words) && rule) return { kind: "rule", rule: rule[1].replaceAll("-", ".") };
    if (!/^rule-/.test(words) && rule && rule[1].includes("-")) return { kind: "rule", rule: rule[1].replaceAll("-", ".") };
    const fromFragment = fromText(words.replace(/-/g, " "));
    if (fromFragment) return fromFragment;
  }
  return following;
}

/** A section named directly after a link, such as "Act[/URL] Part V, Section 3(c)". */
function followingReference(after: string): SectionReference | null {
  const lead = after.replace(/^[\s,:–—-]+/, "");
  if (after.length - lead.length > 4) return null;
  const words = lead.slice(0, 60);
  return words.search(/part|§|sec|s\.|rule/i) === 0 ? fromText(words) : null;
}

const labelOf = (part: string | null, section: string, subsections: string[]) =>
  `${part ? `Part ${part} ` : ""}§ ${section}${subsections.map((sub) => `(${sub})`).join("")}`.toLowerCase();

/** Finds the cited section, dropping subsections it can't find, and the part if the document has none. */
export function findSection(sections: Section[], reference: SectionReference): Section | undefined {
  if (reference.kind === "rule") {
    // Court Rules write sub-rules as "3.6.1 (Default Judgment…)", without "Rule".
    const pattern = new RegExp(`^(?:rule\\s+)?${reference.rule.replaceAll(".", "\\.")}(?![.\\d])`, "i");
    return sections.find((section) => pattern.test(section.lead));
  }
  if (reference.kind === "part") {
    const name = `part ${reference.part.toLowerCase()}`;
    return sections.find((section) => {
      const label = section.label?.toLowerCase() ?? "";
      return label === name || label.startsWith(`${name} `);
    });
  }
  for (let length = reference.subsections.length; length >= 0; length -= 1) {
    const subsections = reference.subsections.slice(0, length);
    const exact = sections.find((section) => section.label?.toLowerCase() === labelOf(reference.part, reference.section, subsections));
    if (exact) return exact;
    if (reference.part) continue;
    // Without a part, use a section only if just one part has it.
    const ending = labelOf(null, reference.section, subsections);
    const matches = sections.filter((section) => {
      const label = section.label?.toLowerCase() ?? "";
      return label === ending || label.endsWith(` ${ending}`);
    });
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) return undefined;
  }
  return reference.part ? findSection(sections, { ...reference, part: null }) : undefined;
}
