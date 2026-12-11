import { and, count, eq, gte, max } from "drizzle-orm";
import type { Db } from "@/db/client";
import { authAccounts, authSessions, authUsers, memberAccess, usageEvents } from "@/db/schema";
import { isLegislation, isTemplateKind } from "@/drafting/kinds";

export type UsageAction = (typeof usageEvents.action.enumValues)[number];

export const USAGE_CATEGORIES = {
  search: "Searches",
  legislation: "Legislation drafts",
  filing: "Court filing drafts",
  blank: "Blank drafts",
  filed: "Drafts marked filed",
  shared: "Drafts shared",
  citation: "Citations saved",
  copied: "Citations copied",
  bookmark: "Bookmarks added",
} as const;

export type UsageCategory = keyof typeof USAGE_CATEGORIES;
export type UsageCounts = Record<UsageCategory, number>;

const ACTION_CATEGORIES: Record<Exclude<UsageAction, "draft_started">, UsageCategory> = {
  search: "search",
  draft_filed: "filed",
  draft_shared: "shared",
  citation_saved: "citation",
  citation_copied: "copied",
  bookmark_added: "bookmark",
};

export function categoryOf(action: UsageAction, detail: string | null): UsageCategory {
  if (action !== "draft_started") return ACTION_CATEGORIES[action];
  if (!detail || !isTemplateKind(detail)) return "blank";
  return isLegislation(detail) ? "legislation" : "filing";
}

const emptyCounts = (): UsageCounts =>
  Object.fromEntries(Object.keys(USAGE_CATEGORIES).map((category) => [category, 0])) as UsageCounts;

/** Records what a Reader did. Never fails the action it describes. */
export async function recordUsage(db: Db, userId: string, action: UsageAction, detail: string | null = null) {
  try {
    await db.insert(usageEvents).values({ userId, action, detail, createdAt: new Date() });
  } catch (error) {
    console.error("Could not record usage", error);
  }
}

type Grouped = { userId: string; action: UsageAction; detail: string | null; count: number };

export type UsageSummary = {
  totals: UsageCounts;
  activeUsers: number;
  /** Counts by Draft kind and by search type, most used first. */
  draftKinds: { kind: string | null; count: number }[];
  searchKinds: { kind: string | null; count: number }[];
  byUser: Map<string, UsageCounts>;
};

const ranked = (counts: Map<string | null, number>) =>
  [...counts].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count);

/** Usage over the last few days, or for all time. */
export async function loadUsage(db: Db, days: number | null): Promise<UsageSummary> {
  const since = days === null ? null : new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const rows: Grouped[] = await db
    .select({
      userId: usageEvents.userId,
      action: usageEvents.action,
      detail: usageEvents.detail,
      count: count(),
    })
    .from(usageEvents)
    .where(since ? gte(usageEvents.createdAt, since) : undefined)
    .groupBy(usageEvents.userId, usageEvents.action, usageEvents.detail);

  const totals = emptyCounts();
  const byUser = new Map<string, UsageCounts>();
  const draftKinds = new Map<string | null, number>();
  const searchKinds = new Map<string | null, number>();
  for (const row of rows) {
    const category = categoryOf(row.action, row.detail);
    totals[category] += row.count;
    const user = byUser.get(row.userId) ?? emptyCounts();
    user[category] += row.count;
    byUser.set(row.userId, user);
    if (row.action === "draft_started") draftKinds.set(row.detail, (draftKinds.get(row.detail) ?? 0) + row.count);
    if (row.action === "search") searchKinds.set(row.detail, (searchKinds.get(row.detail) ?? 0) + row.count);
  }
  return { totals, activeUsers: byUser.size, draftKinds: ranked(draftKinds), searchKinds: ranked(searchKinds), byUser };
}

export type UserStatus = "admin" | "reader" | "no_access";

export type UserRow = {
  userId: string;
  name: string;
  image: string | null;
  discordId: string | null;
  status: UserStatus;
  joinedAt: Date;
  lastActiveAt: Date | null;
};

const later = (a: Date | null | undefined, b: Date | null | undefined) => (a && b ? (a > b ? a : b) : (a ?? b ?? null));

/** Everyone who has signed in, most recently active first. */
export async function listUsers(db: Db): Promise<UserRow[]> {
  const [users, lastEvents, lastSessions] = await Promise.all([
    db
      .select({
        userId: authUsers.id,
        name: authUsers.name,
        image: authUsers.image,
        joinedAt: authUsers.createdAt,
        discordId: authAccounts.accountId,
        isReader: memberAccess.isReader,
        isAdmin: memberAccess.isAdmin,
      })
      .from(authUsers)
      .leftJoin(authAccounts, and(eq(authAccounts.userId, authUsers.id), eq(authAccounts.providerId, "discord")))
      .leftJoin(memberAccess, eq(memberAccess.discordId, authAccounts.accountId)),
    db
      .select({ userId: usageEvents.userId, at: max(usageEvents.createdAt) })
      .from(usageEvents)
      .groupBy(usageEvents.userId),
    db
      .select({ userId: authSessions.userId, at: max(authSessions.updatedAt) })
      .from(authSessions)
      .groupBy(authSessions.userId),
  ]);
  const eventAt = new Map(lastEvents.map((row) => [row.userId, row.at]));
  const sessionAt = new Map(lastSessions.map((row) => [row.userId, row.at]));
  return users
    .map((user) => ({
      userId: user.userId,
      name: user.name,
      image: user.image,
      discordId: user.discordId,
      status: (!user.isReader ? "no_access" : user.isAdmin ? "admin" : "reader") as UserStatus,
      joinedAt: user.joinedAt,
      lastActiveAt: later(eventAt.get(user.userId), sessionAt.get(user.userId)),
    }))
    .sort((a, b) => (b.lastActiveAt?.getTime() ?? 0) - (a.lastActiveAt?.getTime() ?? 0));
}

/** What the Reader's own download includes: when they did what, with no other detail. */
export async function exportUsage(db: Db, userId: string) {
  return db
    .select({ action: usageEvents.action, detail: usageEvents.detail, createdAt: usageEvents.createdAt })
    .from(usageEvents)
    .where(eq(usageEvents.userId, userId))
    .orderBy(usageEvents.createdAt);
}
