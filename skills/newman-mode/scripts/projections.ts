#!/usr/bin/env bun
import { chmodSync, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const VERSION = "0.4.0";
/** Release digests, each checked once with `gh attestation verify`. A new VERSION needs new digests. */
const SHA256 = new Map([
  ["linux-x64", "328d70361bf13367f77cb3648076d1244d6d60a5a9f15bf6b5e376d31247927b"],
  ["linux-arm64", "7df790249ad02a4848216daf8dc7aca3afb2b8653a690054f9896bf488b7b618"],
  ["darwin-x64", "adc82e9428e19e5a41138dbf02c9acd6dad24949e66078aac701c02a05a3ccb3"],
  ["darwin-arm64", "8edf335b4f009b42561c9dd51bd91d8126d1e6bfe666fb4680b70dbfbd975b84"],
]);

const digest = (bytes: ArrayBuffer) => new Bun.CryptoHasher("sha256").update(bytes).digest("hex");

/** The pinned CLI, downloaded on first use, so every machine draws with the same version whatever is on its PATH. */
export async function projectionsPath(): Promise<string> {
  const target = `${process.platform}-${process.arch}`;
  const want = SHA256.get(target);
  if (!want) throw new Error(`projections ${VERSION} has no pinned build for ${target}`);
  const bin = path.join(process.env.XDG_CACHE_HOME || path.join(homedir(), ".cache"), "groundwork", `projections-${VERSION}`, "projections");
  if (existsSync(bin) && digest(await Bun.file(bin).arrayBuffer()) === want) return bin;

  const url = `https://github.com/githubnext/projections/releases/download/v${VERSION}/gh-projections-${target.replace("x64", "amd64")}`;
  console.error(`downloading projections ${VERSION} once to ${bin}`);
  const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const bytes = await response.arrayBuffer();
  if (digest(bytes) !== want) throw new Error(`${url} does not match its pinned checksum`);
  mkdirSync(path.dirname(bin), { recursive: true });
  const part = `${bin}.${process.pid}`;
  try {
    await Bun.write(part, bytes);
    chmodSync(part, 0o755);
    renameSync(part, bin);
  } finally {
    rmSync(part, { force: true });
  }
  return bin;
}

/** Exits 3 when the CLI can't be had, so a caller can tell that from a bad picture. */
export async function projectionsOrExit(): Promise<string> {
  try {
    return await projectionsPath();
  } catch (e) {
    console.error(`projections is unavailable: ${e instanceof Error ? e.message : e}\nTell the user. Don't draw the picture another way.`);
    process.exit(3);
  }
}

if (import.meta.main) {
  const child = Bun.spawn([await projectionsOrExit(), ...process.argv.slice(2)], { stdio: ["inherit", "inherit", "inherit"] });
  process.exit(await child.exited);
}
