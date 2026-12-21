import { COURT_FILINGS } from "@/content/filings";
import type { TownKey } from "@/content/towns";
import { isLegislation, type TemplateKind } from "./kinds";

/** Where a template sits in the New draft menu. */
export type MenuGroup = "case" | "filing" | "court" | "legislation" | "town";

export const MENU_GROUPS: Record<MenuGroup, string> = {
  case: "Start a case",
  filing: "In a case",
  court: "From the court",
  legislation: "Legislation",
  town: "Town legislation",
};

/** A template's group, from its kind and, for a bill, whether it is a Town's. */
export function menuGroup(kind: TemplateKind, town: TownKey | null = null): MenuGroup {
  if (isLegislation(kind)) return town ? "town" : "legislation";
  if (kind === "complaint" || kind === "appeal") return "case";
  return COURT_FILINGS.has(kind) ? "court" : "filing";
}

/** Templates filed in an existing Case, which fill in its caption and parties. */
export const needsCase = (group: MenuGroup) => group === "filing" || group === "court";

/** Bills are authored, not filed, so they don't need the Reader's name for filings first. */
export const isLawGroup = (group: MenuGroup) => group === "legislation" || group === "town";

/** Whether a template limited to some courts' forums can be used in a Case posted in this forum. */
export const fitsForum = (forumIds: number[], nodeId: number) => forumIds.length === 0 || forumIds.includes(nodeId);
