import { JobqError } from "./errors.ts";
import type { JobPayload, JobResult, JobState } from "./types.ts";

const KIND = /^[a-z][a-z0-9_.-]{0,63}$/;
const WORKER_ID = /^[A-Za-z0-9_.-]{1,64}$/;
const STATES: JobState[] = ["queued", "running", "done"];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function checkKind(kind: unknown): asserts kind is string {
  if (typeof kind !== "string" || !KIND.test(kind)) {
    throw new JobqError("EINVAL", "invalid job kind: " + JSON.stringify(kind));
  }
}

export function checkPayload(payload: unknown): asserts payload is JobPayload {
  if (!isPlainObject(payload)) {
    throw new JobqError("EINVAL", "payload must be a JSON object");
  }
  try {
    JSON.stringify(payload);
  } catch {
    throw new JobqError("EINVAL", "payload cannot be written as JSON");
  }
}

export function checkWorkerId(workerId: unknown): asserts workerId is string {
  if (typeof workerId !== "string" || !WORKER_ID.test(workerId)) {
    throw new JobqError("EINVAL", "invalid worker id: " + JSON.stringify(workerId));
  }
}

export function checkResult(result: unknown): asserts result is JobResult {
  if (!isPlainObject(result) || typeof result.ok !== "boolean") {
    throw new JobqError("EINVAL", "result must be an object with a boolean ok");
  }
}

export function checkState(state: unknown): asserts state is JobState {
  if (!STATES.includes(state as JobState)) {
    throw new JobqError("EINVAL", "invalid state: " + JSON.stringify(state));
  }
}

export function checkIdempotencyKey(key: unknown): asserts key is string {
  if (typeof key !== "string" || key.length < 1 || key.length > 200) {
    throw new JobqError("EINVAL", "idempotency key must be a string of 1 to 200 characters");
  }
}
