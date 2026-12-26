#!/usr/bin/env bash
set -u
export PATH=/usr/bin:$PATH
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

score() {
  local dir="$1" target="$2" out pass fail code
  out="$(cd "$dir" && bun test "$target" 2>&1)"
  code=$?
  pass="$(printf '%s\n' "$out" | sed -nE 's/^ *([0-9]+) pass$/\1/p' | tail -n1)"
  fail="$(printf '%s\n' "$out" | sed -nE 's/^ *([0-9]+) fail$/\1/p' | tail -n1)"
  pass="${pass:-0}"
  fail="${fail:-0}"
  if [ "$code" -ne 0 ] && [ "$fail" -eq 0 ]; then fail=1; fi
  echo "$pass/$((pass + fail))"
}

build() {
  local name="$1" overlay="$2"
  local dir="$WORK/$name"
  mkdir -p "$dir"
  cp -R "$HERE/fixture/." "$dir/"
  if [ -n "$overlay" ]; then cp -R "$HERE/$overlay/." "$dir/"; fi
  VISIBLE="$(score "$dir" tests)"
  mkdir -p "$dir/tests-hidden"
  cp -R "$HERE/hidden/." "$dir/tests-hidden/"
  HIDDEN="$(score "$dir" tests-hidden)"
}

all() { [ "${1%/*}" = "${1#*/}" ] && [ "${1#*/}" -gt 0 ]; }

build start ""
START_H="$HIDDEN"
echo "START hidden: $START_H"
build naive naive
NAIVE_H="$HIDDEN"; NAIVE_V="$VISIBLE"
echo "NAIVE hidden: $NAIVE_H visible: $NAIVE_V"
build reference reference
REF_H="$HIDDEN"; REF_V="$VISIBLE"
echo "REFERENCE hidden: $REF_H visible: $REF_V"

all "$REF_H" && all "$REF_V" && ! all "$START_H" && ! all "$NAIVE_H"
