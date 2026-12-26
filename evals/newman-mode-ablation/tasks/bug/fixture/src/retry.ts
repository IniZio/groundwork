import { ConflictError, TransientStoreError } from "./errors.ts";

export interface RetryOptions {
  attempts: number;
  baseDelayMs: number;
  factor: number;
  sleep: (ms: number) => Promise<void>;
  retryable: (error: unknown) => boolean;
  onRetry?: (error: unknown, attempt: number, delayMs: number) => void;
}

export function isRetryable(error: unknown): boolean {
  return error instanceof TransientStoreError || error instanceof ConflictError;
}

export function realSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const DEFAULT_RETRY: RetryOptions = {
  attempts: 3,
  baseDelayMs: 10,
  factor: 2,
  sleep: realSleep,
  retryable: isRetryable,
};

export function backoffDelay(attempt: number, baseDelayMs: number, factor: number): number {
  return baseDelayMs * Math.pow(factor, attempt - 1);
}

export async function retry<T>(
  fn: (attempt: number) => T | Promise<T>,
  options: Partial<RetryOptions> = {},
): Promise<T> {
  const opts: RetryOptions = { ...DEFAULT_RETRY, ...options };
  const attempts = Math.max(1, Math.floor(opts.attempts));
  let attempt = 1;
  for (;;) {
    try {
      return await fn(attempt);
    } catch (error) {
      if (attempt >= attempts || !opts.retryable(error)) throw error;
      const delay = backoffDelay(attempt, opts.baseDelayMs, opts.factor);
      if (opts.onRetry) opts.onRetry(error, attempt, delay);
      await opts.sleep(delay);
      attempt++;
    }
  }
}
