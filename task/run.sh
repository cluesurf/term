#!/bin/sh
# Native-first Term task runner: prefers host/native/term, falls back to host/line.js, then term on PATH.
# Usage: sh task/run.sh <task.tree> [-- <verb> [args...]]
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(dirname -- "$SCRIPT_DIR")

if [ $# -lt 1 ]; then
  echo "usage: sh task/run.sh <task.tree> [-- <verb> [args...]]" >&2
  exit 2
fi

export TERM_ROOT="${TERM_ROOT:-$ROOT}"

TARGET=$1
shift
case "$TARGET" in
  /*) ;;
  *)
    if [ ! -e "$TARGET" ] && [ -e "$ROOT/$TARGET" ]; then
      TARGET="$ROOT/$TARGET"
    fi
    ;;
esac
case "$TARGET" in
  *.tree)
    TERM_ALT="${TARGET%.tree}.term"
    if [ -e "$TERM_ALT" ]; then
      TARGET="$TERM_ALT"
    fi
    ;;
esac

if [ -x "$ROOT/host/native/term" ]; then
  exec "$ROOT/host/native/term" run "$TARGET" "$@"
elif [ -x "$ROOT/host/native/term.exe" ]; then
  exec "$ROOT/host/native/term.exe" run "$TARGET" "$@"
elif [ -f "$ROOT/host/line.js" ]; then
  exec node "$ROOT/host/line.js" run "$TARGET" "$@"
elif command -v term >/dev/null 2>&1; then
  exec term run "$TARGET" "$@"
else
  echo "task/run.sh: no Term executable found (checked host/native/term, host/line.js, and term on PATH). Run: pnpm make:native or pnpm make:cli" >&2
  exit 1
fi
