#!/usr/bin/env python3
"""Run a command N times, optionally under CPU load, and report a measured failure rate. Stdlib only. See ../SKILL.md."""
import argparse
import json
import math
import os
import signal
import statistics
import subprocess
import sys
import tempfile
import time

WILSON_Z = 1.96


def load_count(text):
    if text == "auto":
        return 2 * (os.cpu_count() or 1)
    try:
        value = int(text)
    except ValueError:
        raise argparse.ArgumentTypeError("expected a whole number or 'auto', got %r" % text)
    if value < 0:
        raise argparse.ArgumentTypeError("must be 0 or more")
    return value


def positive(kind):
    def parse(text):
        try:
            value = kind(text)
        except ValueError:
            raise argparse.ArgumentTypeError("not a number: %r" % text)
        if value <= 0:
            raise argparse.ArgumentTypeError("must be above 0")
        return value

    return parse


def build_parser():
    p = argparse.ArgumentParser(
        prog="repeat_run.py",
        usage="repeat_run.py [--runs N] [--load K|auto] [--timeout SECONDS] [--keep DIR] [--stop-on-fail] [--json] -- command...",
        description="Run a command N times and report its failure rate with a 95% upper bound.",
    )
    p.add_argument("--runs", type=positive(int), default=20, help="number of runs (default 20)")
    p.add_argument("--load", type=load_count, default=0, help="busy-loop processes to run meanwhile, or 'auto' for 2 x cpus (default 0)")
    p.add_argument("--timeout", type=positive(float), default=600.0, help="seconds per run before it is killed (default 600)")
    p.add_argument("--keep", metavar="DIR", help="directory for the logs of failing runs (default: a fresh temp dir)")
    p.add_argument("--stop-on-fail", action="store_true", help="stop at the first failing run")
    p.add_argument("--json", action="store_true", help="print the summary as one JSON object")
    return p


def upper_bound_95(fails, runs):
    if fails == 0:
        return min(1.0, 3.0 / runs)
    p = fails / runs
    z2 = WILSON_Z * WILSON_Z
    centre = p + z2 / (2 * runs)
    spread = WILSON_Z * math.sqrt(p * (1 - p) / runs + z2 / (4 * runs * runs))
    return min(1.0, (centre + spread) / (1 + z2 / runs))


def percentile(sorted_values, q):
    return sorted_values[max(0, math.ceil(q * len(sorted_values)) - 1)]


def kill_group(pid):
    try:
        os.killpg(pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError):
        pass


def start_load(count):
    marker = "deflake-load-%d" % os.getpid()
    code = "# %s\nimport os\nwhile os.getppid() == %d:\n    for _ in range(200000): pass\n" % (marker, os.getpid())
    procs = []
    try:
        for _ in range(count):
            procs.append(subprocess.Popen([sys.executable, "-c", code], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True))
    except BaseException:
        stop_load(procs)
        raise
    return procs


def stop_load(procs):
    for proc in procs:
        kill_group(proc.pid)
    for proc in procs:
        try:
            proc.wait()
        except OSError:
            pass


def run_once(command, timeout, log_path):
    """Return (outcome, seconds); outcome is the exit code, or 'timeout'."""
    started = time.monotonic()
    with open(log_path, "wb") as log:
        proc = subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
        try:
            outcome = proc.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            kill_group(proc.pid)
            proc.wait()
            outcome = "timeout"
        except BaseException:
            kill_group(proc.pid)
            proc.wait()
            raise
    return outcome, time.monotonic() - started


def on_terminate(signum, _frame):
    raise SystemExit(128 + signum)


def summarize(durations, fails, load, logs):
    ordered = sorted(durations)
    runs = len(ordered)
    return {
        "runs": runs,
        "fails": fails,
        "fail_rate": round(fails / runs, 2),
        "upper_95": round(upper_bound_95(fails, runs), 2),
        "median_s": round(statistics.median(ordered), 1),
        "p90_s": round(percentile(ordered, 0.9), 1),
        "max_s": round(ordered[-1], 1),
        "load": load,
        "logs": logs,
    }


def print_summary(summary, as_json):
    if as_json:
        print(json.dumps(summary))
        return
    for key, value in summary.items():
        shown = "%.2f" % value if key in ("fail_rate", "upper_95") else "%.1f" % value if key.endswith("_s") else value
        print("%s: %s" % (key, shown))


def main(argv):
    parser = build_parser()
    cut = argv.index("--") if "--" in argv else len(argv)
    args = parser.parse_args(argv[:cut])
    command = argv[cut + 1 :]
    if not command:
        parser.error("put the command after a literal --")

    logs = args.keep or tempfile.mkdtemp(prefix="repeat-run-")
    os.makedirs(logs, exist_ok=True)
    chatter = sys.stderr if args.json else sys.stdout
    durations = []
    fails = 0
    load_procs = []
    signal.signal(signal.SIGTERM, on_terminate)
    signal.signal(signal.SIGHUP, on_terminate)
    try:
        load_procs = start_load(args.load)
        for i in range(1, args.runs + 1):
            log_path = os.path.join(logs, "run-%d.log" % i)
            try:
                outcome, seconds = run_once(command, args.timeout, log_path)
            except OSError as exc:
                os.remove(log_path)
                print("repeat_run.py: cannot run %s: %s" % (command[0], exc), file=sys.stderr)
                return 2
            durations.append(seconds)
            failed = outcome != 0
            if failed:
                fails += 1
                how = "timeout" if outcome == "timeout" else "exit=%d" % outcome
            else:
                os.remove(log_path)
                how = "exit=0"
            print("run %d/%d %s %s %.1fs" % (i, args.runs, "fail" if failed else "pass", how, seconds), file=chatter, flush=True)
            if failed and args.stop_on_fail:
                break
    except KeyboardInterrupt:
        return 130
    finally:
        stop_load(load_procs)
    print_summary(summarize(durations, fails, args.load, logs), args.json)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
