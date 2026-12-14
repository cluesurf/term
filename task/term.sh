#!/bin/sh
# Pure POSIX native-first Term CLI wrapper (zero Node on the native path).
# Priority:
#   1. Workspace native binary host/native/term(.exe)
#   2. Installed native `term` on PATH (when TERM_VERIFY_STRICT != 1 and TERM_REQUIRE_NATIVE != 1)
#   3. Optional last-resort fallback to `node host/line.js` ONLY if no native binary exists
# Usage: sh task/term.sh <verb> [args...]
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(dirname -- "$SCRIPT_DIR")

export TERM_ROOT="${TERM_ROOT:-$ROOT}"

STRICT="${TERM_VERIFY_STRICT:-0}"
REQUIRE_NATIVE="${TERM_REQUIRE_NATIVE:-0}"

if [ -x "$ROOT/host/native/term" ]; then
  exec "$ROOT/host/native/term" "$@"
elif [ -x "$ROOT/host/native/term.exe" ]; then
  exec "$ROOT/host/native/term.exe" "$@"
fi

if [ "$REQUIRE_NATIVE" = "1" ]; then
  echo "task/term.sh: TERM_REQUIRE_NATIVE=1 requires host/native/term. Run: pnpm run make:native" >&2
  exit 3
fi

if [ "$STRICT" != "1" ] && command -v term >/dev/null 2>&1; then
  exec term "$@"
fi

if [ -f "$ROOT/host/line.js" ] && command -v node >/dev/null 2>&1; then
  exec node "$ROOT/host/line.js" "$@"
fi

if [ "$STRICT" = "1" ]; then
  echo "task/term.sh: TERM_VERIFY_STRICT=1 refuses PATH fallback and no workspace Term executable was found." >&2
  exit 3
fi

echo "task/term.sh: no Term executable found (checked host/native/term, term on PATH, and host/line.js). Run: pnpm make:native" >&2
exit 1
