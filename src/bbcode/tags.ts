/** Matches the forum's card classes, such as `card-summons_bbcode`. */
export type CardStyle = "approve" | "deny" | "ownerveto" | "sign" | "summons" | "verdict" | "veto";

export type CardIcon = "check" | "circle-x" | "crown" | "gavel" | "signature" | "x";

type TagKind =
  /** Formatting that can be split across lines, such as bold or color. */
  | "inline"
  /** Kept whole on its line, such as a link or mention. */
  | "atomic"
  /** Content is not parsed, such as code or an image URL. */
  | "raw"
  /** Contains other blocks, such as a quote or court card. */
  | "container"
  /** A single block, such as a list or table. */
  | "block"
  /** Has no content, such as a horizontal rule. */
  | "void";

type TagSpec = {
  kind: TagKind;
  /** Lays out its content as a block, such as centered text. */
  isBlockLayout?: boolean;
  card?: { title: string; style: CardStyle; icon?: CardIcon };
};

const card = (title: string, style: CardStyle, icon?: CardIcon): TagSpec => ({
  kind: "container",
  card: { title, style, icon },
});

// Titles, styles and icons match the forum's own HTML for each tag.
export const TAGS: Readonly<Record<string, TagSpec>> = {
  b: { kind: "inline" },
  i: { kind: "inline" },
  u: { kind: "inline" },
  s: { kind: "inline" },
  sub: { kind: "inline" },
  sup: { kind: "inline" },
  color: { kind: "inline" },
  font: { kind: "inline" },
  size: { kind: "inline" },
  red: { kind: "inline" },
  green: { kind: "inline" },
  left: { kind: "inline", isBlockLayout: true },
  center: { kind: "inline", isBlockLayout: true },
  right: { kind: "inline", isBlockLayout: true },
  justify: { kind: "inline", isBlockLayout: true },
  indent: { kind: "inline", isBlockLayout: true },

  url: { kind: "atomic" },
  email: { kind: "atomic" },
  user: { kind: "atomic" },
  usergroup: { kind: "atomic" },
  ispoiler: { kind: "atomic" },

  icode: { kind: "raw" },
  plain: { kind: "raw" },
  img: { kind: "raw" },
  media: { kind: "raw" },
  embed: { kind: "raw" },
  attach: { kind: "raw" },
  code: { kind: "raw" },
  php: { kind: "raw" },
  html: { kind: "raw" },

  quote: { kind: "container" },
  spoiler: { kind: "container" },
  spolier: { kind: "container" },
  heading: { kind: "block" },
  list: { kind: "block" },
  table: { kind: "block" },
  tr: { kind: "block" },
  td: { kind: "block" },
  th: { kind: "block" },
  hr: { kind: "void" },

  case: card("Case Filing", "summons"),
  answer: card("Answer to Complaint", "summons"),
  plea: card("Plea", "summons"),
  opening: card("Opening Statement", "summons"),
  closing: card("Closing Statement", "summons"),
  testimony: card("Testimony", "summons"),
  brief: card("Brief", "summons"),
  motion: card("Motion", "summons"),
  summons: card("Writ of Summons", "summons"),
  response: card("Response", "summons"),
  evidence: card("Evidence", "summons"),
  appeal: card("Appeal", "summons"),
  objection: card("Objection", "deny"),
  denied: card("Denied", "deny", "x"),
  accepted: card("Accepted", "approve", "check"),
  order: card("Court Order", "verdict"),
  warrant: card("Warrant", "verdict"),
  verdict: card("Verdict", "verdict", "gavel"),
  sign: card("Presidential Assent", "sign", "signature"),
  veto: card("Veto", "veto", "circle-x"),
  ownerveto: card("Owner Veto", "ownerveto", "crown"),
};

/** List items are only recognized inside a list. */
export const LIST_ITEM = "*";

export function tagSpec(name: string): TagSpec | undefined {
  return Object.hasOwn(TAGS, name) ? TAGS[name] : undefined;
}
