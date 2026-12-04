import type { CaseType, Side } from "./cases";

type RoleInfo = {
  label: string;
  side: Side;
  /** Organizations can't preside over a Case or act as counsel. */
  individualOnly: boolean;
};

/** Every Role a Person can hold in a Case, in display order. */
export const ROLES = {
  magistrate: { label: "Magistrate", side: "court", individualOnly: true },
  judge: { label: "Judge", side: "court", individualOnly: true },
  justice: { label: "Justice", side: "court", individualOnly: true },
  clerk: { label: "Clerk", side: "court", individualOnly: true },
  plaintiff: { label: "Plaintiff", side: "plaintiff", individualOnly: false },
  prosecution: { label: "Prosecution", side: "plaintiff", individualOnly: false },
  petitioner: { label: "Petitioner", side: "plaintiff", individualOnly: false },
  appellant: { label: "Appellant", side: "plaintiff", individualOnly: false },
  plaintiff_counsel: { label: "Counsel", side: "plaintiff", individualOnly: true },
  defendant: { label: "Defendant", side: "defendant", individualOnly: false },
  respondent: { label: "Respondent", side: "defendant", individualOnly: false },
  appellee: { label: "Appellee", side: "defendant", individualOnly: false },
  defendant_counsel: { label: "Counsel", side: "defendant", individualOnly: true },
  witness: { label: "Witness", side: "other", individualOnly: false },
  amicus_curiae: { label: "Amicus curiae", side: "other", individualOnly: false },
} as const satisfies Record<string, RoleInfo>;

export type Role = keyof typeof ROLES;
export type PersonKind = "individual" | "organization";

export const ROLE_KEYS = Object.keys(ROLES) as [Role, ...Role[]];

export const roleSide = (role: Role): Side => ROLES[role].side;
export const isCourtRole = (role: Role) => ROLES[role].side === "court";
export const isCounselRole = (role: Role) => role === "plaintiff_counsel" || role === "defendant_counsel";

/** What each side is called in this kind of Case. */
export function sideNames(caseType: CaseType): Record<"plaintiff" | "defendant", string> {
  const roles = partyRoles(caseType);
  return { plaintiff: ROLES[roles.plaintiff].label, defendant: ROLES[roles.defendant].label };
}

/** "Counsel for the Prosecution" in a criminal Case, otherwise the Role's own name. */
export function roleLabel(role: Role, caseType: CaseType) {
  if (role === "plaintiff_counsel") return `Counsel for the ${sideNames(caseType).plaintiff}`;
  if (role === "defendant_counsel") return `Counsel for the ${sideNames(caseType).defendant}`;
  return ROLES[role].label;
}

export function rolesFor(kind: PersonKind): Role[] {
  return ROLE_KEYS.filter((role) => kind === "individual" || !ROLES[role].individualOnly);
}

/** The party Role for each side, as this kind of Case names it. */
export function partyRoles(caseType: CaseType): Record<"plaintiff" | "defendant", Role> {
  if (caseType === "criminal") return { plaintiff: "prosecution", defendant: "defendant" };
  if (caseType === "appeal") return { plaintiff: "appellant", defendant: "appellee" };
  if (caseType === "petition" || caseType === "expungement") return { plaintiff: "petitioner", defendant: "respondent" };
  return { plaintiff: "plaintiff", defendant: "defendant" };
}

const DISTRICT_COURT = new Set([139, 2065]);
const SUPREME_COURT = new Set([140, 2059, 2064]);

/** The title a judge holds in the court a Case is heard in. */
export function judicialRole(nodeId: number): Role {
  if (DISTRICT_COURT.has(nodeId)) return "magistrate";
  if (SUPREME_COURT.has(nodeId)) return "justice";
  return "judge";
}
