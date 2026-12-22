/** Who a cursor belongs to, as the collab server tells the other editors. */
export type PresenceUser = { id: string; name: string; image: string | null; color: string };

// Readable on white and on dark backgrounds.
const COLORS = ["#d9480f", "#2b8a3e", "#1971c2", "#9c36b5", "#c2255c", "#0c8599", "#e67700", "#5f3dc4"];

/** The same colour for a Reader wherever they appear. */
export function colorOf(userId: string): string {
  let hash = 0;
  for (const char of userId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return COLORS[hash % COLORS.length];
}

/** Only Discord avatars are shown, so a presence state can't load images from elsewhere. */
export const safeImage = (image: string | null) => (image?.startsWith("https://cdn.discordapp.com/") ? image : null);
