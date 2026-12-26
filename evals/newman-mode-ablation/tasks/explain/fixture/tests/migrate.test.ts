import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { migrateFile } from "../scripts/migrate";
import { LinkStore } from "../src/store";
import { tmpStorePath } from "./helpers";

const v1 = [
  { slug: "docs", target: "https://example.com/docs", createdAt: "2025-06-01T00:00:00.000Z", hits: 41 },
  { slug: "status", target: "https://example.com/status", createdAt: "2025-07-01T00:00:00.000Z", hits: 7 },
];

describe("migrateFile", () => {
  test("converts a version 1 file and keeps a backup", () => {
    const path = tmpStorePath();
    writeFileSync(path, JSON.stringify(v1));
    expect(migrateFile(path)).toEqual({ status: "migrated", links: 2, backup: path + ".v1.bak" });
    expect(JSON.parse(readFileSync(path + ".v1.bak", "utf8"))).toEqual(v1);
    const store = LinkStore.open(path);
    expect(store.count()).toBe(2);
    expect(store.get("docs")).toEqual({ ...v1[0], expiresAt: null });
  });

  test("does nothing to a file that is already version 2", () => {
    const path = tmpStorePath();
    writeFileSync(path, JSON.stringify(v1));
    migrateFile(path);
    const before = readFileSync(path, "utf8");
    expect(migrateFile(path)).toEqual({ status: "current" });
    expect(readFileSync(path, "utf8")).toBe(before);
  });

  test("reports a missing file", () => {
    const path = tmpStorePath();
    expect(migrateFile(path)).toEqual({ status: "missing" });
    expect(existsSync(path)).toBe(false);
  });

  test("will not overwrite an existing backup", () => {
    const path = tmpStorePath();
    writeFileSync(path, JSON.stringify(v1));
    writeFileSync(path + ".v1.bak", "keep me");
    expect(() => migrateFile(path)).toThrow("already exists");
    expect(readFileSync(path + ".v1.bak", "utf8")).toBe("keep me");
  });
});
