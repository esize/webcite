import type { Officer, Participant } from "@/admin/corrections";

/** Offered as suggestions. Admins can type any other role. */
export const SUGGESTED_ROLES = [
  "Plaintiff",
  "Defendant",
  "Prosecution",
  "Counsel for the Plaintiff",
  "Counsel for the Defendant",
  "Counsel for the Prosecution",
  "Witness",
  "Amicus curiae",
];

export function isSamePerson(a: Officer, b: Officer) {
  if (a.forumUserId && b.forumUserId) return a.forumUserId === b.forumUserId;
  return a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
}

/** Groups Participants by role: suggested roles first, in their usual order, then others A to Z. */
export function groupByRole(participants: Participant[]) {
  const groups = new Map<string, Participant[]>();
  for (const participant of participants) {
    groups.set(participant.role, [...(groups.get(participant.role) ?? []), participant]);
  }
  const rank = (role: string) => {
    const index = SUGGESTED_ROLES.findIndex((item) => item.toLowerCase() === role.toLowerCase());
    return index === -1 ? SUGGESTED_ROLES.length : index;
  };
  return [...groups.entries()]
    .map(([role, people]) => ({ role, people }))
    .sort((a, b) => rank(a.role) - rank(b.role) || a.role.localeCompare(b.role));
}
