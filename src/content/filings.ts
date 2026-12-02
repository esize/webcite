import { type BbNode, plainText } from "@/bbcode/parse";

/**
 * Filing types, from the Courts' Templates, Motions, Objections and Court
 * Orders guides, plus headings that are common in real Cases.
 */
export const FILING_TYPES = {
  complaint: "Complaint",
  appeal: "Appeal",
  answer: "Answer to Complaint",
  plea: "Plea",
  motion: "Motion",
  objection: "Objection",
  response: "Response",
  evidence: "Evidence",
  witness_list: "Witness List",
  interrogatory: "Interrogatories",
  representation: "Proof of Representation",
  attendance: "Attendance",
  address: "Address to the Court",
  opening: "Opening Statement",
  examination: "Witness Examination",
  testimony: "Testimony",
  closing: "Closing Statement",
  brief: "Brief",
  summons: "Writ of Summons",
  order: "Court Order",
  warrant: "Warrant",
  notice: "Court Notice",
  verdict: "Verdict",
  other: "Other",
} as const;

export type FilingType = keyof typeof FILING_TYPES;
export type Filing = { type: FilingType; detail: string | null };

/** Filing types that come from the court rather than a party. */
export const COURT_FILINGS = new Set<FilingType>(["summons", "order", "warrant", "notice", "verdict"]);

/** Motions named "Motion for …" rather than "Motion to …". */
const MOTIONS_FOR = new Set(["Summary Judgement", "Default Judgement", "Emergency Injunction", "Judgement as a Matter of Law"]);

export const MOTIONS = [
  "Dismiss",
  "Nolle Prosequi",
  "Compel",
  "Reconsider",
  "Recuse",
  "Strike",
  "Summary Judgement",
  "Waive Filing Fees",
  "Default Judgement",
  "Amend",
  "Emergency Injunction",
  "Extend",
  "Intervene",
  "Vacate Default",
  "Judgement as a Matter of Law",
  "Correct Errors",
  "Impeach",
  "Continue",
  "Withdraw",
];

export const OBJECTIONS = [
  "Breach of Procedure",
  "Relevance",
  "Improper Evidence",
  "Speculation",
  "Hearsay",
  "Perjury",
  "Asked and Answered",
  "Arguing with the Witness",
  "Leading Questions",
  "Compound Question",
  "Ambiguous",
  "Calls for a Conclusion",
  "Non-responsive",
  "Narrative",
  "Nothing Pending",
  "Incompetent",
  "Assumes Facts Not in Evidence",
  "Argumentative",
  "Foundation",
  "Counsel Is Testifying",
  "Inflammatory",
  "Fruit of the Poisonous Tree",
  "Privilege",
  "Badgering",
];

/** Card tags from the Templates guide, used when the heading says nothing more. */
const TAG_TYPES: Record<string, FilingType> = {
  case: "complaint",
  appeal: "appeal",
  answer: "answer",
  plea: "plea",
  motion: "motion",
  objection: "objection",
  response: "response",
  evidence: "evidence",
  opening: "opening",
  testimony: "testimony",
  closing: "closing",
  brief: "brief",
  summons: "summons",
  order: "order",
  warrant: "warrant",
  verdict: "verdict",
};

const COURT_HEADER = /^(in the\b.*\bcourt\b|.*commonwealth of redmont$|.*court of (democracycraft|redmont)$)/i;

const titleCase = (text: string) =>
  text
    .toLowerCase()
    .replace(/\b([a-z])/g, (letter) => letter.toUpperCase())
    .replace(/\b(Of|To|For|The|A|An|In|On|And|As|With|Not)\b/g, (word) => word.toLowerCase())
    .replace(/^./, (letter) => letter.toUpperCase());

const simplify = (text: string) => text.toLowerCase().replace(/judgment/g, "judgement").replace(/[^a-z]/g, "");

/** Matches a known name, ignoring case, spacing and "judgment" spelling. */
function known(names: string[], text: string): string | null {
  const wanted = simplify(text);
  if (!wanted) return null;
  return names.find((name) => wanted.startsWith(simplify(name))) ?? null;
}

/** The first lines under the court header, without links or images. */
export function headingLines(nodes: BbNode[], count = 6): string[] {
  return plainText(nodes)
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line && !/^https?:\/\//i.test(line) && !COURT_HEADER.test(line))
    .slice(0, count);
}

function cardTag(nodes: BbNode[]): string | null {
  for (const node of nodes) {
    if (node.type !== "tag" || node.name === "quote") continue;
    if (Object.hasOwn(TAG_TYPES, node.name)) return node.name;
    const inner = cardTag(node.children);
    if (inner) return inner;
  }
  return null;
}

const clip = (text: string) => (text.length > 60 ? `${text.slice(0, 59)}…` : text);

const RULING_WORD = /\b(granted|denied|sustained|overruled)\b/i;

export const RESULTS = ["Granted", "Denied", "Sustained", "Overruled"] as const;
export type Result = (typeof RESULTS)[number];

const RESULT_WORD = /\b(grant(?:ed|ing|s)?|den(?:y|ied|ies|ying)|sustain(?:ed|ing|s)?|overrul(?:e|ed|es|ing))\b/i;

/** The first Result a judge's words give, such as "I will be denying the motion" → Denied. */
export function resultIn(text: string): Result | null {
  const word = RESULT_WORD.exec(text)?.[1].toLowerCase();
  if (!word) return null;
  if (word.startsWith("grant")) return "Granted";
  if (word.startsWith("den")) return "Denied";
  if (word.startsWith("sustain")) return "Sustained";
  return "Overruled";
}

/** An Order's Result, if its detail is one. */
export const resultOf = (filing: Filing): Result | null =>
  filing.type === "order" ? (RESULTS.find((result) => result === filing.detail) ?? null) : null;

function motionName(rest: string): string | null {
  const name = known(MOTIONS, rest);
  if (!name) return null;
  return `Motion ${MOTIONS_FOR.has(name) ? "for" : "to"} ${name}`;
}

/** Looks for a known subtype on the heading, then in the lines and text after it. */
function subtype(names: string[], rest: string, following: string[], text: string): string | null {
  for (const candidate of [rest, ...following]) {
    const name = known(names, candidate);
    if (name) return name;
  }
  const start = simplify(text.slice(0, 300));
  return names.find((name) => start.includes(simplify(name))) ?? null;
}

function fromHeading(heading: string, following: string[], text: string): Filing | null {
  const line = heading.replace(/[.:]+$/, "").trim();
  const upper = line.toUpperCase();

  // Short Orders such as "Granted.", "Objection sustained." or "Extension granted."
  if (line.length <= 60 && RULING_WORD.test(line) && text.length < 400 && !/^(MOTION|OBJECTION) (TO|FOR)\b/.test(upper)) {
    return { type: "order", detail: titleCase(RULING_WORD.exec(line)![1]) };
  }
  if (/^(CIVIL|CRIMINAL) ACTION\b/.test(upper)) return { type: "complaint", detail: titleCase(line.split(/\s+/).slice(0, 2).join(" ")) };
  if (/^(CASE FILING|COMPLAINT|LAWSUIT)\b/.test(upper)) return { type: "complaint", detail: null };
  if (/EXPUNGE?MENT/.test(upper) && !/^(MOTION|RESPONSE|OBJECTION)/.test(upper)) return { type: "complaint", detail: "Expungement Request" };
  if (/^ANSWER TO (THE )?(CIVIL |CRIMINAL )?(COMPLAINT|ACTION|CASE)/.test(upper)) return { type: "answer", detail: null };
  if (/^(ENTRY OF )?PLEA\b/.test(upper)) return { type: "plea", detail: null };
  if (/^(RESPONSE|REPLY|COUNTER|ANSWER|REBUTTAL)\b.*\b(OBJECTION|MOTION)/.test(upper) || /^(RESPONSE|REPLY|REBUTTAL)\b/.test(upper)) {
    return { type: "response", detail: clip(titleCase(line)) };
  }
  if (/^OBJECTION\b/.test(upper)) {
    const rest = line.replace(/^objection\s*[-–—:,]*\s*(your hono(u)?rs?\s*[-–—:,]*)?\s*/i, "");
    return { type: "objection", detail: subtype(OBJECTIONS, rest, following, text) };
  }
  if (/^EMERGENCY INJUNCTION/.test(upper)) return { type: "motion", detail: "Motion for Emergency Injunction" };
  if (/^(EMERGENCY )?MOTION\b/.test(upper)) {
    const rest = line.replace(/^(emergency\s+)?motion\s*(to|for|of)?\s*/i, "");
    const name = motionName(rest) ?? following.map(motionName).find(Boolean) ?? null;
    return { type: "motion", detail: name ?? (rest ? clip(titleCase(line)) : null) };
  }
  if (/^OPENING STATEMENT/.test(upper)) return { type: "opening", detail: null };
  if (/^CLOSING STATEMENT/.test(upper)) return { type: "closing", detail: null };
  if (/^(WITNESS )?TESTIMONY\b/.test(upper)) return { type: "testimony", detail: null };
  if (/^(DIRECT|CROSS|RE-?DIRECT|RE-?CROSS)[- ]?EXAMINATION|^(FOLLOW[- ]?UP )?QUESTIONS?\b(?! (FOR|TO) THE COURT)/.test(upper)) {
    return { type: "examination", detail: null };
  }
  if (/^(AMICUS|APPELLANT|APPELLEE|PETITIONER|RESPONDENT|LEGAL|SENTENCING|DAMAGES)?['’S\s]*BRIEF\b/.test(upper)) {
    return { type: "brief", detail: clip(titleCase(line)) };
  }
  if (/^(ANSWERS? TO )?INTERROGATOR/.test(upper)) return { type: "interrogatory", detail: null };
  if (/^WITNESS(ES)?( LIST)?$/.test(upper)) return { type: "witness_list", detail: null };
  if (/^((ADDITIONAL|SUPPORTING|NEW) )?(EVIDENCE|EXHIBITS?|DISCOVERY)\b/.test(upper)) return { type: "evidence", detail: null };
  if (/^(PROOF OF REPRESENTATION|NOTICE OF (APPEARANCE|REPRESENTATION))/.test(upper)) return { type: "representation", detail: null };
  if (/^(WRIT OF )?SUMMONS\b/.test(upper)) return { type: "summons", detail: null };
  if (/WARRANT$/.test(upper)) return { type: "warrant", detail: titleCase(line) };
  if (/^CASE (IS )?DISMISSED\b/.test(upper)) return { type: "order", detail: "Dismissal" };
  if (/^(WRIT OF|COURT ORDER|ORDER\b|SUBPOENA|CONTEMPT OF COURT|PERMANENT INJUNCTION|INJUNCTION\b)/.test(upper)) {
    return { type: "order", detail: clip(titleCase(line)) };
  }
  if (/^(VERDICT|FINAL VERDICT|JUDGE?MENT|FINAL JUDGE?MENT|DECISION ON APPEAL|OPINION OF THE COURT)\b|^IN A \d+[-–]\d+ DECISION/.test(upper)) return { type: "verdict", detail: null };
  if (/^(NOTICE OF )?APPEAL\b|^IN RE\b/.test(upper)) return { type: "appeal", detail: null };
  if (/^((I AM|WE ARE|THE [A-Z ]{3,30} (IS|ARE)) )?PRESENT\b/.test(upper)) return { type: "attendance", detail: null };
  if (/^(YOUR HONOU?RS?|YOU'?RE HONOU?R|MAY IT PLEASE THE COURT|GOOD (MORNING|AFTERNOON|EVENING),? YOUR HONOU?R)\b/.test(upper)) {
    return { type: "address", detail: null };
  }
  return null;
}

export type FilingContext = { isFirstPost: boolean; forumKind: "appeal" | "petition" | "case" };

/** Detects what kind of filing a post is: its heading first, then its card tag. */
export function detectFiling(nodes: BbNode[], context: FilingContext): Filing {
  const lines = headingLines(nodes, 4);
  const text = plainText(nodes).trim();
  // Only the first two lines can be a heading; later ones may hold its subtype.
  for (const [index, line] of lines.slice(0, 2).entries()) {
    const found = fromHeading(line, lines.slice(index + 1), text);
    if (found) return context.isFirstPost && found.type === "complaint" ? withForum(found, context) : found;
  }

  const tag = cardTag(nodes);
  if (tag) return { type: TAG_TYPES[tag], detail: null };
  if (context.isFirstPost) return withForum({ type: "complaint", detail: null }, context);
  return { type: "other", detail: null };
}

function withForum(filing: Filing, context: FilingContext): Filing {
  if (context.forumKind === "appeal") return { type: "appeal", detail: null };
  if (context.forumKind === "petition" && !filing.detail) return { type: "complaint", detail: "Petition" };
  return filing;
}

export type FilingPost = { postId: number; authorId: number; authorName: string; nodes: BbNode[] };

/**
 * Detects every filing in a Case. Anyone who posts summonses, orders,
 * warrants or verdicts, or is a known Judicial Officer, is treated as the
 * court, so their other posts become Orders, such as "Granted", or court notices.
 */
export function detectFilings(
  posts: FilingPost[],
  forumKind: FilingContext["forumKind"],
  officerIds: Set<number>,
): Map<number, Filing> {
  const filings = new Map(posts.map((post, index) => [post.postId, detectFiling(post.nodes, { isFirstPost: index === 0, forumKind })]));
  const court = new Set(officerIds);
  for (const post of posts) {
    const { type, detail } = filings.get(post.postId)!;
    const isNamedOrder = type === "order" && !RULING_WORD.test(detail ?? "");
    if (post.authorId && (type === "summons" || type === "warrant" || type === "verdict" || isNamedOrder)) court.add(post.authorId);
  }
  for (const post of posts) {
    const filing = filings.get(post.postId)!;
    if (!court.has(post.authorId) || (filing.type !== "other" && filing.type !== "address")) continue;
    const result = resultIn(plainText(post.nodes).slice(0, 300));
    filings.set(post.postId, result ? { type: "order", detail: result } : { type: "notice", detail: null });
  }
  return filings;
}

/** "Motion to Dismiss", "Objection: Relevance", "Order: Granted", or the type's name. */
export function filingLabel(filing: Filing): string {
  if (!filing.detail) return FILING_TYPES[filing.type];
  if (filing.type === "objection") return `Objection: ${filing.detail}`;
  if (resultOf(filing)) return `Order: ${filing.detail}`;
  if (filing.type === "complaint" && /action$/i.test(filing.detail)) return `Complaint (${filing.detail})`;
  return filing.detail;
}
