import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./helpers.ts";

test("package.json lists no dependencies (decision 0004)", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  for (const field of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
    expect(Object.keys(pkg[field] ?? {})).toEqual([]);
  }
  expect(pkg.type).toBe("module");
});
