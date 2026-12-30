import { Extension, type Extensions, getSchema, Mark, mergeAttributes, Node } from "@tiptap/core";
import { isChangeOrigin } from "@tiptap/extension-collaboration";
import type { Node as PmNode, Schema } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import StarterKit from "@tiptap/starter-kit";
import { TAGS } from "@/bbcode/tags";
import { DRAFT_COLORS } from "./colors";
import { EXHIBIT_MENTION, exhibitNumber, formatExhibit } from "./exhibits";
import { isTownKey } from "@/content/towns";
import { isDivision } from "./legislation";
import { isChange, trackChanges } from "./track-changes";
import { syncParties } from "./parties";

/** Court card tags a Draft can be wrapped in, such as `[motion]`. */
export const CARD_TAGS = Object.entries(TAGS)
  .filter(([, spec]) => spec.card)
  .map(([name]) => name);

export const ALIGNMENTS = ["left", "center", "right"] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

/** Left, centred or right-aligned paragraphs and headings, as `[CENTER]` and `[RIGHT]`. */
const Align = Extension.create({
  name: "align",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          align: {
            default: "left",
            parseHTML: (element) => (ALIGNMENTS.find((value) => value === element.style.textAlign) ?? "left"),
            renderHTML: (attributes) => (attributes.align === "left" ? {} : { style: `text-align: ${attributes.align}` }),
          },
        },
      },
    ];
  },
});

const FORUM_COLOR_NAMES = new Map<string, string>(Object.entries(DRAFT_COLORS).map(([name, value]) => [value, name]));

/** Text colour, as `[COLOR=…]`. Used for amendments and for admitting or denying facts. */
export const TextColor = Mark.create({
  name: "textColor",
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) => element.style.color || null,
        renderHTML: (attributes) => {
          if (!attributes.color) return {};
          // The editor shows forum colours in a version readable in light and dark mode.
          const name = FORUM_COLOR_NAMES.get(String(attributes.color));
          return { style: `color: ${attributes.color}`, ...(name && { "data-draft-color": name }) };
        },
      },
    };
  },
  parseHTML() {
    return [{ tag: "span[style*=color]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", HTMLAttributes, 0];
  },
});

export const FIELD_KEYS = [
  "court",
  "court_name",
  "case_name",
  "case_number",
  "plaintiff",
  "defendant",
  "filer",
  "day",
  "month",
  "year",
  "filing",
  "office",
  "charge",
  "claim",
  "sentence",
  "text",
] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];

/** Choices a field offers when its template doesn't set its own. */
const DEFAULT_CHOICES: Partial<Record<FieldKey, string[]>> = {
  court: ["SUPREME", "FEDERAL", "DISTRICT"],
  court_name: ["Supreme Court", "Federal Court", "District Court"],
  office: ["Representative", "Senator"],
};

/** The choices a field is filled in from, or none when it takes any text. */
export function fieldChoices(attrs: { key?: unknown; options?: unknown }): string[] {
  if (Array.isArray(attrs.options)) return attrs.options.filter((option): option is string => typeof option === "string");
  return DEFAULT_CHOICES[attrs.key as FieldKey] ?? [];
}

/** What an empty field shows until it's filled in, when the template didn't set a label. */
export const DEFAULT_LABELS: Record<FieldKey, string> = {
  court: "court",
  court_name: "court name",
  case_name: "case name",
  case_number: "case number",
  plaintiff: "plaintiff",
  defendant: "defendant",
  filer: "your name",
  day: "day",
  month: "month",
  year: "year",
  filing: "the filing",
  office: "Representative or Senator",
  charge: "charge",
  claim: "claim",
  sentence: "sentence",
  text: "text",
};

/**
 * A Fill-in field: text marked as filled in from the Case or the Reader, such
 * as the court or the date. An empty field holds its label, shown greyed out,
 * which typing replaces. Dates left empty become the date the Draft is copied,
 * and anything else still empty is copied as "(label)". A capitals field shows
 * and copies its text in capitals, keeping it as typed. A charge field lists
 * the Criminal Code Act's crimes to choose from, and a claim field the Redmont
 * Civil Code Act's violations. A sentence field takes the penalty of each
 * crime charged.
 */
export const Field = Mark.create({
  name: "field",
  keepOnSplit: false,
  addAttributes() {
    return {
      key: { default: "text", parseHTML: (element) => element.getAttribute("data-field") },
      label: { default: "", parseHTML: (element) => element.getAttribute("data-label") ?? "" },
      /** Whether the field still holds its label, waiting to be filled in. */
      empty: { default: false, parseHTML: (element) => element.hasAttribute("data-empty") },
      /** Choices to pick from, or null for the field's usual ones. An empty list takes any text. */
      options: { default: null, parseHTML: () => null },
      /** Fill with the Reader's Name for filings when there is no Case, as in a complaint. */
      fallback: { default: null, parseHTML: (element) => element.getAttribute("data-fallback") },
      /** Always in capitals, such as "MOTION TO COMPEL", however it is typed. */
      caps: { default: false, parseHTML: (element) => element.hasAttribute("data-caps") },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-field]" }];
  },
  renderHTML({ mark }) {
    const { key, label, empty, caps } = mark.attrs;
    return [
      "span",
      {
        "data-field": key,
        "data-label": label,
        ...(empty && { "data-empty": "" }),
        ...(caps && { "data-caps": "", style: "text-transform: uppercase" }),
        class: empty ? "draft-field draft-field-empty" : "draft-field",
        ...(empty && { title: `Fill in: ${label}` }),
      },
      0,
    ];
  },
});

export const ANSWERS = ["admit", "deny", "neither"] as const;
export type AnswerMark = (typeof ANSWERS)[number];

/**
 * Affirm, Deny or Neither on a paragraph of an Answer, copied as "AFFIRMS
 * that …" with the word in bold green, red or yellow, as Court Rule 3.2 and
 * the forum's practice have it. A claim answered in part is split into
 * separate affirmed and denied paragraphs, since courts reject "in part".
 */
const Answer = Extension.create({
  name: "answer",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph"],
        attributes: {
          answer: {
            default: null,
            parseHTML: (element) => ANSWERS.find((value) => value === element.getAttribute("data-answer")) ?? null,
            renderHTML: (attributes) => (attributes.answer ? { "data-answer": attributes.answer } : {}),
          },
        },
      },
    ];
  },
});

/** A court card, such as `[motion]…[/motion]`, holding other blocks. */
export const Card = Node.create({
  name: "card",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return {
      tag: {
        default: "motion",
        parseHTML: (element) => element.getAttribute("data-card"),
        renderHTML: (attributes) => ({ "data-card": attributes.tag }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "section[data-card]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["section", mergeAttributes(HTMLAttributes, { class: "draft-card" }), 0];
  },
});

/**
 * An exhibit: a spoiler titled with its number, such as `[SPOILER="P-001"]`,
 * holding an image or other evidence.
 */
export const Exhibit = Node.create({
  name: "exhibit",
  group: "block",
  content: "block+",
  defining: true,
  isolating: true,
  addAttributes() {
    return { title: { default: "P-001" } };
  },
  parseHTML() {
    return [
      {
        tag: "section[data-exhibit]",
        contentElement: ".draft-exhibit-body",
        getAttrs: (element) => ({ title: element.getAttribute("data-exhibit") ?? "Exhibit" }),
      },
    ];
  },
  renderHTML({ node }) {
    const title = String(node.attrs.title);
    return [
      "section",
      { class: "draft-exhibit", "data-exhibit": title },
      ["div", { class: "draft-exhibit-title", contenteditable: "false", "data-exhibit-title": "", title: "Click to rename" }, title],
      ["div", { class: "draft-exhibit-body" }, 0],
    ];
  },
});

/**
 * A change in an amendment bill: text added, removed or reworded, copied in
 * green, red or yellow as the Legislative Standards Act requires.
 */
export const Change = Mark.create({
  name: "change",
  inclusive: false,
  addAttributes() {
    return {
      kind: {
        default: "added",
        parseHTML: (element) => {
          const value = element.getAttribute("data-change");
          return isChange(value) ? value : "added";
        },
        renderHTML: (attributes) => ({ "data-change": attributes.kind }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-change]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", HTMLAttributes, 0];
  },
});

type Later = { threadId: number; title: string };

const laterAmendments = (value: unknown): Later[] =>
  Array.isArray(value)
    ? value.filter((item): item is Later => typeof item?.title === "string" && typeof item?.threadId === "number")
    : [];

/**
 * Part of an Act restated in an amendment bill, from its Latest Forum Text.
 * Edits inside it are marked as changes instead of rewriting the Act's text.
 */
export const Amendment = Node.create({
  name: "amendment",
  group: "block",
  content: "block+",
  defining: true,
  isolating: true,
  addAttributes() {
    return {
      /** The amended Act's thread, so its text can be opened again to change. */
      threadId: { default: null },
      title: { default: "" },
      url: { default: "" },
      label: { default: "" },
      /** Which piece of the Act this is, in order, as labels can repeat. */
      index: { default: null },
      later: { default: [] },
      /** A new Section added to the Act, rather than part of it restated. */
      adds: { default: false },
      /** For an added Section, the number of the Section it follows. */
      after: { default: null },
      before: { default: [], rendered: false },
      afterContext: { default: [], rendered: false },
    };
  },
  parseHTML() {
    return [{ tag: "section[data-amendment]", contentElement: ".draft-amendment-body" }];
  },
  renderHTML({ node }) {
    const later = laterAmendments(node.attrs.later);
    const where = `${String(node.attrs.title)}${node.attrs.label ? `, ${String(node.attrs.label)}` : ""}`;
    const heading = node.attrs.adds ? `Adding a Section to ${where}` : `Amending ${where}`;
    return [
      "section",
      { class: "draft-amendment", "data-amendment": "" },
      [
        "div",
        { class: "draft-amendment-title", contenteditable: "false" },
        ["span", {}, heading],
        ...(typeof node.attrs.threadId === "number"
          ? [["button", { type: "button", class: "draft-amendment-edit", "data-edit-amendment": String(node.attrs.threadId) }, "Edit in the Act"]]
          : []),
        ...(later.length > 0
          ? [["span", { class: "draft-amendment-warning", role: "note" }, `Posted since this text last changed, so it may not include: ${later.map((item) => item.title).join(", ")}`]]
          : []),
      ],
      ["div", { class: "draft-amendment-body" }, 0],
    ];
  },
});

/** Marks edits inside amended text as changes. */
const TrackChanges = Extension.create({
  name: "trackChanges",
  addProseMirrorPlugins() {
    return [new Plugin({ key: new PluginKey("trackChanges"), appendTransaction: trackChanges })];
  },
});

/** An image pasted into a Draft, kept privately by WebCite until it is copied out. */
export const DraftImage = Node.create({
  name: "draftImage",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      imageId: { default: null, parseHTML: (element) => Number(element.getAttribute("data-draft-image")) || null },
      /** Marks an image still uploading, so it can be found when the upload finishes. */
      uploadKey: { default: null, rendered: false },
      alt: { default: "" },
    };
  },
  parseHTML() {
    return [{ tag: "img[data-draft-image]" }];
  },
  renderHTML({ node }) {
    const { imageId, alt } = node.attrs;
    if (!imageId) return ["div", { class: "draft-image draft-image-uploading" }, "Uploading image…"];
    return ["img", { src: `/drafts/images/${imageId}`, alt, class: "draft-image", "data-draft-image": String(imageId) }];
  },
});

function exhibitRefs(doc: PmNode): DecorationSet {
  const labels = new Set<string>();
  doc.descendants((node) => {
    const found = node.type.name === "exhibit" ? exhibitNumber(node.attrs.title) : null;
    if (found) labels.add(found.label);
  });
  if (labels.size === 0) return DecorationSet.empty;
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    for (const match of node.text.matchAll(EXHIBIT_MENTION)) {
      const label = formatExhibit(match[1], Number(match[2]));
      if (!labels.has(label)) continue;
      const from = pos + match.index;
      decorations.push(Decoration.inline(from, from + match[0].length, { class: "draft-exhibit-ref", "data-exhibit-ref": label }));
    }
  });
  return DecorationSet.create(doc, decorations);
}

/** Marks mentions of the Draft's exhibits, such as "P-001", so hovering one shows it. */
const ExhibitRefs = Extension.create({
  name: "exhibitRefs",
  addProseMirrorPlugins() {
    const key = new PluginKey<DecorationSet>("exhibitRefs");
    return [
      new Plugin({
        key,
        state: {
          init: (_config, state) => exhibitRefs(state.doc),
          apply: (tr, value) => (tr.docChanged ? exhibitRefs(tr.doc) : value),
        },
        props: { decorations: (state) => key.getState(state) },
      }),
    ];
  },
});

/** Keeps the Parties list following the caption. */
export const partiesPlugin = () =>
  new Plugin({
    key: new PluginKey("parties"),
    appendTransaction: (transactions, _old, state) =>
      // Another editor's browser already updated the list, and the update arrives with their change.
      transactions.some((tr) => tr.docChanged && !isChangeOrigin(tr)) ? syncParties(state) : null,
  });

/**
 * A Parties list, which fills itself from the caption: a numbered list marked
 * `parties`, whose generated lines are paragraphs marked with their side.
 */
const Parties = Extension.create({
  name: "parties",
  addGlobalAttributes() {
    return [
      {
        types: ["orderedList"],
        attributes: {
          parties: {
            default: false,
            keepOnSplit: false,
            parseHTML: (element) => element.hasAttribute("data-parties"),
            renderHTML: (attributes) => (attributes.parties ? { "data-parties": "" } : {}),
          },
          /** The caption names the list was last built from. */
          partiesSource: { default: null, keepOnSplit: false, rendered: false },
          /** The Reader as counsel for one side: `{ side, name, firm }`. */
          counsel: { default: null, keepOnSplit: false, rendered: false },
          /** Filled from the Case when a Draft starts: the complaint's "facts" or "charges". */
          fill: {
            default: null,
            keepOnSplit: false,
            parseHTML: (element) => element.getAttribute("data-fill"),
            renderHTML: (attributes) => (attributes.fill ? { "data-fill": attributes.fill } : {}),
          },
        },
      },
      {
        types: ["paragraph"],
        attributes: {
          party: {
            default: null,
            keepOnSplit: false,
            parseHTML: (element) => element.getAttribute("data-party"),
            renderHTML: (attributes) => (attributes.party ? { "data-party": attributes.party } : {}),
          },
        },
      },
    ];
  },
  addProseMirrorPlugins() {
    return [partiesPlugin()];
  },
});

/**
 * Numbering for Bills and Resolutions: a paragraph marked as a Part or a
 * Section, and a numbered list of clauses, (1)(a)(i). The numbers are worked
 * out from where each one is, so they never need renumbering by hand. A bill
 * for a Town keeps the Town on the document, which numbers it in the Town's
 * format and amends the Town's documents.
 */
const Legislation = Extension.create({
  name: "legislation",
  addGlobalAttributes() {
    return [
      {
        types: ["doc"],
        attributes: {
          town: {
            default: null,
            parseHTML: () => null,
            renderHTML: () => ({}),
            validate: (value: unknown) => {
              if (value !== null && !isTownKey(value)) throw new RangeError("Unknown town");
            },
          },
        },
      },
      {
        types: ["paragraph"],
        attributes: {
          division: {
            default: null,
            keepOnSplit: false,
            parseHTML: (element) => {
              const value = element.getAttribute("data-division");
              return isDivision(value) ? value : null;
            },
            renderHTML: (attributes) => (attributes.division ? { "data-division": attributes.division } : {}),
          },
        },
      },
      {
        types: ["orderedList"],
        attributes: {
          clauses: {
            default: false,
            keepOnSplit: false,
            parseHTML: (element) => element.hasAttribute("data-clauses"),
            renderHTML: (attributes) => (attributes.clauses ? { "data-clauses": "" } : {}),
          },
        },
      },
    ];
  },
});

/**
 * A forum post quoted in full, as a response quotes the filing it answers.
 * It is kept as the post's own BBCode and copied as the forum's quote tag.
 */
export const ForumQuote = Node.create({
  name: "forumQuote",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      author: { default: "" },
      postId: { default: null },
      memberId: { default: null },
      bbcode: { default: "", rendered: false },
      excerpt: { default: "", rendered: false },
    };
  },
  parseHTML() {
    return [{ tag: "blockquote[data-forum-quote]" }];
  },
  renderHTML({ node }) {
    const { author, excerpt } = node.attrs;
    return [
      "blockquote",
      { class: "draft-forum-quote", "data-forum-quote": "" },
      ["div", { class: "draft-forum-quote-title" }, `${author} said:`],
      ["div", {}, String(excerpt)],
    ];
  },
});

/**
 * The editor's document model. Shared by the browser editor and the server, which checks saved Drafts against it.
 * A collaborative editor leaves out the usual undo, because collaboration brings its own that undoes only your edits.
 */
export function draftExtensions({ collaborative = false } = {}): Extensions {
  return [
    StarterKit.configure({
      ...(collaborative && { undoRedo: false }),
      code: false,
      codeBlock: false,
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, autolink: true, protocols: ["http", "https"] },
    }),
    Align,
    Answer,
    TextColor,
    Card,
    Field,
    Exhibit,
    DraftImage,
    ForumQuote,
    ExhibitRefs,
    Parties,
    Legislation,
    Change,
    Amendment,
    TrackChanges,
  ];
}

let schema: Schema | undefined;

export function draftSchema(): Schema {
  schema ??= getSchema(draftExtensions());
  return schema;
}
