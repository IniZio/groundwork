export type JobState = "queued" | "running" | "done";

export type JobPayload = Record<string, unknown>;

export interface JobResult {
  ok: boolean;
  output?: unknown;
}

export interface JobRecord {
  id: string;
  kind: string;
  payload: JobPayload;
  createdAt: number;
  idempotencyKey?: string;
}

export interface ClaimRecord {
  workerId: string;
  claimedAt: number;
}

export interface ResultRecord {
  result: JobResult;
  finishedAt: number;
}

export interface Job extends JobRecord {
  state: JobState;
  workerId?: string;
  claimedAt?: number;
  result?: JobResult;
  finishedAt?: number;
}

export interface ListFilter {
  state?: JobState;
}

export interface QueueStats {
  queued: number;
  running: number;
  done: number;
  total: number;
}

export interface QueueOptions {
  now?: () => number;
}

export interface SubmitOptions {
  idempotencyKey?: string;
}
