export type CardStyle = "assent" | "deny" | "filing" | "ruling" | "staff";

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
  card?: { title: string; style: CardStyle };
};

const card = (title: string, style: CardStyle): TagSpec => ({
  kind: "container",
  card: { title, style },
});

// Card titles and styles are provisional until compared with the forum.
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

  case: card("Case Filing", "filing"),
  answer: card("Answer to Complaint", "filing"),
  plea: card("Plea", "filing"),
  opening: card("Opening Statement", "filing"),
  closing: card("Closing Statement", "filing"),
  testimony: card("Testimony", "filing"),
  brief: card("Brief", "filing"),
  motion: card("Motion", "filing"),
  summons: card("Writ of Summons", "filing"),
  response: card("Response", "filing"),
  evidence: card("Evidence", "filing"),
  appeal: card("Appeal", "filing"),
  objection: card("Objection", "deny"),
  denied: card("Denied", "deny"),
  accepted: card("Accepted", "ruling"),
  order: card("Court Order", "ruling"),
  warrant: card("Warrant", "ruling"),
  verdict: card("Verdict", "ruling"),
  sign: card("Presidential Assent", "assent"),
  veto: card("Presidential Veto", "deny"),
  ownerveto: card("Staff Decision", "staff"),
};

/** List items are only recognized inside a list. */
export const LIST_ITEM = "*";

export function tagSpec(name: string): TagSpec | undefined {
  return Object.hasOwn(TAGS, name) ? TAGS[name] : undefined;
}
