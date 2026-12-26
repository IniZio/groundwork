import { mkdtempSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const ROOT = resolve(import.meta.dir, "..", "..");
export const CLI = join(ROOT, "src", "cli.ts");
export const KEY_ARGS = ["submit", "email", '{"to":"a@example.com"}', "--key"];

export function freshDir(): string {
  return mkdtempSync(join(tmpdir(), "jobq-hidden-"));
}

export interface Ran {
  code: number;
  stdout: string;
  stderr: string;
}

export async function run(argv: string[], extraEnv: Record<string, string> = {}): Promise<Ran> {
  const env: Record<string, string | undefined> = { ...process.env };
  delete env.JOBQ_CRASH;
  delete env.JOBQ_DATA;
  Object.assign(env, extraEnv);
  const proc = Bun.spawn([process.execPath, ...argv], { cwd: ROOT, env, stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { code, stdout: stdout.trim(), stderr };
}

export function cli(dataDir: string, args: string[], extraEnv: Record<string, string> = {}): Promise<Ran> {
  return run([CLI, "--data", dataDir, ...args], extraEnv);
}

export async function cliJson(dataDir: string, args: string[]): Promise<any> {
  const ran = await cli(dataDir, args);
  if (ran.code !== 0) {
    throw new Error("cli " + args.join(" ") + " exited " + ran.code + ": " + ran.stderr);
  }
  return JSON.parse(ran.stdout);
}

export function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else out.push(path);
  }
  return out.sort();
}
