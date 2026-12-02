import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db/client";
import { authAccounts, authSessions, memberAccess } from "@/db/schema";
import { checkRoles, fetchProfile, readDiscordConfig } from "./discord";
import { getAuth } from "./server";

const RECHECK_MS = 5 * 60 * 1000;

export type Viewer =
  | { status: "signed_out" | "denied" | "unavailable" }
  | {
      status: "reader";
      userId: string;
      discordId: string;
      name: string;
      image: string | null;
      isAdmin: boolean;
      /** Admins can make changes only with two-factor login turned on in Discord. */
      canEdit: boolean;
    };

/** Ends every session and deletes the saved Discord tokens. */
async function revoke(userId: string) {
  const db = getDb();
  await db.delete(authSessions).where(eq(authSessions.userId, userId));
  await db
    .update(authAccounts)
    .set({ accessToken: null, refreshToken: null, idToken: null })
    .where(eq(authAccounts.userId, userId));
}

/**
 * Who is viewing, checked against Discord at most every five minutes.
 * Runs once per request.
 */
export const getViewer = cache(async (): Promise<Viewer> => {
  const requestHeaders = await headers();
  const auth = getAuth();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) return { status: "signed_out" };

  const db = getDb();
  const userId = session.user.id;
  const [account] = await db
    .select()
    .from(authAccounts)
    .where(and(eq(authAccounts.userId, userId), eq(authAccounts.providerId, "discord")));
  if (!account) {
    await revoke(userId);
    return { status: "signed_out" };
  }

  let [access] = await db.select().from(memberAccess).where(eq(memberAccess.discordId, account.accountId));
  const isFresh = access && Date.now() - access.checkedAt.getTime() < RECHECK_MS;

  if (!isFresh) {
    const config = readDiscordConfig();
    if (!config) return { status: "unavailable" };

    let accessToken: string | undefined;
    try {
      const token = await auth.api.getAccessToken({
        body: { accountId: account.id, userId },
        headers: requestHeaders,
      });
      accessToken = token.accessToken;
    } catch {
      accessToken = undefined;
    }
    // Without a token, access stays blocked until Discord can be checked again.
    if (!accessToken) return { status: "unavailable" };

    const roles = await checkRoles(accessToken, config);
    if (roles.status === "denied") {
      await revoke(userId);
      await db
        .insert(memberAccess)
        .values({ discordId: account.accountId, isReader: false, isAdmin: false, mfaEnabled: false, checkedAt: new Date() })
        .onConflictDoUpdate({
          target: memberAccess.discordId,
          set: { isReader: false, isAdmin: false, checkedAt: new Date() },
        });
      return { status: "denied" };
    }
    if (roles.status === "unavailable") return { status: "unavailable" };

    const profile = await fetchProfile(accessToken);
    const values = {
      isReader: true,
      isAdmin: roles.isAdmin,
      mfaEnabled: profile?.mfa_enabled ?? access?.mfaEnabled ?? false,
      checkedAt: new Date(),
    };
    [access] = await db
      .insert(memberAccess)
      .values({ discordId: account.accountId, ...values })
      .onConflictDoUpdate({ target: memberAccess.discordId, set: values })
      .returning();
  }

  if (!access.isReader) return { status: "denied" };
  return {
    status: "reader",
    userId,
    discordId: account.accountId,
    name: session.user.name,
    image: session.user.image ?? null,
    isAdmin: access.isAdmin,
    canEdit: access.isAdmin && access.mfaEnabled,
  };
});

/** Use before loading any forum content. Sends anyone without access to the login page. */
export async function requireReader() {
  const viewer = await getViewer();
  if (viewer.status !== "reader") redirect(`/login?reason=${viewer.status}`);
  return viewer;
}

/** Use before any admin change. */
export async function requireEditor() {
  const viewer = await requireReader();
  if (!viewer.canEdit) throw new Error("Admin access with two-factor login is required");
  return viewer;
}
