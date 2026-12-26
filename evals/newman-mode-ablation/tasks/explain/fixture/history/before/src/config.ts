export interface Config {
  storePath: string;
  port: number;
  slugLength: number;
  redirectStatus: 301 | 302;
}

type Env = Record<string, string | undefined>;

export function loadConfig(env: Env = process.env): Config {
  const port = env.PORT ? Number.parseInt(env.PORT, 10) : 8080;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be 1-65535, got "' + env.PORT + '"');
  }
  const slugLength = env.SLUG_LENGTH ? Number.parseInt(env.SLUG_LENGTH, 10) : 6;
  if (!Number.isInteger(slugLength) || slugLength < 4 || slugLength > 16) {
    throw new Error('SLUG_LENGTH must be 4-16, got "' + env.SLUG_LENGTH + '"');
  }
  return {
    storePath: env.LINKS_FILE ?? "./data/links.json",
    port,
    slugLength,
    redirectStatus: env.REDIRECT_STATUS === "302" ? 302 : 301,
  };
}
