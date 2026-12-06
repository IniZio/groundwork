#!/usr/bin/env bun
import { $ } from "bun";

const [pr, ...specs] = Bun.argv.slice(2);
if (!pr || !/^\d+$/.test(pr) || specs.length === 0) {
  console.error("usage: bun pr-links.ts <pr-number> <path>[:line] ...");
  process.exit(2);
}

const view = await $`gh pr view ${pr} --json url,headRefOid`.json() as { url: string; headRefOid: string };
const repoUrl = view.url.replace(/\/pull\/\d+$/, "");

for (const spec of specs) {
  const [path, line] = spec.split(/:(?=\d+$)/);
  const anchor = "diff-" + new Bun.CryptoHasher("sha256").update(path).digest("hex");
  const name = path.split("/").pop();
  const blob = `${repoUrl}/blob/${view.headRefOid}/${path}${line ? `#L${line}` : ""}`;
  const diff = `${view.url}/files#${anchor}${line ? `R${line}` : ""}`;
  console.log(`[\`${name}\`](${blob}) · [diff](${diff})`);
}
