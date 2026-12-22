import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const COLLAB_PORT = 3101;
const baseURL = `http://127.0.0.1:${PORT}`;

// Test-only values. Discord is never contacted during browser tests.
const env = {
  DATABASE_URL: "postgres://webcite:webcite_local@127.0.0.1:54329/webcite_e2e",
  BETTER_AUTH_SECRET: "e2e-only-secret-not-used-anywhere-else-0123456789",
  BETTER_AUTH_URL: baseURL,
  DISCORD_CLIENT_ID: "0",
  DISCORD_CLIENT_SECRET: "e2e",
  DISCORD_GUILD_ID: "1",
  DISCORD_READER_ROLE_ID: "2",
  DISCORD_ADMIN_ROLE_ID: "3",
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  use: { baseURL },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      // Made-up data in a separate database, served from a separate folder.
      command: `tsx tests/e2e/seed.ts && next dev --hostname 127.0.0.1 --port ${PORT}`,
      url: baseURL,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        ...env,
        WEBCITE_DIST_DIR: ".next-e2e",
        NEXT_TELEMETRY_DISABLED: "1",
        NEXT_PUBLIC_COLLAB_URL: `ws://127.0.0.1:${COLLAB_PORT}`,
      },
    },
    {
      command: "tsx src/collab/main.ts",
      url: `http://127.0.0.1:${COLLAB_PORT}`,
      reuseExistingServer: false,
      env: { ...env, COLLAB_PORT: String(COLLAB_PORT) },
    },
  ],
});
