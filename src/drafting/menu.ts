import { COURT_FILINGS } from "@/content/filings";
import { isLegislation, type TemplateKind } from "./kinds";

/** Where a template sits in the New draft menu. */
export type MenuGroup = "case" | "filing" | "court" | "legislation";

export const MENU_GROUPS: Record<MenuGroup, string> = {
  case: "Start a case",
  filing: "In a case",
  court: "From the court",
  legislation: "Legislation",
};

export function menuGroup(kind: TemplateKind): MenuGroup {
  if (isLegislation(kind)) return "legislation";
  if (kind === "complaint" || kind === "appeal") return "case";
  return COURT_FILINGS.has(kind) ? "court" : "filing";
}

/** Templates filed in an existing Case, which fill in its caption and parties. */
export const needsCase = (group: MenuGroup) => group === "filing" || group === "court";

/** Whether a template limited to some courts' forums can be used in a Case posted in this forum. */
export const fitsForum = (forumIds: number[], nodeId: number) => forumIds.length === 0 || forumIds.includes(nodeId);
