import { FILING_TYPES, type FilingType } from "@/content/filings";

export const LEGISLATION_KINDS = {
  bill: "Bill",
  resolution: "Resolution",
  amendment: "Amendment bill",
  executive_order: "Executive Order",
} as const;

export type LegislationKind = keyof typeof LEGISLATION_KINDS;

/** What a template or Draft is: a Filing type, or a kind of legislation. */
export type TemplateKind = FilingType | LegislationKind;

export const TEMPLATE_KINDS: Record<TemplateKind, string> = { ...FILING_TYPES, ...LEGISLATION_KINDS };

export const isTemplateKind = (value: string): value is TemplateKind => Object.hasOwn(TEMPLATE_KINDS, value);

export const isLegislation = (kind: TemplateKind): kind is LegislationKind => Object.hasOwn(LEGISLATION_KINDS, kind);
