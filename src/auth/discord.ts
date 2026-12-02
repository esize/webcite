import type { DiscordProfile as FullDiscordProfile } from "better-auth/social-providers";
import { z } from "zod";

const API = "https://discord.com/api/v10";

export type DiscordAccessConfig = { guildId: string; readerRoleId: string; adminRoleId: string };

export function readDiscordConfig(env: Record<string, string | undefined> = process.env): DiscordAccessConfig | null {
  const { DISCORD_GUILD_ID: guildId, DISCORD_READER_ROLE_ID: readerRoleId, DISCORD_ADMIN_ROLE_ID: adminRoleId } = env;
  // Without all three IDs, nobody can sign in.
  if (!guildId || !readerRoleId || !adminRoleId) return null;
  return { guildId, readerRoleId, adminRoleId };
}

// Checks the fields Webcite uses, and keeps the rest of Discord's profile as sent.
const profileSchema = z.looseObject({
  id: z.string().regex(/^\d+$/),
  username: z.string(),
  global_name: z.string().nullish(),
  avatar: z.string().nullish(),
  mfa_enabled: z.boolean().optional(),
});
export type DiscordProfile = z.infer<typeof profileSchema> & FullDiscordProfile;

const memberSchema = z.object({ roles: z.array(z.string()) });

export type RoleCheck =
  | { status: "allowed"; isAdmin: boolean }
  | { status: "denied" }
  | { status: "unavailable" };

async function discordGet(path: string, accessToken: string, fetcher: typeof fetch) {
  return fetcher(`${API}${path}`, {
    headers: { authorization: `Bearer ${accessToken}` },
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });
}

export async function fetchProfile(accessToken: string, fetcher: typeof fetch = fetch): Promise<DiscordProfile | null> {
  try {
    const response = await discordGet("/users/@me", accessToken, fetcher);
    if (!response.ok) return null;
    const parsed = profileSchema.safeParse(await response.json());
    // Discord sends its full profile, which Better Auth expects. Only the fields above are checked.
    return parsed.success ? (parsed.data as DiscordProfile) : null;
  } catch {
    return null;
  }
}

/** Checks the user's roles in the approved server. The admin role alone also grants access. */
export async function checkRoles(
  accessToken: string,
  config: DiscordAccessConfig,
  fetcher: typeof fetch = fetch,
): Promise<RoleCheck> {
  try {
    const response = await discordGet(`/users/@me/guilds/${config.guildId}/member`, accessToken, fetcher);
    // Not a member, or Webcite's permission was removed.
    if (response.status === 401 || response.status === 403 || response.status === 404) return { status: "denied" };
    if (!response.ok) return { status: "unavailable" };
    const parsed = memberSchema.safeParse(await response.json());
    if (!parsed.success) return { status: "unavailable" };

    const isAdmin = parsed.data.roles.includes(config.adminRoleId);
    const isReader = isAdmin || parsed.data.roles.includes(config.readerRoleId);
    return isReader ? { status: "allowed", isAdmin } : { status: "denied" };
  } catch {
    return { status: "unavailable" };
  }
}
