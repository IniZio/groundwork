import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { resolveConfig } from "../../config/resolve.mjs";

/** True unless the repo containing `dir` sets rules["branch-name"] to "off". A directory outside any git repo, or a config that fails to load, reads as on, because the rule is on by default. */
export function branchNameEnabled(dir: string): boolean {
  try {
    let at = dir;
    while (!existsSync(at) && path.dirname(at) !== at) at = path.dirname(at);
    const top = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: at, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    if (top.status !== 0) return true;
    return resolveConfig(top.stdout.trim()).rules["branch-name"].severity === "error";
  } catch {
    return true;
  }
}
