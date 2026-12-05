export const SITE_NAME = "WebCite";
export const SITE_DESCRIPTION =
  "An unofficial, private reference for finding and citing DemocracyCraft legislation, court cases and executive orders.";
export const BRAND_COLOR = "#4f46e5";

/** Shared by every page's Open Graph tags, since a page's own `openGraph` replaces its layout's. */
export const OPEN_GRAPH = { siteName: SITE_NAME, locale: "en_US" };

export function siteUrl() {
  try {
    return new URL(process.env.BETTER_AUTH_URL ?? "");
  } catch {
    return new URL("http://127.0.0.1:3000");
  }
}
