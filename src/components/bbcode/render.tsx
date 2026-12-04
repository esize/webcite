import {
  Check,
  CircleX,
  Crown,
  Gavel,
  type LucideIcon,
  Paperclip,
  Signature,
  X,
} from "lucide-react";
import { type CSSProperties, Fragment, type ReactNode } from "react";
import { parseColor } from "@/bbcode/colors";
import { hasStrike, interpretRed, isRedTag, MARK_LABELS, type MarkContext } from "@/bbcode/marks";
import { type BbNode, plainText, type TagNode } from "@/bbcode/parse";
import type { Segment } from "@/bbcode/segment";
import { type CardIcon, type CardStyle, tagSpec } from "@/bbcode/tags";
import { splitCaseNumbers } from "@/content/cited";
import { splitExhibitMentions } from "@/drafting/exhibits";
import { ExhibitRef } from "./exhibit-ref";
import { ExternalImage } from "./external-image";
import { LightboxImage } from "./image-lightbox";
import { PdfAttachment } from "./pdf-attachment";

const FORUM = "https://www.democracycraft.net";

export type AttachmentFile = { filename: string; looksLikeImage: boolean; isStored: boolean };

export type RenderContext = MarkContext & {
  /** Links to the post on the forum, used for attachments. */
  postUrl: string;
  /** The page anchor for a passage, if it has one. */
  anchorFor: (ordinal: number) => string | undefined;
  /** The post's attachments, by ID: filename, whether it looks like an image, and whether Webcite stores a copy. */
  attachmentFiles?: ReadonlyMap<number, AttachmentFile>;
  /**
   * Webcite's page for a forum link, if Webcite has that document. The link's
   * text and where it ends in the post let it find a cited section.
   */
  internalHref?: (url: string, linkText?: string, end?: number) => string | null;
  /** Webcite's page for a case number written as plain text: its Case, or a search for it. */
  caseNumberHref?: (number: string) => string;
  /** Where a Draft's images load from, written as `[ATTACH]draft-12[/ATTACH]` in previews. */
  draftImageSrc?: (imageId: string) => string;
  /** The Case's exhibits by number, such as "P-001", so mentions of them show the exhibit. */
  exhibits?: ReadonlyMap<string, CaseExhibit>;
};

export type CaseExhibit = { title: string; source: string; content: ReactNode };

type LineContext = RenderContext & {
  lineText: string;
  /** Links cannot contain links, so inner ones are shown as text. */
  isInsideLink?: boolean;
};

const CARD_ICONS: Record<CardIcon, LucideIcon> = {
  check: Check,
  "circle-x": CircleX,
  crown: Crown,
  gavel: Gavel,
  signature: Signature,
  x: X,
};

/** The forum adds these paragraphs to every summons. */
const SUMMONS_NOTICE = (
  <>
    <p>
      Failure to appear within <b>72 hours</b> of this summons will result in a default
      judgement based on the known facts of the case.
    </p>
    <p>
      Both parties should make themselves aware of the Court Rules and Procedures, including the
      option of an in-game trial should both parties request one.
    </p>
  </>
);

const SIZES: Record<string, string> = {
  "1": "0.75em",
  "2": "0.875em",
  "3": "1em",
  "4": "1.125em",
  "5": "1.5em",
  "6": "2em",
  "7": "2.5em",
};

export function safeUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim(), FORUM);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function fontSize(option: string | null): string | undefined {
  if (!option) return undefined;
  if (SIZES[option]) return SIZES[option];
  const pixels = /^(\d{1,3})(?:px)?$/.exec(option);
  return pixels ? `${Math.min(Math.max(Number(pixels[1]), 9), 40)}px` : undefined;
}

const forumAttachmentUrl = (id: number) => `${FORUM}/attachments/${id}/`;

function isForumUrl(src: string) {
  const host = new URL(src).hostname;
  return host === "democracycraft.net" || host.endsWith(".democracycraft.net");
}

function quoteSource(option: string | null) {
  const [name, ...details] = (option ?? "").split(",");
  const post = details.map((part) => /post:\s*(\d+)/.exec(part)?.[1]).find(Boolean);
  return { name: name.trim(), postUrl: post ? `${FORUM}/posts/${post}/` : null };
}

/** Text with each mention of one of the Case's exhibits showing that exhibit. */
function withExhibits(text: string, context: LineContext): ReactNode {
  const { exhibits } = context;
  if (!exhibits?.size) return text;
  return splitExhibitMentions(text).map((part, index) => {
    const exhibit = typeof part === "string" ? undefined : exhibits.get(part.label);
    if (typeof part === "string" || !exhibit) return typeof part === "string" ? part : part.text;
    return (
      <ExhibitRef key={index} text={part.text} title={exhibit.title} source={exhibit.source}>
        {exhibit.content}
      </ExhibitRef>
    );
  });
}

/** A line of text, with case numbers linked and exhibits shown when the post's page can. */
function Line({ line, context }: { line: string; context: LineContext }) {
  if (context.isInsideLink) return line;
  if (!context.caseNumberHref) return withExhibits(line, context);
  return splitCaseNumbers(line).map((part, index) =>
    typeof part === "string" ? (
      <Fragment key={index}>{withExhibits(part, context)}</Fragment>
    ) : (
      <a key={index} href={context.caseNumberHref!(part.number)} className="bb-link">
        {part.text}
      </a>
    ),
  );
}

function Text({ text, context }: { text: string; context: LineContext }) {
  const lines = text.split("\n");
  return lines.map((line, index) => (
    <span key={index}>
      {index > 0 && <br />}
      <Line line={line} context={context} />
    </span>
  ));
}

function RedText({
  node,
  context,
  content,
}: {
  node: TagNode;
  context: LineContext;
  content?: ReactNode;
}) {
  const text = content === undefined ? plainText(node.children) : context.lineText;
  const { meaning, rule } = interpretRed(text, context.lineText, hasStrike(node.children), context);
  const color = parseColor(node.option);
  const label = MARK_LABELS[meaning];

  return (
    <span
      className="bb-color bb-red"
      data-meaning={meaning}
      title={`${label} (Webcite's interpretation: ${rule})`}
      style={{ "--bb-color": color?.css ?? "rgb(220 38 38)" } as CSSProperties}
    >
      <span className="sr-only">[{label}: </span>
      {content ?? <Nodes nodes={node.children} context={context} />}
      <span className="sr-only">]</span>
    </span>
  );
}

/**
 * Renders one tag. `content` replaces the tag's own children, so formatting
 * can wrap content split into passages, and `id` marks a citable row.
 */
function renderTag(
  node: TagNode,
  context: LineContext,
  key: number,
  content?: ReactNode,
  id?: string,
): ReactNode {
  const children = content ?? <Nodes nodes={node.children} context={context} />;
  const text = plainText(node.children).trim();
  const isLink = ["url", "email", "user", "attach", "media", "embed"].includes(node.name);
  if (isLink && context.isInsideLink) {
    const label = node.name === "user" && !text.startsWith("@") ? `@${text}` : children;
    return <span key={key}>{label}</span>;
  }
  const linkContent = content ?? (
    <Nodes nodes={node.children} context={{ ...context, isInsideLink: true }} />
  );

  if (isRedTag(node)) {
    return <RedText key={key} node={node} context={context} content={content} />;
  }

  switch (node.name) {
    case "b":
      return <strong key={key}>{children}</strong>;
    case "i":
      return <em key={key}>{children}</em>;
    case "u":
      return <u key={key}>{children}</u>;
    case "s":
      return (
        <s key={key} title="Struck through">
          <span className="sr-only">[Struck through: </span>
          {children}
          <span className="sr-only">]</span>
        </s>
      );
    case "sub":
      return <sub key={key}>{children}</sub>;
    case "sup":
      return <sup key={key}>{children}</sup>;
    case "color": {
      const color = parseColor(node.option);
      if (!color) return <span key={key}>{children}</span>;
      return (
        <span key={key} className="bb-color" style={{ "--bb-color": color.css } as CSSProperties}>
          {children}
        </span>
      );
    }
    case "green":
      return (
        <span key={key} className="bb-color" style={{ "--bb-color": "rgb(22 163 74)" } as CSSProperties}>
          {children}
        </span>
      );
    case "size":
      return (
        <span key={key} style={{ fontSize: fontSize(node.option) }}>
          {children}
        </span>
      );
    case "font": {
      const family = /^[\w\s'",-]{1,60}$/.test(node.option ?? "") ? node.option! : undefined;
      return (
        <span key={key} style={{ fontFamily: family }}>
          {children}
        </span>
      );
    }
    case "left":
    case "center":
    case "right":
    case "justify":
      return (
        <div key={key} style={{ textAlign: node.name }}>
          {children}
        </div>
      );
    case "indent": {
      const level = Math.min(Number(node.option) || 1, 6);
      return (
        <div key={key} style={{ paddingInlineStart: `${level * 1.5}em` }}>
          {children}
        </div>
      );
    }
    case "url": {
      const href = safeUrl(node.option ?? text);
      if (!href) return <span key={key}>{children}</span>;
      // Cited laws and Cases open in Webcite when it has them.
      const internal = context.internalHref?.(href, text, node.end);
      if (internal) {
        return (
          <a key={key} href={internal} className="bb-link">
            {linkContent}
          </a>
        );
      }
      return (
        <a key={key} href={href} target="_blank" rel="noopener noreferrer nofollow" className="bb-link">
          {linkContent}
        </a>
      );
    }
    case "email": {
      const address = (node.option ?? text).trim();
      if (!/^[^\s@]+@[^\s@]+$/.test(address)) return <span key={key}>{children}</span>;
      return (
        <a key={key} href={`mailto:${address}`} className="bb-link">
          {linkContent}
        </a>
      );
    }
    case "user": {
      const id = /^\d+$/.test(node.option ?? "") ? node.option : null;
      const name = text.startsWith("@") ? text : `@${text}`;
      if (!id) return <span key={key}>{name}</span>;
      return (
        <a key={key} href={`${FORUM}/members/${id}/`} target="_blank" rel="noopener noreferrer" className="bb-mention">
          {name}
        </a>
      );
    }
    case "usergroup":
      return (
        <span key={key} className="bb-usergroup">
          {children}
        </span>
      );
    case "ispoiler":
      return (
        <span key={key} className="bb-ispoiler" tabIndex={0} title="Spoiler: hover or focus to show">
          {children}
        </span>
      );
    case "icode":
      return <code key={key} className="bb-icode">{text}</code>;
    case "plain":
      return <span key={key}>{plainText(node.children)}</span>;
    case "code":
    case "php":
    case "html":
      return (
        <pre key={key} className="bb-code">
          <code>{plainText(node.children)}</code>
        </pre>
      );
    case "img": {
      const src = safeUrl(text);
      if (!src?.startsWith("http")) return null;
      // Readers are forum members, so the forum's own images load directly; others wait for a click.
      if (isForumUrl(src)) return <LightboxImage key={key} src={src} alt="Image from the forum" />;
      return <ExternalImage key={key} src={src} />;
    }
    case "attach": {
      const { draftImageSrc } = context;
      const draftImage = /^draft-(\d+)$/.exec(text);
      if (draftImageSrc && draftImage) return <LightboxImage key={key} src={draftImageSrc(draftImage[1])} alt="Exhibit image" />;
      const id = /^\d+$/.test(text) ? Number(text) : null;
      const file = id === null ? undefined : context.attachmentFiles?.get(id);
      if (file?.isStored && file.looksLikeImage) {
        return <LightboxImage key={key} src={`/attachments/${id}`} alt={file.filename} />;
      }
      if (file?.isStored) {
        return (
          <a key={key} href={`/attachments/${id}`} className="bb-attachment">
            <Paperclip className="inline size-[1em]" aria-hidden />
            Download {file.filename}
          </a>
        );
      }
      // Attachments Webcite doesn't store load from the forum when the page shows them.
      if (file?.looksLikeImage) return <LightboxImage key={key} src={forumAttachmentUrl(id!)} alt={file.filename} />;
      if (file && /\.pdf$/i.test(file.filename)) {
        return <PdfAttachment key={key} attachmentId={id!} filename={file.filename} forumUrl={forumAttachmentUrl(id!)} />;
      }
      if (file) {
        return (
          <a key={key} href={forumAttachmentUrl(id!)} target="_blank" rel="noopener noreferrer" className="bb-attachment">
            <Paperclip className="inline size-[1em]" aria-hidden />
            {file.filename} (on the forum)
          </a>
        );
      }
      return (
        <a key={key} href={context.postUrl} target="_blank" rel="noopener noreferrer" className="bb-attachment">
          <Paperclip className="inline size-[1em]" aria-hidden />
          Attachment {/^\d+$/.test(text) ? `#${text}` : ""} (view on forum)
        </a>
      );
    }
    case "media":
    case "embed": {
      const site = node.option?.toLowerCase();
      const href =
        site === "youtube" && /^[\w-]{6,20}$/.test(text)
          ? `https://www.youtube.com/watch?v=${text}`
          : safeUrl(text);
      return href ? (
        <a key={key} href={href} target="_blank" rel="noopener noreferrer nofollow" className="bb-link">
          Embedded media{site ? ` (${site})` : ""}
        </a>
      ) : (
        <span key={key}>[Embedded media]</span>
      );
    }
    case "heading": {
      const level = Math.min(Math.max(Number(node.option) || 1, 1), 3);
      const Heading = (["h3", "h4", "h5"] as const)[level - 1];
      return (
        <Heading key={key} className="bb-heading">
          {children}
        </Heading>
      );
    }
    case "hr":
      return <hr key={key} className="bb-hr" />;
    case "quote": {
      const source = quoteSource(node.option);
      return (
        <blockquote key={key} className="bb-quote">
          {source.name && (
            <div className="bb-quote-source">
              {source.postUrl && context.internalHref?.(source.postUrl) ? (
                <a href={context.internalHref(source.postUrl)!}>{source.name} said:</a>
              ) : source.postUrl ? (
                <a href={source.postUrl} target="_blank" rel="noopener noreferrer">
                  {source.name} said:
                </a>
              ) : (
                `${source.name} said:`
              )}
            </div>
          )}
          {children}
        </blockquote>
      );
    }
    case "spoiler":
    case "spolier":
      return (
        <details key={key} className="bb-spoiler">
          <summary>Spoiler{node.option ? `: ${node.option}` : ""}</summary>
          {children}
        </details>
      );
    case "list": {
      const ordered = node.option !== null;
      const List = ordered ? "ol" : "ul";
      return (
        <List key={key} className="bb-list" type={ordered ? listType(node.option) : undefined}>
          {content ?? (
            <StructuredChildren
              nodes={node.children}
              allowed={["*"]}
              wrap={(item, index) => <li key={index}>{item}</li>}
              context={context}
            />
          )}
        </List>
      );
    }
    case "*":
      return (
        <li key={key} id={id} className={id ? "bb-passage" : undefined}>
          {children}
        </li>
      );
    case "table":
      return (
        <table key={key} className="bb-table">
          <tbody>
            {content ?? (
              <StructuredChildren
                nodes={node.children}
                allowed={["tr"]}
                wrap={(item, index) => (
                  <tr key={index}>
                    <td>{item}</td>
                  </tr>
                )}
                context={context}
              />
            )}
          </tbody>
        </table>
      );
    case "tr":
      return (
        <tr key={key} id={id} className={id ? "bb-passage" : undefined}>
          <StructuredChildren
            nodes={node.children}
            allowed={["td", "th"]}
            wrap={(item, index) => <td key={index}>{item}</td>}
            context={context}
          />
        </tr>
      );
    case "td":
      return <td key={key}>{children}</td>;
    case "th":
      return <th key={key}>{children}</th>;
  }

  const card = tagSpec(node.name)?.card;
  if (card) {
    return (
      <Card key={key} name={node.name} title={card.title} style={card.style} icon={card.icon}>
        {children}
        {node.name === "summons" && <div className="bb-card-template">{SUMMONS_NOTICE}</div>}
      </Card>
    );
  }
  return <span key={key}>{children}</span>;
}

const isBlank = (node: BbNode) => node.type === "text" && !node.text.trim();

/**
 * Tables and lists only allow certain children in HTML. Line breaks between
 * rows are dropped, and any other stray content is put in a valid wrapper.
 */
function StructuredChildren({
  nodes,
  allowed,
  wrap,
  context,
}: {
  nodes: BbNode[];
  allowed: string[];
  wrap: (content: ReactNode, key: number) => ReactNode;
  context: LineContext;
}) {
  return nodes
    .filter((node) => !isBlank(node))
    .map((node, index) =>
      node.type === "tag" && allowed.includes(node.name)
        ? renderTag(node, context, index)
        : wrap(<Nodes nodes={[node]} context={context} />, index),
    );
}

function listType(option: string | null): "1" | "a" | "A" | "i" | "I" {
  return option === "a" || option === "A" || option === "i" || option === "I" ? option : "1";
}

function Card({
  name,
  title,
  style,
  icon,
  children,
}: {
  name: string;
  title: string;
  style: CardStyle;
  icon?: CardIcon;
  children: ReactNode;
}) {
  const Icon = icon && CARD_ICONS[icon];
  return (
    <section className={`bb-card bb-card--${style}`} data-tag={name} aria-label={title}>
      {Icon && <Icon className="bb-card-icon" aria-hidden />}
      <div className="bb-card-body">
        <h3 className="bb-card-title">{title}</h3>
        {children}
      </div>
    </section>
  );
}

export function Nodes({ nodes, context }: { nodes: BbNode[]; context: LineContext }) {
  return nodes.map((node, index) =>
    node.type === "text" ? (
      <Text key={index} text={node.text} context={context} />
    ) : (
      renderTag(node, context, index)
    ),
  );
}

/** Rebuilds formatting tags, such as color, around content on one line. */
function wrapAll(content: ReactNode, wrappers: TagNode[], context: LineContext): ReactNode {
  return wrappers.reduceRight<ReactNode>(
    (inner, wrapper, index) => renderTag(wrapper, context, index, inner),
    content,
  );
}

function Passage({
  item,
  context,
}: {
  item: Extract<Segment, { type: "passage" }>;
  context: RenderContext;
}) {
  const lineContext = { ...context, lineText: item.text };
  const id = context.anchorFor(item.ordinal);
  const [row] = item.nodes;

  // List items and table rows are passages themselves.
  if (item.nodes.length === 1 && row.type === "tag" && (row.name === "*" || row.name === "tr")) {
    return renderTag(row, lineContext, item.ordinal, undefined, id);
  }

  return (
    <div id={id} className="bb-passage" data-ordinal={item.ordinal}>
      <Nodes nodes={item.nodes} context={lineContext} />
    </div>
  );
}

export function Segments({ segments, context }: { segments: Segment[]; context: RenderContext }) {
  return segments.map((item, index) => {
    if (item.type === "passage") return <Passage key={index} item={item} context={context} />;

    const lineContext = { ...context, lineText: "" };
    if (item.type === "static") {
      // Empty table rows and list items still belong inside their table or list.
      const [only] = item.nodes;
      if (item.nodes.length === 1 && only.type === "tag" && (only.name === "tr" || only.name === "*")) {
        return renderTag(only, lineContext, index);
      }
      return (
        <div key={index} className="bb-static">
          <Nodes nodes={item.nodes} context={lineContext} />
        </div>
      );
    }

    const inner = <Segments segments={item.children} context={context} />;
    const container = renderTag(item.tag, lineContext, index, inner);
    return <div key={index}>{wrapAll(container, item.wrappers, lineContext)}</div>;
  });
}
