import { describe, expect, it, vi } from "vitest";
import { checkRoles, fetchProfile, readDiscordConfig } from "./discord";

const config = { guildId: "100", readerRoleId: "200", adminRoleId: "300" };

function fakeFetch(status: number, body: unknown) {
  return vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
}

describe("checkRoles", () => {
  it.each([
    [["200"], { status: "allowed", isAdmin: false }],
    [["300"], { status: "allowed", isAdmin: true }],
    [["200", "300"], { status: "allowed", isAdmin: true }],
    [["999"], { status: "denied" }],
    [[], { status: "denied" }],
  ])("roles %j give %j", async (roles, expected) => {
    expect(await checkRoles("token", config, fakeFetch(200, { roles }))).toEqual(expected);
  });

  it.each([401, 403, 404])("denies access when Discord answers %i", async (status) => {
    expect(await checkRoles("token", config, fakeFetch(status, {}))).toEqual({ status: "denied" });
  });

  it.each([429, 500, 503])("blocks access without denying it when Discord answers %i", async (status) => {
    expect(await checkRoles("token", config, fakeFetch(status, {}))).toEqual({ status: "unavailable" });
  });

  it("blocks access on unexpected data or network errors", async () => {
    expect(await checkRoles("token", config, fakeFetch(200, { roles: "200" }))).toEqual({ status: "unavailable" });
    const failing = vi.fn<typeof fetch>(async () => {
      throw new Error("offline");
    });
    expect(await checkRoles("token", config, failing)).toEqual({ status: "unavailable" });
  });

  it("asks Discord for one server's membership only, without following redirects", async () => {
    const request = fakeFetch(200, { roles: ["200"] });
    await checkRoles("secret-token", config, request);
    const [url, init] = request.mock.calls[0];
    expect(String(url)).toBe("https://discord.com/api/v10/users/@me/guilds/100/member");
    expect(init).toMatchObject({ redirect: "manual", headers: { authorization: "Bearer secret-token" } });
  });
});

describe("fetchProfile", () => {
  it("keeps Discord's profile and checks the fields WebCite uses", async () => {
    const profile = await fetchProfile("t", fakeFetch(200, { id: "42", username: "sample", mfa_enabled: true, locale: "en-US" }));
    expect(profile).toMatchObject({ id: "42", username: "sample", mfa_enabled: true, locale: "en-US" });
    expect(await fetchProfile("t", fakeFetch(200, { id: "not a number", username: "x" }))).toBeNull();
    expect(await fetchProfile("t", fakeFetch(401, {}))).toBeNull();
  });
});

it("refuses to run without every server and role ID", () => {
  expect(readDiscordConfig({ DISCORD_GUILD_ID: "1", DISCORD_READER_ROLE_ID: "2" })).toBeNull();
  expect(readDiscordConfig({ DISCORD_GUILD_ID: "1", DISCORD_READER_ROLE_ID: "2", DISCORD_ADMIN_ROLE_ID: "3" })).toEqual({
    guildId: "1",
    readerRoleId: "2",
    adminRoleId: "3",
  });
});
