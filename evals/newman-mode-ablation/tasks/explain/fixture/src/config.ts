export interface Config {
  storePath: string;
  port: number;
  slugLength: number;
  redirectStatus: 301 | 302;
  defaultTtlDays: number;
}

type Env = Record<string, string | undefined>;

function intEnv(env: Env, name: string, fallback: number, min: number, max: number): number {
  const raw = env[name];
  const value = raw ? Number.parseInt(raw, 10) : fallback;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(name + " must be " + min + "-" + max + ', got "' + raw + '"');
  }
  return value;
}

export function loadConfig(env: Env = process.env): Config {
  return {
    storePath: env.LINKS_FILE ?? "./data/links.json",
    port: intEnv(env, "PORT", 8080, 1, 65535),
    slugLength: intEnv(env, "SLUG_LENGTH", 6, 4, 16),
    redirectStatus: env.REDIRECT_STATUS === "302" ? 302 : 301,
    defaultTtlDays: intEnv(env, "DEFAULT_TTL_DAYS", 30, 0, 3650),
  };
}
