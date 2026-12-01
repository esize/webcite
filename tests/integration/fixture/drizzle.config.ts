import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./tests/integration/fixture/schema.ts",
  out: "./tests/integration/fixture/migrations",
});
