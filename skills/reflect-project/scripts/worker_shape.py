#!/usr/bin/env python3
"""How a project's worker subagents spent their time. Stdlib only. See ../SKILL.md.

Usage: worker_shape.py [--home DIR] [--days N] [--since ISO] [--until ISO] [--min-minutes M] [--agent-type SUBSTRING]
                       [--session ID_PREFIX] [--json] [repo-or-transcript-dir ...]

Reads <project>/<session>/subagents/agent-*.jsonl and agent-*.meta.json. For each subagent whose agentType contains
"worker" (or any --agent-type substring; "" counts all) it measures the minutes to the first edit, the tool calls before it, and the failed and passed results.
Use it to compare two windows or two projects, for example before and after a plan-before-edit gate. Reads only.
"""
import argparse
import glob
import json
import os
import re
import statistics as st
import time
from datetime import datetime, timezone

SUB = os.sep + "subagents" + os.sep
EDIT_TOOLS = {"Edit", "Write", "MultiEdit"}
REPL_EDIT = re.compile(r"\b(edit|write)\(")
HEAVY_FAILED = 3
TOP = 10

FAILED = re.compile(r"\b[1-9]\d* (?:failed|fail)\b|exit code [1-9]|\[exit [1-9]", re.I)
PASSED = re.compile(r"\b\d+ (?:passed|pass)\b", re.I)


def classify(text):
    """Return "failed", "passed" or None for one tool result's text.

    These patterns over-count. A deliberate red-first test and a harmless non-zero exit (grep with no match, a
    probe that is allowed to fail) both count as failed, and "exit code 12" counts because only the leading digit
    is read. The numbers compare projects and windows. They are not an absolute count of mistakes.
    """
    if FAILED.search(text):
        return "failed"
    if PASSED.search(text):
        return "passed"
    return None


def epoch(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()


def iso_arg(s):
    try:
        d = datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        raise argparse.ArgumentTypeError("not an ISO date or time: " + s)
    return (d if d.tzinfo else d.replace(tzinfo=timezone.utc)).timestamp()


def text_of(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(b.get("text", "") for b in content if isinstance(b, dict) and isinstance(b.get("text"), str))
    return "" if content is None else json.dumps(content)


def transcript_dir(arg, home):
    arg = os.path.abspath(os.path.expanduser(arg))
    if os.path.basename(os.path.dirname(arg)) == "projects" and (
            glob.glob(os.path.join(arg, "*.jsonl")) or glob.glob(os.path.join(arg, "*", "subagents"))):
        return arg
    base = os.path.join(home, ".claude") if home else os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude")
    return os.path.join(base, "projects", re.sub(r"[/.]", "-", arg))


def scan(path):
    """One subagent transcript as a row of its timings and counts, or None when it has no timestamps."""
    first = last = first_edit = model = None
    calls = pre = edits = failed = passed = 0
    try:
        fh = open(path, encoding="utf-8", errors="replace")
    except OSError:
        return None
    with fh:
        for line in fh:
            try:
                rec = json.loads(line)
                t = epoch(rec["timestamp"])
            except (ValueError, KeyError, TypeError, AttributeError):
                continue
            first = t if first is None else first
            last = t
            msg = rec.get("message")
            if not isinstance(msg, dict):
                continue
            model = model or msg.get("model")
            content = msg.get("content")
            if not isinstance(content, list):
                continue
            for b in content:
                if not isinstance(b, dict):
                    continue
                if b.get("type") == "tool_use":
                    calls += 1
                    inp = b.get("input") if isinstance(b.get("input"), dict) else {}
                    if b.get("name") in EDIT_TOOLS or (b.get("name") == "REPL" and REPL_EDIT.search(str(inp.get("code") or ""))):
                        edits += 1
                        first_edit = t if first_edit is None else first_edit
                    elif first_edit is None:
                        pre += 1
                elif b.get("type") == "tool_result":
                    kind = classify(text_of(b.get("content")))
                    failed += kind == "failed"
                    passed += kind == "passed"
    if first is None:
        return None
    meta = {}
    try:
        with open(path[:-len(".jsonl")] + ".meta.json", encoding="utf-8") as fh:
            meta = json.load(fh)
    except (OSError, ValueError):
        pass
    meta = meta if isinstance(meta, dict) else {}
    return {"agent": os.path.basename(path)[len("agent-"):-len(".jsonl")], "type": str(meta.get("agentType") or ""),
            "description": str(meta.get("description") or ""), "start": first, "duration_min": (last - first) / 60,
            "min_to_first_edit": (first_edit - first) / 60 if first_edit is not None else None,
            "calls_before_first_edit": pre, "calls": calls, "edits": edits, "failed": failed, "passed": passed,
            "model": model or ""}


def med(xs):
    return st.median(xs) if xs else None


def summarize(workers, others, short):
    total = sum(w["duration_min"] for w in workers)
    edited = [w for w in workers if w["min_to_first_edit"] is not None]
    before = sum(w["min_to_first_edit"] for w in edited) + sum(w["duration_min"] for w in workers if w["min_to_first_edit"] is None)
    heavy = [w for w in workers if w["failed"] >= HEAVY_FAILED]
    light = [w for w in workers if w["failed"] < HEAVY_FAILED]
    models = {}
    for w in workers:
        models[w["model"] or "unknown"] = models.get(w["model"] or "unknown", 0) + 1
    return {"workers": len(workers), "worker_hours": total / 60, "median_duration_min": med([w["duration_min"] for w in workers]),
            "over_25_min": sum(w["duration_min"] > 25 for w in workers), "over_45_min": sum(w["duration_min"] > 45 for w in workers),
            "median_min_to_first_edit": med([w["min_to_first_edit"] for w in edited]),
            "median_calls_before_first_edit": med([w["calls_before_first_edit"] for w in edited]),
            "before_edit_share": before / total, "never_edited": len(workers) - len(edited),
            "median_failed": med([w["failed"] for w in workers]), "heavy_failed_workers": len(heavy),
            "heavy_failed_share": sum(w["duration_min"] for w in heavy) / total,
            "median_duration_fewer_failed_min": med([w["duration_min"] for w in light]), "fewer_failed_workers": len(light),
            "median_duration_more_failed_min": med([w["duration_min"] for w in heavy]),
            "models": dict(sorted(models.items(), key=lambda kv: (-kv[1], kv[0]))),
            "skipped_non_workers": others, "skipped_short": short}


def num(x, spec=".1f"):
    return "none" if x is None else format(x, spec)


def print_text(s, workers):
    skipped = f"{s['skipped_non_workers']} other subagent{'' if s['skipped_non_workers'] == 1 else 's'} skipped"
    print(f"workers: {s['workers']} ({skipped}, {s['skipped_short']} under the minimum minutes skipped), worker hours: {s['worker_hours']:.1f}")
    print(f"duration: median {num(s['median_duration_min'])} min; over 25 min: {s['over_25_min']}; over 45 min: {s['over_45_min']}")
    print(f"before first edit: median {num(s['median_min_to_first_edit'])} min and {num(s['median_calls_before_first_edit'], 'g')} calls; "
          f"{100 * s['before_edit_share']:.0f}% of worker time; never edited: {s['never_edited']}")
    print(f"failed results: median {num(s['median_failed'], 'g')}; {HEAVY_FAILED} or more failed: {s['heavy_failed_workers']} workers, "
          f"{100 * s['heavy_failed_share']:.0f}% of worker time")
    print(f"median duration with fewer than {HEAVY_FAILED} failed: {num(s['median_duration_fewer_failed_min'])} min (n={s['fewer_failed_workers']}); "
          f"with {HEAVY_FAILED} or more: {num(s['median_duration_more_failed_min'])} min (n={s['heavy_failed_workers']})")
    print("models: " + ", ".join(f"{m} {n}" for m, n in s["models"].items()))
    print()
    print(f"longest workers (top {TOP})")
    print(f"{'min':>6}{'to edit':>9}{'calls':>7}{'edits':>7}{'failed':>8}{'passed':>8}  {'agent type':22s}{'model':22s}description")
    for w in sorted(workers, key=lambda w: -w["duration_min"])[:TOP]:
        edit = "-" if w["min_to_first_edit"] is None else f"{w['min_to_first_edit']:.1f}"
        print(f"{w['duration_min']:6.1f}{edit:>9}{w['calls_before_first_edit']:7d}{w['edits']:7d}{w['failed']:8d}{w['passed']:8d}  "
              f"{w['type'][:21]:22s}{w['model'][:21]:22s}{w['description'][:60]}")


def main(argv=None):
    ap = argparse.ArgumentParser(description="How a project's worker subagents spent their time.")
    ap.add_argument("--days", type=float, default=1.0, help="look back this many days (default 1)")
    ap.add_argument("--since", type=iso_arg, metavar="ISO", help="only subagents that started at or after this time")
    ap.add_argument("--until", type=iso_arg, metavar="ISO", help="only subagents that started before this time")
    ap.add_argument("--min-minutes", type=float, default=2.0, dest="min_minutes", help="skip subagents shorter than this (default 2)")
    ap.add_argument("--agent-type", action="append", dest="agent_types", metavar="SUBSTRING",
                    help='count subagents whose agentType contains this; repeatable; "" counts all (default worker)')
    ap.add_argument("--session", action="append", dest="sessions", metavar="ID_PREFIX",
                    help="only subagents under a session directory whose name starts with this; repeatable (default all)")
    ap.add_argument("--home", help="read transcripts from HOME/.claude instead of the usual config directory")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("dirs", nargs="*", default=["."], metavar="repo-or-transcript-dir")
    args = ap.parse_args(argv)
    start = args.since if args.since is not None else time.time() - args.days * 86400
    end = args.until
    kinds = args.agent_types if args.agent_types is not None else ["worker"]
    prefixes = tuple(args.sessions or ())
    rows = []
    for d in (transcript_dir(x, args.home) for x in args.dirs):
        for p in glob.glob(os.path.join(d, "*", "subagents", "agent-*.jsonl")):
            if prefixes and not os.path.basename(os.path.dirname(os.path.dirname(p))).startswith(prefixes):
                continue
            if os.path.getmtime(p) < start:
                continue
            row = scan(p)
            if row and row["start"] >= start and (end is None or row["start"] < end):
                rows.append(row)
    long_enough = [r for r in rows if r["duration_min"] >= args.min_minutes]
    workers = [r for r in long_enough if any(k in r["type"] for k in kinds)]
    if not workers:
        print("no workers in the window")
        return
    summary = summarize(workers, len(long_enough) - len(workers), len(rows) - len(long_enough))
    if args.json:
        keys = ("agent", "type", "description", "duration_min", "min_to_first_edit", "calls_before_first_edit", "calls", "edits",
                "failed", "passed", "model")
        print(json.dumps({"summary": summary, "workers": [{k: w[k] for k in keys} for w in sorted(workers, key=lambda w: -w["duration_min"])]}, indent=1))
    else:
        print_text(summary, workers)


if __name__ == "__main__":
    main()
