import { COURT_GUIDE_LABEL } from "@/content/added";
import { LEGISLATION_FORUMS } from "@/content/describe";
import { isTownKey, type TownKey, TOWN_KEYS, TOWNS } from "@/content/towns";

/** Where an Added Document is listed: with a Town, in a forum WebCite reads, or as a court guide. */
export type Listing = { town: TownKey; forum: null } | { town: null; forum: number } | { town: null; forum: null };

const FORUMS: Record<number, string> = {
  ...Object.fromEntries(Object.entries(LEGISLATION_FORUMS).map(([forum, name]) => [forum, `Legislation: ${name}`])),
  37: "Congress Archive",
  79: "Executive Orders: In force",
  2112: "Executive Orders: Archived",
};

export const GUIDE = "guide";

export const LISTING_OPTIONS = [
  ...TOWN_KEYS.map((town) => ({ value: `town:${town}`, label: `Town: ${TOWNS[town].name}` })),
  ...Object.entries(FORUMS).map(([forum, label]) => ({ value: `forum:${forum}`, label })),
  { value: GUIDE, label: COURT_GUIDE_LABEL },
];

/** The form value for a listing, such as `town:oakridge` or `forum:2006`. */
export function listingValue({ town, forum }: { town: string | null; forum: number | null }): string {
  if (town) return `town:${town}`;
  return forum === null ? GUIDE : `forum:${forum}`;
}

export function parseListing(value: string): Listing | null {
  if (value === GUIDE) return { town: null, forum: null };
  const [kind, key] = value.split(":");
  if (kind === "town" && isTownKey(key)) return { town: key, forum: null };
  if (kind === "forum" && Object.hasOwn(FORUMS, key)) return { town: null, forum: Number(key) };
  return null;
}

export const listingLabel = (document: { town: string | null; forum: number | null }) =>
  LISTING_OPTIONS.find((option) => option.value === listingValue(document))?.label ?? listingValue(document);

/** A thread ID from a forum link such as `/threads/oakridge-building-regulations.10689/`, or the ID itself. */
export function parseThreadId(link: string): number | null {
  const text = link.trim();
  const match = /^(\d+)$/.exec(text) ?? /\/threads\/(?:[^/?#]*\.)?(\d+)(?:[/?#]|$)/.exec(text);
  const threadId = match ? Number(match[1]) : NaN;
  return Number.isSafeInteger(threadId) && threadId > 0 ? threadId : null;
}
