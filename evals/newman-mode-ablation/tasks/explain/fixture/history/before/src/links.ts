import type { LinkRecord, LinkStore } from "./store";

export class ValidationError extends Error {}
export class ConflictError extends Error {}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,31}$/;
const RESERVED = new Set(["api", "health"]);
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const MAX_TARGET_LENGTH = 2048;

export interface CreateInput {
  target: string;
  slug?: string;
}

export interface CreateOptions {
  slugLength: number;
  now?: Date;
}

export function validateTarget(target: unknown): string {
  if (typeof target !== "string" || target.trim() === "") {
    throw new ValidationError("target is required");
  }
  if (target.length > MAX_TARGET_LENGTH) {
    throw new ValidationError("target is longer than " + MAX_TARGET_LENGTH + " characters");
  }
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    throw new ValidationError("target is not a valid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ValidationError("target must be an http or https URL");
  }
  return url.toString();
}

export function validateSlug(slug: unknown): string {
  if (typeof slug !== "string" || !SLUG_RE.test(slug)) {
    throw new ValidationError("slug must be 3-32 characters of a-z, 0-9 and dashes");
  }
  if (RESERVED.has(slug)) {
    throw new ValidationError('slug "' + slug + '" is reserved');
  }
  return slug;
}

export function randomSlug(length: number): string {
  let slug = "";
  for (let i = 0; i < length; i++) {
    slug += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return slug;
}

export function createLink(store: LinkStore, input: CreateInput, opts: CreateOptions): LinkRecord {
  const target = validateTarget(input.target);
  let slug: string;
  if (input.slug !== undefined) {
    slug = validateSlug(input.slug);
    if (store.has(slug)) {
      throw new ConflictError('slug "' + slug + '" is already taken');
    }
  } else {
    do {
      slug = randomSlug(opts.slugLength);
    } while (store.has(slug));
  }
  const now = opts.now ?? new Date();
  const record: LinkRecord = { slug, target, createdAt: now.toISOString(), hits: 0 };
  store.insert(record);
  return record;
}

export function resolveLink(store: LinkStore, slug: string): LinkRecord | undefined {
  const link = store.get(slug);
  if (!link) return undefined;
  store.recordHit(slug);
  return link;
}
