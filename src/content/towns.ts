import { addedDocument } from "./added";

export const TOWN_KEYS = ["willow", "oakridge", "aventura"] as const;
export type TownKey = (typeof TOWN_KEYS)[number];

export const isTownKey = (value: unknown): value is TownKey => TOWN_KEYS.some((key) => key === value);

/** A town's founding document, bylaws, bill format or standing rules, posted outside its Acts of Council forum. */
export type TownReference = {
  forum: number;
  label: string;
  /** Numbered like an Act, so its Sections are labelled and a bill can amend them. */
  numbered?: boolean;
};

export type Town = {
  name: string;
  /** The forum its Acts of Council are posted in. */
  actsForum: number;
  /** Single threads WebCite reads, by thread ID. */
  references: Record<number, TownReference>;
};

export const TOWNS: Record<TownKey, Town> = {
  willow: {
    name: "Willow",
    actsForum: 2200,
    references: {
      42756: { forum: 113, label: "Charter" },
      7933: { forum: 113, label: "Bylaws" },
      21117: { forum: 2049, label: "Bill Format" },
      43049: { forum: 2049, label: "Act of Council" },
      43101: { forum: 2049, label: "Act of Council" },
    },
  },
  oakridge: {
    name: "Oakridge",
    actsForum: 2072,
    references: {
      8763: { forum: 116, label: "Constitution" },
      8800: { forum: 116, label: "Bylaws" },
      18530: { forum: 188, label: "Bill Format" },
      10689: { forum: 116, label: "Building Regulations", numbered: true },
    },
  },
  aventura: {
    name: "Aventura",
    actsForum: 2123,
    references: {
      8602: { forum: 115, label: "Constitution" },
      8600: { forum: 115, label: "Bylaws" },
      19939: { forum: 2039, label: "Bill Format" },
    },
  },
};

const entries = Object.entries(TOWNS) as [TownKey, Town][];

/** Every town reference thread, with the forum it must stay in. */
export const TOWN_REFERENCES: [number, TownReference & { town: TownKey }][] = entries.flatMap(([town, { references }]) =>
  Object.entries(references).map(([threadId, reference]): [number, TownReference & { town: TownKey }] => [Number(threadId), { ...reference, town }]),
);

/** The town a document belongs to: one of its Acts of Council or reference threads. */
export function townOf(thread: { threadId: number; nodeId: number }): TownKey | null {
  const added = addedDocument(thread.threadId);
  if (added) return isTownKey(added.town) ? added.town : null;
  for (const [key, town] of entries) {
    if (town.actsForum === thread.nodeId || town.references[thread.threadId]?.forum === thread.nodeId) return key;
  }
  return null;
}
