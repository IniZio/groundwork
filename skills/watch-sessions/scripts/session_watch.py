#!/usr/bin/env python3
"""Show what every live Claude Code session on this host is blocked on. Stdlib only, read-only. See ../SKILL.md."""
import argparse
import datetime
import glob
import json
import os
import re
import shutil
import sys
import time

SUBAGENT_LONG_MIN = 25
SUBAGENT_LONG_REFLAG_MIN = 45
SUBAGENT_LONG_REFLAG_EVERY_MIN = 30
SUBAGENT_SILENT_MIN = 10
LEAD_WAITING_MIN = 10
WAITING_USER_MIN = 2
IDLE_QUESTION_MIN = 15
LOAD_PER_CPU = 3.5
LOAD_CLEAR_PER_CPU = 3.0
STATE_MAX_AGE_MIN = 45
DISK_USED_PCT = 80
LEAD_TAIL_BYTES = 8 * 1024 * 1024
NOTIFY_TAIL_BYTES = 16 * 1024 * 1024
SUB_TAIL_BYTES = 512 * 1024
SUB_NEWEST_FILES = 4
NOTE_RE = re.compile(r"<task-id>(\w+)</task-id>")
SLUG_RE = re.compile(r"[/.]")
INTERRUPT_PREFIX = "[Request interrupted by user"
MERGE_RE = re.compile(r"gh pr merge\s+(\d+)")
PROMPT_MARKERS = ("<task-notification", "<system-reminder", "<local-command", "<command-")


def epoch(stamp):
    try:
        return datetime.datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp()
    except (AttributeError, ValueError):
        return None


def read_tail(path, nbytes):
    """Return the parsed records of the last nbytes of a jsonl file; a cut first line is dropped."""
    try:
        size = os.path.getsize(path)
        with open(path, "rb") as f:
            if size > nbytes:
                f.seek(size - nbytes)
                f.readline()
            lines = f.readlines()
    except OSError:
        return []
    recs = []
    for line in lines:
        try:
            recs.append(json.loads(line))
        except ValueError:
            continue
    return recs


def first_stamp(path):
    try:
        with open(path, "rb") as f:
            for line in f:
                try:
                    t = epoch(json.loads(line).get("timestamp"))
                except ValueError:
                    continue
                if t:
                    return t
    except OSError:
        pass
    return None


def blocks(rec):
    content = (rec.get("message") or {}).get("content")
    if isinstance(content, list):
        return [b for b in content if isinstance(b, dict)]
    return []


def text_of(rec):
    content = (rec.get("message") or {}).get("content")
    if isinstance(content, str):
        return content
    return "\n".join(b.get("text", "") for b in blocks(rec) if b.get("type") == "text")


def is_human_prompt(rec):
    if rec.get("type") != "user" or rec.get("toolUseResult") or rec.get("isMeta") or rec.get("isSidechain"):
        return False
    if rec.get("isCompactSummary") or rec.get("isVisibleInTranscriptOnly") or rec.get("rowSource") == "hook":
        return False
    origin = rec.get("origin")
    if isinstance(origin, dict):
        return origin.get("kind") == "human" or origin.get("asUser") is True
    text = text_of(rec).lstrip()
    return bool(text) and not text.startswith(PROMPT_MARKERS) and not any(b.get("type") == "tool_result" for b in blocks(rec))


def interrupted(recs):
    for r in reversed(recs):
        if r.get("type") in ("user", "assistant"):
            return r.get("type") == "user" and text_of(r).startswith(INTERRUPT_PREFIX)
    return False


def turn_ended(recs):
    for r in reversed(recs):
        if r.get("type") in ("user", "assistant"):
            stopped = (r.get("message") or {}).get("stop_reason") == "end_turn"
            return r.get("type") == "assistant" and stopped and not any(b.get("type") == "tool_use" for b in blocks(r))
    return False


def pending_calls(recs):
    open_calls = {}
    for r in recs:
        t = epoch(r.get("timestamp"))
        if r.get("type") == "assistant":
            for b in blocks(r):
                if b.get("type") == "tool_use":
                    inp = b.get("input") or {}
                    detail = inp.get("description") or inp.get("command") or inp.get("code") or inp.get("prompt") or ""
                    open_calls[b.get("id")] = (t, b.get("name"), " ".join(str(detail).split())[:90])
        elif r.get("type") == "user":
            for b in blocks(r):
                if b.get("type") == "tool_result":
                    open_calls.pop(b.get("tool_use_id"), None)
    return list(open_calls.values())


def scan_lead(path):
    recs = read_tail(path, LEAD_TAIL_BYTES)
    last_prompt = None
    last_dispatch = None
    last_call = None
    last_text = ""
    last_text_at = None
    for r in recs:
        t = epoch(r.get("timestamp"))
        if r.get("type") == "assistant":
            for b in blocks(r):
                if b.get("type") == "tool_use" and t:
                    if b.get("name") == "Agent":
                        last_dispatch = t
                    if b.get("name") != "Poll":
                        inp = b.get("input") or {}
                        desc = " ".join(str(inp.get("description") or inp.get("command") or inp.get("code") or "").split())[:60]
                        last_call = {"tool": b.get("name"), "description": desc}
                elif b.get("type") == "text" and b.get("text", "").strip():
                    last_text = b["text"]
                    last_text_at = t
        elif is_human_prompt(r) and t:
            last_prompt = t
            last_text = ""
            last_text_at = None
    questions = [" ".join(l.split())[:160] for l in last_text.splitlines() if "Recommend:" in l]
    merges = [m.group(1) for l in last_text.splitlines() if "--auto" not in l for m in MERGE_RE.finditer(l)]
    return {"last_prompt": last_prompt, "last_dispatch": last_dispatch, "last_call": last_call, "questions": questions, "question_at": last_text_at if questions else None, "merge_prs": merges, "merge_at": last_text_at if merges else None}


def notifications(path):
    """Map agent id to the time of its latest task-notification record in the lead transcript."""
    found = {}
    try:
        size = os.path.getsize(path)
        with open(path, "rb") as f:
            if size > NOTIFY_TAIL_BYTES:
                f.seek(size - NOTIFY_TAIL_BYTES)
                f.readline()
            for line in f:
                if b"<task-notification>" not in line:
                    continue
                try:
                    rec = json.loads(line)
                except ValueError:
                    continue
                text = text_of(rec)
                if rec.get("type") != "user" or not text.startswith("<task-notification>"):
                    continue
                m = NOTE_RE.search(text)
                t = epoch(rec.get("timestamp"))
                if m and t:
                    found[m.group(1)] = max(t, found.get(m.group(1), 0))
    except OSError:
        pass
    return found


def load_json(path):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def running_subagents(session_dir, lead_path, now, notified):
    rows = []
    for path in glob.glob(os.path.join(session_dir, "subagents", "agent-*.jsonl")):
        agent_id = os.path.basename(path)[len("agent-"):-len(".jsonl")]
        meta = load_json(path[:-len(".jsonl")] + ".meta.json")
        recs = read_tail(path, SUB_TAIL_BYTES)
        stamps = [t for t in (epoch(r.get("timestamp")) for r in recs) if t]
        if not stamps:
            continue
        last = max(stamps)
        if interrupted(recs) or turn_ended(recs):
            continue
        if agent_id in notified:
            if last <= notified[agent_id]:
                continue
        elif meta.get("finished"):
            continue
        started = first_stamp(path) or last
        pend = pending_calls(recs)
        call = None
        if pend:
            t, name, detail = pend[-1]
            call = {"tool": name, "detail": detail, "minutes": round((now - (t or now)) / 60, 1)}
        rows.append({
            "id": agent_id,
            "type": meta.get("agentType") or "?",
            "description": meta.get("description") or "",
            "elapsed_minutes": round((now - started) / 60, 1),
            "silent_minutes": round((now - last) / 60, 1),
            "elapsed_s": now - started,
            "silent_s": now - last,
            "pending": call,
        })
    rows.sort(key=lambda r: -r["elapsed_s"])
    return rows


def latest_subagent_record(session_dir):
    """Newest subagent record time, read from the few most recently written files only; mtime never precedes a file's last record."""
    stamped = []
    for path in glob.glob(os.path.join(session_dir, "subagents", "agent-*.jsonl")):
        try:
            stamped.append((os.stat(path).st_mtime, path))
        except OSError:
            continue
    stamped.sort(reverse=True)
    newest = [epoch(r.get("timestamp")) for _, path in stamped[:SUB_NEWEST_FILES] for r in read_tail(path, SUB_TAIL_BYTES)]
    return max((t for t in newest if t), default=None)


def pid_alive(reg):
    pid = reg.get("pid")
    try:
        with open("/proc/%d/stat" % pid) as f:
            stat = f.read()
    except (OSError, TypeError):
        return False
    return stat[stat.rindex(")") + 2:].split()[19] == str(reg.get("procStart"))


def collect_session(home, reg, now):
    status_s = now - reg.get("statusUpdatedAt", 0) / 1000
    slug = SLUG_RE.sub("-", reg.get("cwd", ""))
    lead_path = os.path.join(home, ".claude", "projects", slug, "%s.jsonl" % reg.get("sessionId"))
    lead = scan_lead(lead_path)
    notified = notifications(lead_path)
    session_dir = os.path.join(home, ".claude", "projects", slug, str(reg.get("sessionId")))
    subs = running_subagents(session_dir, lead_path, now, notified)
    marks = [lead["last_prompt"], lead["last_dispatch"], max(notified.values(), default=None), latest_subagent_record(session_dir)]
    marks = [m for m in marks if m is not None]
    return {
        "name": str(reg.get("name") or reg.get("pid")).replace(" ", "_"),
        "pid": reg.get("pid"),
        "status": reg.get("status"),
        "waiting_for": reg.get("waitingFor"),
        "status_s": status_s,
        "status_minutes": round(status_s / 60, 1),
        "prompt_minutes": None if lead["last_prompt"] is None else round((now - lead["last_prompt"]) / 60, 1),
        "unattended_s": now - max(marks) if marks else None,
        "last_call": lead["last_call"],
        "subagents": subs,
        "questions": lead["questions"],
        "question_s": None if lead["question_at"] is None else now - lead["question_at"],
        "merge_prs": lead["merge_prs"],
        "merge_s": None if lead["merge_at"] is None else now - lead["merge_at"],
    }


def slug_word(text):
    return re.sub(r"[^A-Za-z0-9]+", "-", text or "").strip("-").lower() or "unknown"


def session_flags(s):
    out = []
    name = s["name"]
    for a in s["subagents"]:
        who = '%s "%s"' % (a["type"], a["description"])
        if a["elapsed_s"] > SUBAGENT_LONG_MIN * 60:
            out.append(("subagent-long", name, a["id"], "%s running %dm" % (who, a["elapsed_s"] // 60)))
        if a["silent_s"] > SUBAGENT_SILENT_MIN * 60:
            out.append(("subagent-silent", name, a["id"], "%s no record for %dm" % (who, a["silent_s"] // 60)))
    if s["status"] == "busy" and not s["subagents"]:
        quiet = s["status_s"] if s["unattended_s"] is None else min(s["status_s"], s["unattended_s"])
        if quiet > LEAD_WAITING_MIN * 60:
            call = s["last_call"]
            last = "; last call %s%s" % (call["tool"], ": " + call["description"] if call["description"] else "") if call else ""
            out.append(("lead-waiting", name, "poll", "busy with no subagent, dispatch or typed prompt for %dm%s" % (quiet // 60, last)))
    if s["status"] == "waiting" and s["status_s"] > WAITING_USER_MIN * 60:
        out.append(("waiting-user", name, slug_word(s["waiting_for"]), "waiting for %s for %dm" % (s["waiting_for"] or "the user", s["status_s"] // 60)))
    stopped = s["status"] in ("idle", "shell")
    if stopped and s["questions"] and s["question_s"] is not None and s["question_s"] > IDLE_QUESTION_MIN * 60:
        out.append(("waiting-user", name, "recommend", "idle for %dm after: %s" % (s["question_s"] // 60, s["questions"][0])))
    elif stopped and not s["subagents"] and not s["questions"] and s["merge_prs"] and s["merge_s"] > IDLE_QUESTION_MIN * 60:
        out.append(("waiting-user", name, "merge", "stopped for %dm with merge commands for the user: PR %s" % (s["merge_s"] // 60, ", ".join(dict.fromkeys(s["merge_prs"])))))
    return out


def host_flags(host, saturated=False):
    out = []
    limit = LOAD_PER_CPU * host["cpus"]
    if host["load15"] > round(LOAD_CLEAR_PER_CPU * host["cpus"] if saturated else limit, 6):
        out.append(("host-saturated", "host", "load", "15-minute load %.1f on %d cpus, limit %.1f" % (host["load15"], host["cpus"], limit)))
    if host["disk_used_pct"] > DISK_USED_PCT:
        out.append(("disk", "host", "home", "filesystem holding HOME is %.1f%% used, limit %d%%" % (host["disk_used_pct"], DISK_USED_PCT)))
    return out


def host_load(args):
    if args.loadavg_file is not None:
        with open(args.loadavg_file) as f:
            fields = f.read().split()
        return float(fields[2] if len(fields) >= 3 else fields[0])
    return args.loadavg if args.loadavg is not None else os.getloadavg()[2]


def host_facts(home, args):
    usage = shutil.disk_usage(home)
    return {
        "load15": host_load(args),
        "cpus": args.cpus if args.cpus is not None else (os.cpu_count() or 1),
        "disk_used_pct": args.disk_used if args.disk_used is not None else 100.0 * usage.used / (usage.used + usage.free),
    }


def snapshot(args, saturated=False):
    home = args.home
    now = args.now if args.now is not None else time.time()
    sessions = []
    for path in glob.glob(os.path.join(home, ".claude", "sessions", "*.json")):
        reg = load_json(path)
        if reg and pid_alive(reg):
            sessions.append(collect_session(home, reg, now))
    sessions.sort(key=lambda s: s["name"])
    host = host_facts(home, args)
    flags = host_flags(host, saturated)
    for s in sessions:
        flags.extend(session_flags(s))
    return {"now": now, "host": host, "sessions": sessions, "flags": flags}


def render(snap):
    lines = []
    for s in snap["sessions"]:
        wait = " (%s)" % s["waiting_for"] if s["waiting_for"] else ""
        prompt = "?" if s["prompt_minutes"] is None else "%dm" % s["prompt_minutes"]
        lines.append("## %s %s%s | in status %dm | last prompt %s ago" % (s["name"], s["status"], wait, s["status_minutes"], prompt))
        for a in s["subagents"]:
            row = "  subagent %s | %s | elapsed %dm | silent %dm" % (a["type"], a["description"], a["elapsed_minutes"], a["silent_minutes"])
            if a["pending"]:
                row += " | pending %s %dm: %s" % (a["pending"]["tool"], a["pending"]["minutes"], a["pending"]["detail"])
            lines.append(row)
        for q in s["questions"]:
            lines.append("  question: " + q)
    lines.extend("FLAG %s %s %s | %s" % f for f in snap["flags"])
    return lines


def as_json(snap):
    clean = {"now": snap["now"], "host": snap["host"], "sessions": [], "flags": []}
    for s in snap["sessions"]:
        row = {k: v for k, v in s.items() if k != "unattended_s"}
        row["subagents"] = [{k: v for k, v in a.items() if not k.endswith("_s")} for a in s["subagents"]]
        clean["sessions"].append(row)
    clean["flags"] = [dict(zip(("kind", "session", "subject", "detail"), f)) for f in snap["flags"]]
    return clean


def long_tier(elapsed_s):
    """0 until a subagent passes SUBAGENT_LONG_REFLAG_MIN, then 1 and one more for each further SUBAGENT_LONG_REFLAG_EVERY_MIN."""
    over = elapsed_s - SUBAGENT_LONG_REFLAG_MIN * 60
    return 1 + int(over // (SUBAGENT_LONG_REFLAG_EVERY_MIN * 60)) if over > 0 else 0


def load_state(path, now):
    """Return {flag key: tier shown} from a previous watch, or {} when the file is missing, stale or unreadable. A file with no tiers reads as tier 0."""
    try:
        with open(path) as f:
            data = json.load(f)
        written = float(data["time"])
        keys = {tuple(k): 0 for k in data["flags"]}
        for *k, tier in data.get("tiers", []):
            keys[tuple(k)] = int(tier)
    except (OSError, ValueError, TypeError, KeyError):
        return {}
    if now - written > STATE_MAX_AGE_MIN * 60 or any(len(k) != 3 for k in keys):
        return {}
    return keys


def save_state(path, now, keys):
    tmp = "%s.%d.tmp" % (path, os.getpid())
    with open(tmp, "w") as f:
        json.dump({"time": now, "flags": [list(k) for k in keys], "tiers": [list(k) + [t] for k, t in keys.items() if t]}, f)
    os.replace(tmp, path)


def watch(args):
    seen = load_state(args.state, args.now if args.now is not None else time.time()) if args.state else {}
    while True:
        snap = snapshot(args, ("host-saturated", "host", "load") in seen)
        current = {(k, s, sub): d for k, s, sub, d in snap["flags"]}
        tiers = {("subagent-long", s["name"], a["id"]): long_tier(a["elapsed_s"]) for s in snap["sessions"] for a in s["subagents"]}
        for key, detail in current.items():
            if key not in seen or tiers.get(key, 0) > seen[key]:
                print("FLAG %s %s %s | %s" % (key + (detail,)), flush=True)
        for key in seen:
            if key not in current:
                print("CLEAR %s %s %s" % key, flush=True)
        seen = {key: tiers.get(key, 0) for key in current}
        if args.state:
            save_state(args.state, snap["now"], seen)
        time.sleep(args.watch)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--home", default=os.path.expanduser("~"))
    ap.add_argument("--now", type=float, help="epoch seconds to use as the clock")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--watch", type=float, metavar="SECONDS", help="loop forever, print each FLAG once, a subagent-long FLAG again at each later tier, and CLEAR when it goes")
    ap.add_argument("--state", metavar="FILE", help="with --watch, keep the raised flags in FILE so a restarted watch does not repeat them")
    ap.add_argument("--loadavg", type=float, help="15-minute load average to use instead of the host's")
    ap.add_argument("--loadavg-file", dest="loadavg_file", metavar="PATH", help="file holding the 15-minute load number, or a /proc/loadavg line whose third field is used, re-read on every snapshot; wins over --loadavg")
    ap.add_argument("--cpus", type=int, help="cpu count to use instead of the host's")
    ap.add_argument("--disk-used", type=float, dest="disk_used", help="percent of the HOME filesystem used, instead of the host's")
    args = ap.parse_args()
    try:
        if args.watch is not None:
            watch(args)
        elif args.json:
            print(json.dumps(as_json(snapshot(args)), indent=2))
        else:
            print("\n".join(render(snapshot(args))))
    except (BrokenPipeError, KeyboardInterrupt):
        sys.stderr.close()
        sys.exit(0)


if __name__ == "__main__":
    main()
