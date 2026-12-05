import type { RoleEntry, ThreadCorrections } from "@/admin/corrections";
import type { BbNode } from "@/bbcode/parse";
import { COURT_FILINGS, detectFilings, type Filing, type FilingPost, headingLines } from "./filings";
import { type ClaimsSummary, detectClaims } from "./claims";
import { type CaseLinks, linkFilings } from "./links";
import { type AppealOf, caseNumbersIn, detectAppealOf, type Exhibit, exhibitsIn, type CitedDocuments, citedIn } from "./cited";
import { decidingText, detectAwards, detectOutcome, OUTCOMES, type Outcome } from "./outcomes";
import {
  type CaseRole,
  holdersOf,
  isSameHolder,
  type PeopleDirectory,
  personById,
  personByName,
  personForAuthor,
} from "./people";
import { isCourtRole, judicialRole, partyRoles, type Role, roleSide, sideNames } from "./roles";

export const CASE_TYPES = {
  civil: "Civil",
  criminal: "Criminal",
  appeal: "Appeal",
  petition: "Petition",
  expungement: "Expungement",
  unknown: "Lawsuit",
} as const;

export type CaseType = keyof typeof CASE_TYPES;
export type Side = "plaintiff" | "defendant" | "court" | "other";

const APPEAL_FORUMS = new Set([2059, 2060]);
const PETITION_FORUMS = new Set([2061]);

export function forumKindOf(nodeId: number, prefix: string | null) {
  if (APPEAL_FORUMS.has(nodeId) || /^appeal/i.test(prefix ?? "")) return "appeal" as const;
  if (PETITION_FORUMS.has(nodeId) || /^petition/i.test(prefix ?? "")) return "petition" as const;
  return "case" as const;
}

export function detectCaseType(thread: { nodeId: number; prefix: string | null }, lines: string[]): CaseType {
  const kind = forumKindOf(thread.nodeId, thread.prefix);
  if (kind === "appeal") return "appeal";
  const text = lines.join("\n").toUpperCase();
  if (/EXPUNGE?MENT/.test(text)) return "expungement";
  if (kind === "petition") return "petition";
  if (/CRIMINAL ACTION|^PROSECUTION$/m.test(text)) return "criminal";
  if (/CIVIL ACTION|^PLAINTIFFS?$/m.test(text)) return "civil";
  return "unknown";
}

export { sideNames } from "./roles";

const PLAINTIFF = "plaintiff|prosecution|petitioner|appellant|claimant";
const DEFENDANT = "defendant|respondent|appellee";
const ROLE_LINE = new RegExp(`^(?:co[- ]?)?(${PLAINTIFF}|${DEFENDANT})s?(?:\\s*\\d+)?$`, "i");
const INLINE_ROLE = new RegExp(`^(.+?),\\s*(?:co[- ]?)?(${PLAINTIFF}|${DEFENDANT})s?$`, "i");
const LABELLED_ROLE = new RegExp(`^(?:co[- ]?)?(${PLAINTIFF}|${DEFENDANT})s?(?:\\s*\\d+)?\\s*:\\s*(.+)$`, "i");
const NOT_A_NAME = /^(v\.?|vs\.?|civil action|criminal action|complaint|[ivx]+\.\s|\d+\.\s)/i;

type Parties = { plaintiffs: string[]; defendants: string[]; counsel: { side: "plaintiff" | "defendant"; name: string }[] };

const sideOf = (word: string): "plaintiff" | "defendant" => (new RegExp(`^(${PLAINTIFF})`, "i").test(word) ? "plaintiff" : "defendant");

/** Splits "A (Represented by C) & B" into names and counsel. */
function readNames(text: string, side: "plaintiff" | "defendant", parties: Parties) {
  for (const match of text.matchAll(/\(\s*(?:represented\s+(?:independently\s+)?by|counsel:?)\s+([^,)]+)/gi)) {
    parties.counsel.push({ side, name: match[1].trim() });
  }
  for (const match of text.matchAll(/\(([^)]+?)\s+representing\)/gi)) {
    for (const name of match[1].split(/\s*(?:,|&|\band\b)\s*/)) if (name) parties.counsel.push({ side, name });
  }
  const names = text
    .replace(/\([^)]*\)/g, "")
    .replace(/,?\s*et al\.?/i, "")
    .split(/\s*&\s*/)
    .map((name) => name.trim().replace(/[.,]$/, ""))
    .filter((name) => name.length > 1 && name.length <= 60);
  parties[side === "plaintiff" ? "plaintiffs" : "defendants"].push(...names);
}

/** Reads the parties from the Case's first post, then from its title. */
export function detectParties(title: string, lines: string[]): Parties {
  const parties: Parties = { plaintiffs: [], defendants: [], counsel: [] };

  const username = lines.map((line) => /^username\s*:\s*(.+)$/i.exec(line)?.[1]).find(Boolean);
  if (username) {
    const client = lines.map((line) => /^who is your client\??\s*:\s*(.+)$/i.exec(line)?.[1]).find(Boolean);
    if (client) {
      parties.plaintiffs.push(client.trim());
      parties.counsel.push({ side: "plaintiff", name: username.trim() });
    } else {
      parties.plaintiffs.push(username.trim());
    }
    return parties;
  }

  for (const [index, line] of lines.entries()) {
    const labelled = LABELLED_ROLE.exec(line);
    if (labelled) {
      readNames(labelled[2], sideOf(labelled[1]), parties);
      continue;
    }
    const inline = INLINE_ROLE.exec(line);
    if (inline && !NOT_A_NAME.test(inline[1])) {
      readNames(inline[1], sideOf(inline[2]), parties);
      continue;
    }
    const role = ROLE_LINE.exec(line);
    const previous = lines[index - 1];
    if (role && previous && !NOT_A_NAME.test(previous) && !ROLE_LINE.test(previous)) {
      readNames(previous, sideOf(role[1]), parties);
    }
  }

  const [left, right] = title
    .replace(/\s*\[\d{4}\].*$/, "")
    .split(/\s+vs?\.?\s+/i)
    .map((part) => part?.trim());
  if (right) {
    if (parties.plaintiffs.length === 0) readNames(left, "plaintiff", parties);
    if (parties.defendants.length === 0) readNames(right, "defendant", parties);
  } else if (left && parties.plaintiffs.length === 0 && !/^(appeal|in re|petition|request)\b/i.test(left)) {
    // Expungement requests and petitions are often titled with just the petitioner's name.
    readNames(left, "plaintiff", parties);
  }
  return parties;
}

export type CasePost = FilingPost & { position: number; postedAt: Date };

type Thread = { title: string; nodeId: number; prefix: string | null };

/**
 * People and Roles detected from the posts, before any admin changes: whoever
 * posted a Decision presides, and the parties come from the filings.
 */
export function detectRoles(
  thread: Thread,
  caseType: CaseType,
  parties: Parties,
  posts: CasePost[],
  filings: Map<number, Filing>,
  decisionIds: Set<number>,
  directory: PeopleDirectory,
): CaseRole[] {
  const result: CaseRole[] = [];
  const add = (name: string, role: Role, author?: { authorId: number; authorName: string }) => {
    const byName = posts.find((post) => post.authorName.toLowerCase() === name.toLowerCase());
    const found = author ? personForAuthor(directory, author) : byName ? personForAuthor(directory, byName) : personByName(directory, name);
    for (const person of holdersOf(directory, found)) {
      const holder: CaseRole = { person: person ?? null, name: person?.displayName ?? name, role };
      const isCourt = isCourtRole(role);
      // A party keeps their first role; a judge is listed whatever else they did.
      if (!result.some((existing) => isSameHolder(existing, holder) && (isCourtRole(existing.role)) === isCourt)) result.push(holder);
    }
  };

  const judge = judicialRole(thread.nodeId);
  for (const post of posts) if (decisionIds.has(post.postId)) add(post.authorName, judge, post);

  const roles = partyRoles(caseType);
  for (const name of parties.plaintiffs) add(name, roles.plaintiff);
  for (const name of parties.defendants) add(name, roles.defendant);
  for (const { side, name } of parties.counsel) add(name, side === "plaintiff" ? "plaintiff_counsel" : "defendant_counsel");

  // Whoever filed the complaint or the answer speaks for that side.
  const firstOf = (types: Filing["type"][]) => posts.find((post) => types.includes(filings.get(post.postId)!.type));
  const filer = posts[0];
  if (filer) add(filer.authorName, "plaintiff_counsel", filer);
  const answer = firstOf(["answer", "plea"]);
  if (answer) add(answer.authorName, "defendant_counsel", answer);

  for (const post of posts) {
    const filing = filings.get(post.postId)!;
    if (filing.type === "testimony") add(post.authorName, "witness", post);
    if (filing.type === "brief" && /amicus/i.test(filing.detail ?? "")) add(post.authorName, "amicus_curiae", post);
  }
  return result;
}

/** Saved Roles, with Person IDs and names matched to the Persons they refer to. */
export function resolveRoles(entries: RoleEntry[], directory: PeopleDirectory): CaseRole[] {
  const result: CaseRole[] = [];
  for (const entry of entries) {
    const found = "personId" in entry ? personById(directory, entry.personId) : personByName(directory, entry.name);
    for (const person of holdersOf(directory, found)) {
      const holder: CaseRole = { person: person ?? null, name: person?.displayName ?? ("name" in entry ? entry.name : `Person ${entry.personId}`), role: entry.role };
      if (!result.some((existing) => existing.role === holder.role && isSameHolder(existing, holder))) result.push(holder);
    }
  }
  return result;
}

/** The Persons a Case may refer to, to load before describing it. */
export function peopleWanted(
  thread: Thread,
  firstPost: BbNode[] | undefined,
  posts: { authorId: number; authorName: string }[],
  corrections: ThreadCorrections,
) {
  const lines = firstPost ? headingLines(firstPost, 16) : [];
  const parties = detectParties(thread.title, lines);
  const saved = corrections.roles ?? [];
  return {
    personIds: saved.flatMap((entry) => ("personId" in entry ? [entry.personId] : [])),
    forumUserIds: posts.map((post) => post.authorId),
    names: [
      ...parties.plaintiffs,
      ...parties.defendants,
      ...parties.counsel.map((item) => item.name),
      ...posts.filter((post) => !post.authorId).map((post) => post.authorName),
      ...saved.flatMap((entry) => ("name" in entry ? [entry.name] : [])),
    ],
  };
}

/** The side a post's author speaks for: their own party Role first, then the court. */
function sideOfAuthor(roles: CaseRole[], directory: PeopleDirectory, post: { authorId: number; authorName: string }): Side | null {
  const person = personForAuthor(directory, post);
  const author: CaseRole = { person: person ?? null, name: post.authorName, role: "witness" };
  const own = roles.filter((item) => isSameHolder(item, author));
  const party = own.find((item) => !isCourtRole(item.role));
  if (party) return roleSide(party.role);
  return own.length ? "court" : null;
}

/** Forum user IDs of the people presiding over a Case. */
export function courtForumIds(roles: CaseRole[]) {
  return new Set(roles.flatMap((item) => (item.person && isCourtRole(item.role) ? item.person.forumUserIds : [])));
}

export type CaseFiling = Filing & { detected: Filing; isCorrected: boolean; side: Side | null };

export type CaseDescription = {
  caseType: CaseType;
  detectedCaseType: CaseType;
  isCaseTypeCorrected: boolean;
  roles: CaseRole[];
  detectedRoles: CaseRole[];
  isRolesCorrected: boolean;
  filings: Map<number, CaseFiling>;
  links: CaseLinks;
  /** Links as detected, before admin Corrections. */
  detectedAnswers: Map<number, number>;
  filedAt: Date | null;
  decidedAt: Date | null;
  /** When the prefix says the Case is over, the time of its last post. */
  closedAt: Date | null;
  outcome: Outcome;
  detectedOutcome: Outcome;
  isOutcomeCorrected: boolean;
  /** Money and jail time the latest Decision orders. */
  awards: string[];
  decisionPostId: number | null;
  claims: ClaimsSummary | null;
  cited: Map<number, CitedDocuments>;
  exhibits: Map<number, Exhibit[]>;
  appealOf: AppealOf | null;
  detectedAppealOf: AppealOf | null;
  isAppealOfCorrected: boolean;
};

const correctedAppeal = (threadId: number | null): AppealOf | null =>
  threadId === null ? null : { threadId, postId: null, caseNumber: null };

const CLOSED_PREFIX = /dismissed|adjourned|denied|accepted|granted|closed|settled|withdrawn/i;

/** "For the Prosecution", "Guilty", "Dismissed" and so on. */
export function outcomeLabel(outcome: Outcome, caseType: CaseType): string {
  if (outcome === "plaintiff" || outcome === "defendant") return `For the ${sideNames(caseType)[outcome]}`;
  return OUTCOMES[outcome];
}

/**
 * Everything WebCite works out about a Case: its type, its people and the
 * kind and side of each filing. Admin Corrections take priority.
 */
export function describeCase(
  thread: Thread,
  posts: (Omit<CasePost, "nodes"> & { nodes: BbNode[] })[],
  corrections: ThreadCorrections,
  decisionIds: Set<number>,
  directory: PeopleDirectory,
): CaseDescription {
  const lines = posts[0] ? headingLines(posts[0].nodes, 16) : [];
  const detectedType = detectCaseType(thread, lines);
  const caseType = corrections.caseType ?? detectedType;
  const savedRoles = corrections.roles ? resolveRoles(corrections.roles, directory) : null;
  const deciders = new Set(posts.filter((post) => decisionIds.has(post.postId) && post.authorId).map((post) => post.authorId));
  const presiding = savedRoles ? courtForumIds(savedRoles) : deciders;
  const detectedFilings = detectFilings(posts, forumKindOf(thread.nodeId, thread.prefix), presiding);
  const parties = detectParties(thread.title, lines);
  const detectedRoles = detectRoles(thread, caseType, parties, posts, detectedFilings, decisionIds, directory);
  const roles = savedRoles ?? detectedRoles;

  const filings = new Map<number, CaseFiling>();
  for (const post of posts) {
    const corrected = corrections.filingTypes.get(post.postId);
    const detected = detectedFilings.get(post.postId)!;
    const filing = corrected ?? detected;
    // Court filings are the court's; otherwise a person's party Role comes before presiding.
    const side: Side | null = COURT_FILINGS.has(filing.type) ? "court" : sideOfAuthor(roles, directory, post);
    filings.set(post.postId, { ...filing, detected, isCorrected: Boolean(corrected), side });
  }
  const linkPosts = posts.map((post) => ({ postId: post.postId, nodes: post.nodes, side: filings.get(post.postId)!.side }));
  const links = linkFilings(linkPosts, filings, corrections.answers);
  const detectedAnswers = corrections.answers.size ? linkFilings(linkPosts, filings).answers : links.answers;

  const decision = posts.findLast((post) => decisionIds.has(post.postId));
  const deciding = decision ? decidingText(decision.nodes) : null;
  const sides = {
    plaintiffs: roles.filter((item) => roleSide(item.role) === "plaintiff").map((item) => item.name),
    defendants: roles.filter((item) => roleSide(item.role) === "defendant").map((item) => item.name),
  };
  const detectedOutcome = detectOutcome(deciding, thread.prefix, sides, caseType === "appeal");
  const ownNumbers = new Set(caseNumbersIn(thread.title));
  const detectedAppealOf = caseType === "appeal" && posts[0] ? detectAppealOf(posts[0].nodes, thread.title) : null;
  const complaint = posts.find((post) => ["complaint", "appeal"].includes(filings.get(post.postId)!.type));

  return {
    caseType,
    detectedCaseType: detectedType,
    isCaseTypeCorrected: Boolean(corrections.caseType),
    roles,
    detectedRoles,
    isRolesCorrected: Boolean(savedRoles),
    filings,
    links,
    detectedAnswers,
    filedAt: posts[0]?.postedAt ?? null,
    decidedAt: decision?.postedAt ?? null,
    closedAt: CLOSED_PREFIX.test(thread.prefix ?? "") ? (posts.at(-1)?.postedAt ?? null) : null,
    outcome: corrections.outcome ?? detectedOutcome,
    detectedOutcome,
    isOutcomeCorrected: Boolean(corrections.outcome),
    awards: deciding ? detectAwards(deciding) : [],
    decisionPostId: decision?.postId ?? null,
    claims: complaint ? detectClaims(complaint.nodes) : null,
    cited: new Map(
      posts.map((post) => {
        const found = citedIn(post.nodes);
        // A Case's own number appears in its filings' headings; it isn't a citation.
        return [post.postId, { ...found, caseNumbers: found.caseNumbers.filter((number) => !ownNumbers.has(number)) }];
      }),
    ),
    exhibits: new Map(posts.map((post) => [post.postId, exhibitsIn(post.nodes)])),
    appealOf: corrections.appealOf !== undefined ? correctedAppeal(corrections.appealOf) : detectedAppealOf,
    detectedAppealOf,
    isAppealOfCorrected: corrections.appealOf !== undefined,
  };
}
