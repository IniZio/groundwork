#!/usr/bin/env python3
"""Where did the time go for the last merged pull requests of a GitHub repository.

Usage: pr_timeline.py [--repo OWNER/NAME] [--limit 15] [--json]

For each merged PR: opened -> merged (the wait), the CI attempts on its head commit (more than 1 means a rerun),
and the slowest CI job. Then a summary to compare with the last retro. Build time is not here: agents commit once
at the end, so git cannot show it. Take it from the session (worker durations).
Needs the gh CLI, signed in. Reads only.
"""
import argparse, json, statistics, subprocess, sys
from datetime import datetime


def gh(*args):
    out = subprocess.run(["gh", *args], capture_output=True, text=True)
    if out.returncode != 0:
        sys.exit(f"gh {' '.join(args)}: {out.stderr.strip()}")
    return json.loads(out.stdout or "null")


def ts(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00")) if s else None


def mins(a, b):
    return round((b - a).total_seconds() / 60, 1) if a and b else None


def med(xs):
    xs = [x for x in xs if x is not None]
    return round(statistics.median(xs), 1) if xs else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo")
    ap.add_argument("--limit", type=int, default=15)
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    repo = a.repo or gh("repo", "view", "--json", "nameWithOwner")["nameWithOwner"]
    prs = gh("pr", "list", "-R", repo, "--state", "merged", "--limit", str(a.limit),
             "--json", "number,title,createdAt,mergedAt,headRefOid")
    rows = []
    for pr in prs:
        opened, merged = ts(pr["createdAt"]), ts(pr["mergedAt"])
        runs = gh("api", f"repos/{repo}/actions/runs?head_sha={pr['headRefOid']}&per_page=20").get("workflow_runs", [])
        runs = [r for r in runs if r.get("event") == "pull_request"]
        attempts = max([r.get("run_attempt", 1) for r in runs], default=0)
        slow_name, slow_min, ci_done = None, None, None
        for r in runs:
            for j in gh("api", f"repos/{repo}/actions/runs/{r['id']}/jobs?per_page=50").get("jobs", []):
                d = mins(ts(j.get("started_at")), ts(j.get("completed_at")))
                if d is not None and (slow_min is None or d > slow_min):
                    slow_name, slow_min = j["name"], d
                done = ts(j.get("completed_at"))
                if done and (ci_done is None or done > ci_done):
                    ci_done = done
        rows.append({
            "pr": pr["number"], "title": pr["title"][:50], "merged_at": pr["mergedAt"],
            "wait_min": mins(opened, merged),
            "ci_attempts": attempts, "slowest_job": slow_name, "slowest_job_min": slow_min,
            "merged_before_ci_end": bool(ci_done and merged and merged < ci_done),
        })
    span_min = mins(ts(rows[-1]["merged_at"]), ts(rows[0]["merged_at"])) if len(rows) > 1 else None
    summary = {
        "repo": repo, "prs": len(rows),
        "median_wait_min": med([r["wait_min"] for r in rows]),
        "worst_wait_min": max([r["wait_min"] or 0 for r in rows], default=None),
        "median_slowest_job_min": med([r["slowest_job_min"] for r in rows]),
        "prs_with_rerun": sum(1 for r in rows if r["ci_attempts"] > 1),
        "merges_per_hour": round((len(rows) - 1) * 60 / span_min, 2) if span_min else None,
    }
    if a.json:
        print(json.dumps({"summary": summary, "rows": rows}, indent=1))
        return
    print(f"{'PR':>6} {'wait':>7} {'tries':>5}  slowest job")
    for r in rows:
        job = f"{r['slowest_job']} {r['slowest_job_min']}m" if r["slowest_job"] else "-"
        print(f"{r['pr']:>6} {str(r['wait_min']):>7} {r['ci_attempts']:>5}  {job}  | {r['title']}")
    print()
    for k, v in summary.items():
        print(f"{k}: {v}")


if __name__ == "__main__":
    main()
