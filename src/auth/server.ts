import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "@/db/client";
import { authAccounts, authSessions, authUsers, authVerifications, memberAccess } from "@/db/schema";
import { checkRoles, fetchProfile, readDiscordConfig } from "./discord";

const DAY = 24 * 60 * 60;

function avatarUrl(profile: { id: string; avatar?: string | null }) {
  return profile.avatar ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png` : undefined;
}

function createAuth() {
  return betterAuth({
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: { user: authUsers, session: authSessions, account: authAccounts, verification: authVerifications },
    }),
    socialProviders: {
      discord: {
        clientId: process.env.DISCORD_CLIENT_ID ?? "",
        clientSecret: process.env.DISCORD_CLIENT_SECRET ?? "",
        // Only what Webcite needs: who you are, and your roles in one server. No email.
        disableDefaultScope: true,
        scope: ["identify", "guilds.members.read"],
        /**
         * Runs before sign-in completes, so people without a role never get a session.
         * Returning null refuses the sign-in.
         */
        async getUserInfo(token) {
          const config = readDiscordConfig();
          if (!config || !token.accessToken) return null;

          const profile = await fetchProfile(token.accessToken);
          if (!profile) return null;
          const roles = await checkRoles(token.accessToken, config);
          if (roles.status !== "allowed") return null;

          await getDb()
            .insert(memberAccess)
            .values({
              discordId: profile.id,
              isReader: true,
              isAdmin: roles.isAdmin,
              mfaEnabled: profile.mfa_enabled ?? false,
              checkedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: memberAccess.discordId,
              set: { isReader: true, isAdmin: roles.isAdmin, mfaEnabled: profile.mfa_enabled ?? false, checkedAt: new Date() },
            });

          return {
            user: {
              name: profile.global_name || profile.username,
              email: `${profile.id}@discord-users.invalid`,
              emailVerified: false,
              image: avatarUrl(profile),
            },
            data: profile,
          };
        },
      },
    },
    account: { encryptOAuthTokens: true },
    session: { expiresIn: 7 * DAY, updateAge: DAY },
    advanced: { ipAddress: { disableIpTracking: true } },
    databaseHooks: {
      session: {
        create: {
          // Keep no IP address or browser details with sessions.
          before: async (session) => ({ data: { ...session, ipAddress: null, userAgent: null } }),
        },
      },
    },
    telemetry: { enabled: false },
    plugins: [nextCookies()],
  });
}

let auth: ReturnType<typeof createAuth> | undefined;

/** Created on first use, so builds do not need a database. */
export function getAuth() {
  auth ??= createAuth();
  return auth;
}
