import { join } from "node:path";
import { JobqError } from "./errors.ts";
import { isJobId, newJobId } from "./ids.ts";
import { createExclusive, listNames, readJson, writeAtomic } from "./storage.ts";
import type {
  ClaimRecord,
  Job,
  JobPayload,
  JobRecord,
  JobResult,
  ListFilter,
  QueueOptions,
  QueueStats,
  ResultRecord,
  SubmitOptions,
} from "./types.ts";
import { checkIdempotencyKey, checkKind, checkPayload, checkResult, checkState, checkWorkerId } from "./validate.ts";

const submittedKeys = new Map<string, string>();

export class Queue {
  readonly dataDir: string;
  private readonly now: () => number;

  constructor(dataDir: string, options: QueueOptions = {}) {
    if (typeof dataDir !== "string" || dataDir === "") {
      throw new JobqError("EINVAL", "data directory is required");
    }
    this.dataDir = dataDir;
    this.now = options.now ?? Date.now;
  }

  private jobPath(id: string): string {
    return join(this.dataDir, "jobs", id + ".json");
  }

  private claimPath(id: string): string {
    return join(this.dataDir, "claims", id + ".json");
  }

  private resultPath(id: string): string {
    return join(this.dataDir, "results", id + ".json");
  }

  private compose(record: JobRecord): Job {
    const job: Job = { ...record, state: "queued" };
    const claim = readJson<ClaimRecord>(this.claimPath(record.id));
    if (claim) {
      job.state = "running";
      job.workerId = claim.workerId;
      job.claimedAt = claim.claimedAt;
    }
    const done = readJson<ResultRecord>(this.resultPath(record.id));
    if (done) {
      job.state = "done";
      job.result = done.result;
      job.finishedAt = done.finishedAt;
    }
    return job;
  }

  submit(kind: string, payload: JobPayload, options: SubmitOptions = {}): Job {
    checkKind(kind);
    checkPayload(payload);
    const key = options.idempotencyKey;
    if (key !== undefined) {
      checkIdempotencyKey(key);
      const existing = submittedKeys.get(this.dataDir + "\n" + key);
      if (existing !== undefined) return this.get(existing);
    }
    const record: JobRecord = { id: newJobId(), kind, payload, createdAt: this.now() };
    writeAtomic(this.jobPath(record.id), record);
    if (key !== undefined) submittedKeys.set(this.dataDir + "\n" + key, record.id);
    return this.compose(record);
  }

  get(id: string): Job {
    if (!isJobId(id)) {
      throw new JobqError("EINVAL", "invalid job id: " + JSON.stringify(id));
    }
    const record = readJson<JobRecord>(this.jobPath(id));
    if (!record) {
      throw new JobqError("ENOTFOUND", "no such job: " + id);
    }
    return this.compose(record);
  }

  list(filter: ListFilter = {}): Job[] {
    if (filter.state !== undefined) checkState(filter.state);
    const jobs: Job[] = [];
    for (const name of listNames(join(this.dataDir, "jobs"))) {
      const record = readJson<JobRecord>(join(this.dataDir, "jobs", name));
      if (!record) continue;
      const job = this.compose(record);
      if (filter.state === undefined || job.state === filter.state) jobs.push(job);
    }
    jobs.sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return jobs;
  }

  claim(workerId: string): Job | undefined {
    checkWorkerId(workerId);
    for (const job of this.list({ state: "queued" })) {
      const claim: ClaimRecord = { workerId, claimedAt: this.now() };
      if (createExclusive(this.claimPath(job.id), claim)) {
        return this.get(job.id);
      }
    }
    return undefined;
  }

  complete(id: string, result: JobResult): Job {
    checkResult(result);
    const job = this.get(id);
    if (job.state === "queued") {
      throw new JobqError("ESTATE", "job is not claimed: " + id);
    }
    if (job.state === "done") {
      throw new JobqError("ESTATE", "job is already done: " + id);
    }
    const record: ResultRecord = { result, finishedAt: this.now() };
    if (!createExclusive(this.resultPath(id), record)) {
      throw new JobqError("ESTATE", "job is already done: " + id);
    }
    return this.get(id);
  }

  stats(): QueueStats {
    const stats: QueueStats = { queued: 0, running: 0, done: 0, total: 0 };
    for (const job of this.list()) {
      stats[job.state] += 1;
      stats.total += 1;
    }
    return stats;
  }
}

export function openQueue(dataDir: string, options: QueueOptions = {}): Queue {
  return new Queue(dataDir, options);
}
