import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { createDb } from "@/db/client";

const DEFAULT_URL = "postgres://webcite:webcite_local@127.0.0.1:54329/postgres";
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

export async function createTestDatabase() {
  const adminUrl = new URL(process.env.TEST_DATABASE_URL ?? DEFAULT_URL);
  if (!LOCAL_HOSTS.has(adminUrl.hostname)) {
    throw new Error("Integration tests only run against a local database");
  }

  const name = `webcite_test_${randomUUID().replaceAll("-", "")}`;
  const admin = postgres(adminUrl.href, { max: 1 });
  await admin`CREATE DATABASE ${admin(name)} TEMPLATE template0`;

  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const db = createDb(url.href, { max: 2 });

  return {
    db,
    async drop() {
      await db.$client.end();
      await admin`DROP DATABASE ${admin(name)} WITH (FORCE)`;
      await admin.end();
    },
  };
}
