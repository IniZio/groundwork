import { describe, expect, test } from "bun:test";
import { loadConfig } from "../src/config";

describe("loadConfig", () => {
  test("defaults", () => {
    expect(loadConfig({})).toEqual({
      storePath: "./data/links.json",
      port: 8080,
      slugLength: 6,
      redirectStatus: 301,
      defaultTtlDays: 30,
    });
  });

  test("reads the environment", () => {
    const config = loadConfig({ LINKS_FILE: "/var/x.json", PORT: "9000", SLUG_LENGTH: "8", REDIRECT_STATUS: "302" });
    expect(config.storePath).toBe("/var/x.json");
    expect(config.port).toBe(9000);
    expect(config.slugLength).toBe(8);
    expect(config.redirectStatus).toBe(302);
  });

  test("rejects values out of range", () => {
    expect(() => loadConfig({ PORT: "0" })).toThrow("PORT must be 1-65535");
    expect(() => loadConfig({ PORT: "abc" })).toThrow("PORT");
    expect(() => loadConfig({ SLUG_LENGTH: "3" })).toThrow("SLUG_LENGTH must be 4-16");
    expect(() => loadConfig({ DEFAULT_TTL_DAYS: "-1" })).toThrow("DEFAULT_TTL_DAYS must be 0-3650");
  });

  test("reads DEFAULT_TTL_DAYS", () => {
    expect(loadConfig({ DEFAULT_TTL_DAYS: "14" }).defaultTtlDays).toBe(14);
  });
});
