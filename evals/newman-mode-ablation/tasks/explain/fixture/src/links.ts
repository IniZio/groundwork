import type { LinkRecord, LinkStore } from "./store";

export class ValidationError extends Error {}
export class ConflictError extends Error {}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,31}$/;
const RESERVED = new Set(["api", "health"]);
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const MAX_TARGET_LENGTH = 2048;
const DAY_MS = 86_400_000;

export const MAX_TTL_DAYS = 3650;

export interface CreateInput {
  target: string;
  slug?: string;
  ttlDays?: number;
}

export interface CreateOptions {
  slugLength: number;
  defaultTtlDays: number;
  now?: Date;
}

export type Resolution =
  | { status: "found"; link: LinkRecord }
  | { status: "expired"; link: LinkRecord }
  | { status: "missing" };

export function validateSlug(slug: unknown): string {
  if (typeof slug !== "string" || !SLUG_RE.test(slug)) {
    throw new ValidationError("slug must be 3-32 characters of a-z, 0-9 and dashes");
  }
  if (RESERVED.has(slug)) {
    throw new ValidationError('slug "' + slug + '" is reserved');
  }
  return slug;
}

export function validateTtl(ttlDays: unknown): number {
  if (typeof ttlDays !== "number" || !Number.isInteger(ttlDays) || ttlDays < 0 || ttlDays > MAX_TTL_DAYS) {
    throw new ValidationError("ttlDays must be a whole number of days from 0 to " + MAX_TTL_DAYS);
  }
  return ttlDays;
}

export function isExpired(link: LinkRecord, now: Date = new Date()): boolean {
  return link.expiresAt !== null && Date.parse(link.expiresAt) <= now.getTime();
}

export function parseCreateInput(raw: Record<string, unknown>): CreateInput {
  const { target, slug, ttlDays } = raw;
  if (typeof target !== "string" || target.trim() === "") {
    throw new ValidationError("target is required");
  }
  if (target.length > MAX_TARGET_LENGTH) {
    throw new ValidationError("target is longer than " + MAX_TARGET_LENGTH + " characters");
  }
  if (!URL.canParse(target)) {
    throw new ValidationError("target is not a valid URL");
  }
  const input: CreateInput = { target: new URL(target).toString() };
  if (slug !== undefined) input.slug = validateSlug(slug);
  if (ttlDays !== undefined) input.ttlDays = validateTtl(ttlDays);
  return input;
}

export function randomSlug(length: number): string {
  let slug = "";
  for (let i = 0; i < length; i++) {
    slug += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return slug;
}

export function createLink(store: LinkStore, input: CreateInput, opts: CreateOptions): LinkRecord {
  const { target } = input;
  const ttlDays = input.ttlDays ?? opts.defaultTtlDays;
  let slug: string;
  if (input.slug !== undefined) {
    slug = input.slug;
    if (store.has(slug)) {
      throw new ConflictError('slug "' + slug + '" is already taken');
    }
  } else {
    do {
      slug = randomSlug(opts.slugLength);
    } while (store.has(slug));
  }
  const now = opts.now ?? new Date();
  const expiresAt = ttlDays === 0 ? null : new Date(now.getTime() + ttlDays * DAY_MS).toISOString();
  const record: LinkRecord = { slug, target, createdAt: now.toISOString(), hits: 0, expiresAt };
  store.insert(record);
  return record;
}

export function resolveLink(store: LinkStore, slug: string, now: Date = new Date()): Resolution {
  const link = store.get(slug);
  if (!link) return { status: "missing" };
  if (isExpired(link, now)) return { status: "expired", link };
  store.recordHit(slug);
  return { status: "found", link };
}

export function purgeExpired(store: LinkStore, now: Date = new Date()): number {
  let purged = 0;
  for (const link of store.all()) {
    if (isExpired(link, now) && store.remove(link.slug)) purged += 1;
  }
  return purged;
}
