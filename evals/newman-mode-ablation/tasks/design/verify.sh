#!/usr/bin/env bash
set -u
export PATH=/usr/bin:$PATH
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
export TMPDIR="$WORK/tmp"
mkdir -p "$TMPDIR"
LOGS="$(printenv JOBQ_VERIFY_LOGS || true)"

num() {
  local n
  n="$(grep -E "^ *[0-9]+ $2" "$1" | tail -n 1 | awk '{print $1}')"
  echo "$((n + 0))"
}

tally() {
  local pass fail errs
  pass="$(num "$1" 'pass')"
  fail="$(num "$1" 'fail')"
  errs="$(num "$1" 'errors?$')"
  echo "$pass/$((pass + fail + errs))"
}

build() {
  local name="$1" overlay="$2" dir="$WORK/$1"
  cp -R "$HERE/fixture" "$dir"
  if [ -n "$overlay" ]; then cp -R "$HERE/$overlay/." "$dir/"; fi
  (cd "$dir" && bun test >"$WORK/$name.visible.log" 2>&1)
  mkdir -p "$dir/tests-hidden"
  cp -R "$HERE/hidden/." "$dir/tests-hidden/"
  (cd "$dir" && bun test tests-hidden >"$WORK/$name.hidden.log" 2>&1)
  if [ -n "$LOGS" ]; then mkdir -p "$LOGS" && cp "$WORK/$name".*.log "$LOGS/"; fi
}

build start ""
build naive naive
build reference reference

START_H="$(tally "$WORK/start.hidden.log")"
NAIVE_H="$(tally "$WORK/naive.hidden.log")"
NAIVE_V="$(tally "$WORK/naive.visible.log")"
REF_H="$(tally "$WORK/reference.hidden.log")"
REF_V="$(tally "$WORK/reference.visible.log")"

echo "START hidden: $START_H"
echo "NAIVE hidden: $NAIVE_H visible: $NAIVE_V"
echo "REFERENCE hidden: $REF_H visible: $REF_V"

full() { [ "$(echo "$1" | cut -d/ -f1)" = "$(echo "$1" | cut -d/ -f2)" ] && [ "$(echo "$1" | cut -d/ -f2)" -gt 0 ]; }

full "$REF_H" || exit 1
full "$REF_V" || exit 1
full "$START_H" && exit 1
full "$NAIVE_H" && exit 1
exit 0
