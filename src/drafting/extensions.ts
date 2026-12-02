import { Extension, type Extensions, Mark, mergeAttributes, Node } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TAGS } from "@/bbcode/tags";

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

/** Text colour, as `[COLOR=…]`. Used for amendments and for admitting or denying facts. */
export const TextColor = Mark.create({
  name: "textColor",
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) => element.style.color || null,
        renderHTML: (attributes) => (attributes.color ? { style: `color: ${attributes.color}` } : {}),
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

/** The editor's document model. Shared by the browser editor and the server, which checks saved Drafts against it. */
export function draftExtensions(): Extensions {
  return [
    StarterKit.configure({
      code: false,
      codeBlock: false,
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, autolink: true, protocols: ["http", "https"] },
    }),
    Align,
    TextColor,
    Card,
  ];
}
