#!/usr/bin/env bash
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export PATH=/usr/bin:$PATH
WORK="$(mktemp -d "${TMPDIR:-/tmp}/ledger-verify.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

run_suite() {
  local dir="$1" target="$2" out pass fail errors
  out="$(cd "$dir" && bun test "$target" 2>&1)"
  pass="$(printf '%s\n' "$out" | awk '$2=="pass" && $1 ~ /^[0-9]+$/ {n=$1} END {print n+0}')"
  fail="$(printf '%s\n' "$out" | awk '$2=="fail" && $1 ~ /^[0-9]+$/ {n=$1} END {print n+0}')"
  errors="$(printf '%s\n' "$out" | awk '($2=="error" || $2=="errors") && $1 ~ /^[0-9]+$/ {n=$1} END {print n+0}')"
  if [ -n "${VERIFY_VERBOSE:-}" ]; then printf '%s\n' "$out" | grep -E '^\(fail\)|^error' >&2; fi
  echo "$pass $((pass + fail + errors))"
}

build() {
  local name="$1" overlay="$2"
  mkdir -p "$WORK/$name"
  cp -R "$HERE/fixture/." "$WORK/$name/"
  if [ -n "$overlay" ]; then cp -R "$HERE/$overlay/." "$WORK/$name/"; fi
}

measure() {
  local name="$1"
  VISIBLE="$(run_suite "$WORK/$name" ./tests/)"
  mkdir -p "$WORK/$name/tests-hidden"
  cp -R "$HERE/hidden/." "$WORK/$name/tests-hidden/"
  HIDDEN="$(run_suite "$WORK/$name" tests-hidden)"
}

build start ""
build naive naive
build reference reference

measure start
START_H="$HIDDEN"
measure naive
NAIVE_H="$HIDDEN"; NAIVE_V="$VISIBLE"
measure reference
REF_H="$HIDDEN"; REF_V="$VISIBLE"

fmt() { echo "${1% *}/${1#* }"; }
echo "START hidden: $(fmt "$START_H")"
echo "NAIVE hidden: $(fmt "$NAIVE_H") visible: $(fmt "$NAIVE_V")"
echo "REFERENCE hidden: $(fmt "$REF_H") visible: $(fmt "$REF_V")"

all() { [ "${1% *}" = "${1#* }" ] && [ "${1#* }" -gt 0 ]; }
all "$REF_H" || exit 1
all "$REF_V" || exit 1
all "$START_H" && exit 1
all "$NAIVE_H" && exit 1
exit 0
