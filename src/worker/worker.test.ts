import { DrizzleQueryError } from "drizzle-orm/errors";
import { describe, expect, it } from "vitest";
import { readConfig } from "./config";
import { describeError } from "./log";
import {
  afterRun,
  initialSchedule,
  nextKind,
  RECENT_EVERY_MS,
  RETRY_AFTER_MS,
} from "./schedule";

const env = {
  DATABASE_URL: "postgres://localhost/webcite",
  XENFORO_API_KEY: "secret-key",
  XENFORO_USER_ID: "1",
  SYNC_ENABLED: "true",
};

describe("worker settings", () => {
  it("keeps attachment downloads off by default", () => {
    expect(readConfig(env).STORE_ATTACHMENTS).toBe("false");
  });

  it.each([undefined, "false", "1"])("does not start when SYNC_ENABLED is %s", (value) => {
    expect(() => readConfig({ ...env, SYNC_ENABLED: value })).toThrow(
      "Missing or invalid settings: SYNC_ENABLED",
    );
  });

  it("does not show setting values in errors", () => {
    expect(() =>
      readConfig({ ...env, XENFORO_USER_ID: "private-value" }),
    ).toThrow(/^Missing or invalid settings: XENFORO_USER_ID$/);
  });
});

it("leaves database values out of logged errors", () => {
  const cause = Object.assign(new Error("post text"), { code: "23505" });
  const error = new DrizzleQueryError("insert", ["post text"], cause);
  const logged = JSON.stringify(describeError(error));
  expect(logged).not.toContain("post text");
  expect(logged).toContain("23505");
});

describe("schedule", () => {
  const completed = { status: "completed" } as const;

  it("runs recent changes between parts of a full check", () => {
    let state = afterRun(initialSchedule(), "recent", completed, 0, 1);
    expect(nextKind(state, 1)).toBe("full");

    state = afterRun(state, "full", { status: "stopped", reason: "paused" }, 1, 2);
    expect(nextKind(state, 2)).toBe("full");
    expect(nextKind(state, RECENT_EVERY_MS)).toBe("recent");
  });

  it("waits after a failure", () => {
    const result = { status: "stopped", reason: "wrong_key" } as const;
    const state = afterRun(initialSchedule(), "recent", result, 0, 10);
    expect(nextKind(state, 10 + RETRY_AFTER_MS - 1)).toBeNull();
    expect(nextKind(state, 10 + RETRY_AFTER_MS)).toBe("recent");
  });
});
