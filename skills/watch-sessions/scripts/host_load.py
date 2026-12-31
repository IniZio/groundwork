#!/usr/bin/env python3
"""Name who is using the CPU on a shared host: runnable threads by owner, sampled from /proc. Stdlib only, read-only."""
import argparse
import collections
import json
import os
import re
import sys
import time

CLK_TCK = os.sysconf("SC_CLK_TCK")
MAX_ANCESTORS = 8
TOP_OWNERS = 12
TOP_NAMES = 8
CPU_FIELDS = ("user", "nice", "system", "idle", "iowait")
DOCKER_RE = re.compile(r"docker[-/]([0-9a-f]{12})")
WORKTREE_RE = re.compile(r"/([^/]+)/\.worktrees/([^/]+)")


def read(proc, *parts):
    with open(os.path.join(proc, *parts)) as fh:
        return fh.read()


def read_cpu(proc):
    """Return (jiffies of the aggregate cpu line, number of cpuN lines, processes started so far)."""
    jiffies, cpus, starts = None, 0, 0
    for line in read(proc, "stat").splitlines():
        f = line.split()
        if not f:
            continue
        if f[0] == "cpu":
            jiffies = [int(v) for v in f[1:9]]
        elif f[0].startswith("cpu"):
            cpus += 1
        elif f[0] == "processes":
            starts = int(f[1])
    if jiffies is None:
        raise ValueError(os.path.join(proc, "stat") + ": no aggregate cpu line")
    return jiffies, cpus, starts


def cpu_report(first, last):
    """Shares come from the first and last reading only. Elapsed time is derived from the CPU time itself so --proc fixtures stay exact."""
    delta = [b - a for a, b in zip(first[0], last[0])]
    total = sum(delta)
    if total <= 0:
        return None
    elapsed = total / (max(last[1], 1) * CLK_TCK)
    shares = {name: round(100 * delta[i] / total, 1) for i, name in enumerate(CPU_FIELDS)}
    return {"elapsed_s": round(elapsed, 1), **shares, "starts_per_sec": round((last[2] - first[2]) / elapsed, 1)}


def split_stat(text):
    """Return (comm, fields after the comm). A comm may itself contain ')' and spaces, so cut at the last ')'."""
    return text[text.index("(") + 1 : text.rindex(")")], text[text.rindex(")") + 2 :].split()


def parent_of(proc, pid):
    try:
        return split_stat(read(proc, pid, "stat"))[1][1]
    except (OSError, ValueError, IndexError):
        return None


def session_of(cwd):
    m = WORKTREE_RE.search(cwd)
    if m:
        return "session:" + m.group(1) + "/" + m.group(2)
    if os.path.lexists(os.path.join(cwd, ".git")):
        return "session:" + os.path.basename(cwd.rstrip("/"))
    return None


def owner_of(proc, pid, names):
    try:
        m = DOCKER_RE.search(read(proc, pid, "cgroup"))
        comm = split_stat(read(proc, pid, "stat"))[0]
    except (OSError, ValueError):
        return None
    if m:
        return "container:" + names.get(m.group(1), m.group(1))
    walker = pid
    for _ in range(MAX_ANCESTORS + 1):
        try:
            found = session_of(os.readlink(os.path.join(proc, walker, "cwd")))
        except OSError:
            found = None
        if found:
            return found
        walker = parent_of(proc, walker)
        if walker is None:
            break
    return "other:" + comm


def group_of(owner):
    if owner.startswith("container:"):
        return "container"
    if owner.startswith("other:"):
        return "other"
    return owner.split("/")[0]


def sample(proc, names, owners, threads):
    """Count threads in state R now. Sampling states beats summing per-process CPU deltas between two snapshots: processes that start and exit in between vanish from the deltas (6 of 12 cores seemed busy while /proc/stat showed 0% idle)."""
    for pid in os.listdir(proc):
        if not pid.isdigit():
            continue
        running = 0
        try:
            for tid in os.listdir(os.path.join(proc, pid, "task")):
                comm, rest = split_stat(read(proc, pid, "task", tid, "stat"))
                if rest[0] == "R":
                    running += 1
                    threads[comm] += 1
        except (OSError, ValueError, IndexError):
            pass
        if running:
            owner = owner_of(proc, pid, names)
            if owner:
                owners[owner] += running


def ranked(counter, n_samples, limit=None):
    rows = sorted(counter.items(), key=lambda kv: (-kv[1], kv[0]))[:limit]
    return [(k, round(v / n_samples, 1)) for k, v in rows]


def read_names(path):
    names = {}
    with open(path) as fh:
        for line in fh:
            parts = line.split(None, 1)
            if len(parts) == 2:
                names[parts[0][:12]] = parts[1].strip()
    return names


def render(rep):
    out = []
    cpu = rep["cpu"]
    if cpu is None:
        out.append(rep["cpu_note"])
    else:
        shares = ", ".join("%s %.1f%%" % (n, cpu[n]) for n in CPU_FIELDS)
        out.append("cpu over %.1fs: %s; process starts %.1f/s" % (cpu["elapsed_s"], shares, cpu["starts_per_sec"]))
    out.append("runnable threads by owner (average per sample, %d samples):" % rep["samples"])
    out += ["%8.1f  %s" % (r["threads"], r["owner"]) for r in rep["by_owner"]]
    out.append("top owners in detail:")
    out += ["%8.1f  %3d%%  %s" % (r["threads"], r["share_pct"], r["owner"]) for r in rep["top_owners"]]
    out.append("most common runnable thread names:")
    out += ["%8.1f  %s" % (r["threads"], r["name"]) for r in rep["thread_names"]]
    return "\n".join(out) + "\n"


def main():
    ap = argparse.ArgumentParser(description="Who is using the CPU: runnable threads by owner, sampled from /proc.")
    ap.add_argument("--samples", type=int, default=15)
    ap.add_argument("--interval", type=float, default=1.3)
    ap.add_argument("--proc", default="/proc")
    ap.add_argument("--container-names", metavar="FILE", help='lines of "id name"; the script never asks docker')
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()
    if args.samples < 1:
        ap.error("--samples must be at least 1")
    try:
        names = read_names(args.container_names) if args.container_names else {}
        first = read_cpu(args.proc)
        owners, groups, threads = collections.Counter(), collections.Counter(), collections.Counter()
        for i in range(args.samples):
            sample(args.proc, names, owners, threads)
            if i + 1 < args.samples:
                time.sleep(args.interval)
        last = read_cpu(args.proc)
        loadavg = [float(v) for v in read(args.proc, "loadavg").split()[:3]]
    except (OSError, ValueError) as err:
        sys.exit("host_load: " + str(err))
    for owner, n in owners.items():
        groups[group_of(owner)] += n
    total = sum(owners.values()) or 1
    cpu = cpu_report(first, last)
    rep = {
        "samples": args.samples,
        "cpu": cpu,
        "cpu_note": None if cpu else "no CPU time elapsed",
        "loadavg": loadavg,
        "by_owner": [{"owner": k, "threads": v} for k, v in ranked(groups, args.samples)],
        "top_owners": [{"owner": k, "threads": v, "share_pct": round(100 * owners[k] / total)} for k, v in ranked(owners, args.samples, TOP_OWNERS)],
        "thread_names": [{"name": k, "threads": v} for k, v in ranked(threads, args.samples, TOP_NAMES)],
    }
    sys.stdout.write(json.dumps(rep, indent=2) + "\n" if args.json else render(rep))


if __name__ == "__main__":
    main()
