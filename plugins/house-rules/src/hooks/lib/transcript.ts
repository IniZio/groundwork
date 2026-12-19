import { closeSync, openSync, readSync, statSync } from "node:fs";
import { hasBlocks, isEntry } from "./generated/transcript-validators.mjs";
import type { RawBlock } from "./transcript-schemas.js";

export interface ToolUseBlock {
  kind: "tool_use";
  id?: string;
  name?: string;
  filePath?: string;
  command?: string;
}

export interface ToolResultBlock {
  kind: "tool_result";
  toolUseId?: string;
}

export type TranscriptBlock = ToolUseBlock | ToolResultBlock;

export interface TranscriptEntry {
  type?: string;
  /** The raw `timestamp` string, present only when it is a non-empty string. */
  timestamp?: string;
  /** `Date.parse(timestamp)`; NaN when absent or unparseable. */
  timeMs: number;
  cwd: string;
  /** tool_use and tool_result blocks of the entry's content array, in order. */
  blocks: TranscriptBlock[];
}

function toBlock(raw: RawBlock): TranscriptBlock | null {
  if (raw.type === "tool_use") {
    return { kind: "tool_use", id: raw.id, name: raw.name, filePath: raw.input?.file_path, command: raw.input?.command };
  }
  if (raw.type === "tool_result") return { kind: "tool_result", toolUseId: raw.tool_use_id };
  return null;
}

/** One transcript line as a typed record, or null when it is not JSON or its fields have the wrong types. */
export function parseTranscriptLine(line: string): TranscriptEntry | null {
  const text = line.trim();
  if (!text) return null;
  let json: unknown;
  try { json = JSON.parse(text); } catch { return null; }
  if (!isEntry(json)) return null;

  const blocks: TranscriptBlock[] = [];
  if (hasBlocks(json)) {
    for (const item of (json.message ? json.message.content : json.content) ?? []) {
      const block = toBlock(item);
      if (block) blocks.push(block);
    }
  }
  const timestamp = json.timestamp || undefined;
  return {
    type: json.type,
    timestamp,
    timeMs: timestamp ? Date.parse(timestamp) : NaN,
    cwd: json.cwd ?? "",
    blocks,
  };
}

export function parseTranscript(raw: string): TranscriptEntry[] {
  const entries: TranscriptEntry[] = [];
  for (const line of raw.split("\n")) {
    const entry = parseTranscriptLine(line);
    if (entry) entries.push(entry);
  }
  return entries;
}

const CHUNK_BYTES = 1 << 20;

/**
 * Entries of a transcript file in order, read in fixed-size chunks so memory stays bounded by the
 * longest line instead of the whole file. Lines split on the 0x0A byte before decoding, so a
 * multi-byte character straddling two chunks is decoded whole. Throws when the file cannot be opened.
 */
export function* transcriptEntries(transcriptPath: string): Generator<TranscriptEntry> {
  const fd = openSync(transcriptPath, "r");
  try {
    const chunk = Buffer.allocUnsafe(CHUNK_BYTES);
    let carry: Buffer[] = [];
    const emit = (tail: Buffer): TranscriptEntry | null => {
      const line = carry.length ? Buffer.concat([...carry, tail]) : tail;
      carry = [];
      return parseTranscriptLine(line.toString("utf8"));
    };
    for (;;) {
      const n = readSync(fd, chunk, 0, CHUNK_BYTES, null);
      if (n === 0) break;
      let start = 0;
      for (let nl = chunk.indexOf(0x0a); nl !== -1 && nl < n; nl = chunk.indexOf(0x0a, start)) {
        const entry = emit(chunk.subarray(start, nl));
        if (entry) yield entry;
        start = nl + 1;
        if (start >= n) break;
      }
      if (start < n) carry.push(Buffer.from(chunk.subarray(start, n)));
    }
    if (carry.length) {
      const entry = emit(Buffer.alloc(0));
      if (entry) yield entry;
    }
  } finally { closeSync(fd); }
}

/** Entries of a transcript file; null when the file cannot be read. */
export function readTranscript(transcriptPath: string): TranscriptEntry[] | null {
  try {
    const { size, mtimeMs } = statSync(transcriptPath);
    const hit = parsedByPath.get(transcriptPath);
    if (hit && hit.size === size && hit.mtimeMs === mtimeMs) return hit.entries;
    const entries = [...transcriptEntries(transcriptPath)];
    parsedByPath.set(transcriptPath, { size, mtimeMs, entries });
    return entries;
  } catch { return null; }
}

const parsedByPath = new Map<string, { size: number; mtimeMs: number; entries: TranscriptEntry[] }>();
