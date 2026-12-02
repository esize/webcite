import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import type { BrowserContext } from "@playwright/test";

export const E2E_SECRET = "e2e-only-secret-not-used-anywhere-else-0123456789";

/** Signs a session token the way Better Auth does: token, a dot, then a base64 HMAC-SHA256. */
function signed(token: string) {
  const signature = createHmac("sha256", E2E_SECRET).update(token).digest("base64");
  return encodeURIComponent(`${token}.${signature}`);
}

export async function signInAs(context: BrowserContext, person: "reader" | "admin" | "admin_no_mfa" | "former" | "leaver") {
  const tokens = JSON.parse(readFileSync(".next-e2e-sessions.json", "utf8")) as Record<string, string>;
  await context.addCookies([
    { name: "better-auth.session_token", value: signed(tokens[person]), domain: "127.0.0.1", path: "/" },
  ]);
}
