import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { deployTasks } from "@/db/schema";
import { DEPLOY_TASKS, runDeployTasks } from "@/worker/deploy-tasks";
import { createTestDatabase } from "./database";

let database: Awaited<ReturnType<typeof createTestDatabase>>;

beforeAll(async () => {
  database = await createTestDatabase();
  await migrate(database.db, { migrationsFolder: "./drizzle" });
});

afterAll(async () => {
  await database?.drop();
});

it("runs each task once, and stops at one that fails until the next start", async () => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  const first = vi.fn(async () => ({}));
  const flaky = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue({});
  const last = vi.fn(async () => ({}));
  const tasks = [
    { name: "first", run: first },
    { name: "flaky", run: flaky },
    { name: "last", run: last },
  ];

  expect(await runDeployTasks(database.db, tasks)).toBe("flaky");
  expect(last).not.toHaveBeenCalled();
  expect(await runDeployTasks(database.db, tasks)).toBeNull();
  expect(await runDeployTasks(database.db, tasks)).toBeNull();

  expect(first).toHaveBeenCalledTimes(1);
  expect(flaky).toHaveBeenCalledTimes(2);
  expect(last).toHaveBeenCalledTimes(1);
  const done = await database.db.select({ name: deployTasks.name }).from(deployTasks);
  expect(done.map((row) => row.name).toSorted()).toEqual(["first", "flaky", "last"]);
});

it("runs the shipped tasks on an empty database", async () => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  expect(await runDeployTasks(database.db, DEPLOY_TASKS)).toBeNull();
});
