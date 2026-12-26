#!/bin/sh
# Pure POSIX native-first Term task launcher (zero Node on the native path).
# Boots `task/<name>.term` via:
#   1. Verified host/native/term(.exe) (skipped for `port-build` to preserve stage0 isolation)
#   2. Pinned native stage0 binary (~/.base/@fate/code/stage0/<id>/term(.exe)) from task/stage0.json
#   3. Installed native `term` on PATH (when non-strict and not `port-build`)
#   4. Optional last-resort bootstrap fallback to `node task/launch.mjs` ONLY if no native binary exists yet
# Usage: sh task/launch.sh [--no-cache] [--native|--node] [--cpu-prof] <name> [args...]
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(dirname -- "$SCRIPT_DIR")

ROOT_OVERRIDE="${FATE_ROOT:-${TERM_ROOT:-$ROOT}}"
export TERM_ROOT="$ROOT_OVERRIDE"
if [ -n "${FATE_ROOT:-}" ]; then
  export FATE_ROOT="$ROOT_OVERRIDE"
fi
STDLIB_OVERRIDE="${FATE_STDLIB:-${TERM_STDLIB:-$ROOT/deck/base}}"
export TERM_STDLIB="$STDLIB_OVERRIDE"
if [ -n "${FATE_STDLIB:-}" ]; then
  export FATE_STDLIB="$STDLIB_OVERRIDE"
fi

FORCE_NODE=0
BOOTSTRAP_NODE=0
FORCE_NODE_WORKERS=0
PREFER_NATIVE=0
NO_CACHE=0
CPU_PROF=0
LAUNCH_ENGINE_OVERRIDE="${FATE_LAUNCH_ENGINE:-${TERM_LAUNCH_ENGINE:-}}"
if [ "$LAUNCH_ENGINE_OVERRIDE" = "node" ]; then
  FORCE_NODE=1
fi
NODE_WORKERS_OVERRIDE="${FATE_NODE_WORKERS:-${TERM_NODE_WORKERS:-}}"
if [ "$NODE_WORKERS_OVERRIDE" = "1" ] || [ "$NODE_WORKERS_OVERRIDE" = "true" ]; then
  FORCE_NODE_WORKERS=1
fi
LAUNCH_NATIVE_OVERRIDE="${FATE_LAUNCH_NATIVE:-${TERM_LAUNCH_NATIVE:-}}"
if [ "$LAUNCH_NATIVE_OVERRIDE" = "1" ]; then
  PREFER_NATIVE=1
fi
STRICT="${FATE_VERIFY_STRICT:-${TERM_VERIFY_STRICT:-0}}"
REQUIRE_NATIVE="${FATE_REQUIRE_NATIVE:-${TERM_REQUIRE_NATIVE:-0}}"

# Save original arguments for optional last-resort fallback to task/launch.mjs
ORIG_COUNT=$#
NAME=""
SKIP_FLAGS=0

# Parse leading launcher flags without mutating remaining task args
while [ $# -gt 0 ]; do
  case "$1" in
    --no-cache)
      NO_CACHE=1
      SKIP_FLAGS=$((SKIP_FLAGS + 1))
      shift
      ;;
    --native)
      PREFER_NATIVE=1
      SKIP_FLAGS=$((SKIP_FLAGS + 1))
      shift
      ;;
    --cpu-prof)
      CPU_PROF=1
      SKIP_FLAGS=$((SKIP_FLAGS + 1))
      shift
      ;;
    --node)
      FORCE_NODE=1
      SKIP_FLAGS=$((SKIP_FLAGS + 1))
      shift
      ;;
    --node-workers)
      FORCE_NODE_WORKERS=1
      SKIP_FLAGS=$((SKIP_FLAGS + 1))
      shift
      ;;
    *)
      break
      ;;
  esac
done

if [ $# -lt 1 ]; then
  echo "usage: sh task/launch.sh [--no-cache] [--native|--node] [--node-workers] [--cpu-prof] <task name under task/> [argument ...]" >&2
  exit 2
fi

NAME=$1
shift

for task_arg in "$@"; do
  if [ "$task_arg" = "--node-workers" ]; then
    FORCE_NODE_WORKERS=1
    break
  fi
done

# Node-hosted bootstrap tasks (`case node` / `role typescript` binds using stage0 `compile.mjs`, `esbuild`, and `tsx`)
# run their coordinator on the JS stage0 launcher even when `task/stage0.json` carries a hybrid `native_platforms` pin,
# without forcing `--node-workers` or stripping `FATE_NATIVE_DRIVER` for `port-build` workers.
if [ "$PREFER_NATIVE" != "1" ] && [ "$REQUIRE_NATIVE" != "1" ]; then
  case "$NAME" in
    port-build|stage0|port-trace/probe)
      BOOTSTRAP_NODE=1
      ;;
  esac
fi

TARGET="$ROOT/task/$NAME.fate"
if [ ! -f "$TARGET" ] && [ -f "$ROOT/task/$NAME.term" ]; then
  TARGET="$ROOT/task/$NAME.term"
elif [ ! -f "$TARGET" ] && [ -f "$ROOT/task/$NAME.tree" ]; then
  TARGET="$ROOT/task/$NAME.tree"
fi

sha256_file() {
  if [ ! -f "$1" ]; then
    printf ''
    return 0
  fi
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 -- "$1" 2>/dev/null | awk '{print $1}'
  elif command -v sha256sum >/dev/null 2>&1; then
    sha256sum -- "$1" 2>/dev/null | awk '{print $1}'
  elif command -v openssl >/dev/null 2>&1; then
    openssl dgst -sha256 "$1" 2>/dev/null | awk '{print $NF}'
  else
    printf ''
  fi
}

host_platform_key() {
  os_raw=$(uname -s 2>/dev/null || printf 'unknown')
  arch_raw=$(uname -m 2>/dev/null || printf 'unknown')
  case "$os_raw" in
    Darwin) os_key="darwin" ;;
    Linux) os_key="linux" ;;
    MINGW*|MSYS*|CYGWIN*) os_key="win32" ;;
    *) os_key=$(printf '%s' "$os_raw" | tr '[:upper:]' '[:lower:]') ;;
  esac
  case "$arch_raw" in
    arm64|aarch64) arch_key="arm64" ;;
    x86_64|amd64) arch_key="x64" ;;
    *) arch_key="$arch_raw" ;;
  esac
  printf '%s-%s' "$os_key" "$arch_key"
}

resolve_native_stage0() {
  stage0_json="$ROOT/task/stage0.json"
  if [ ! -f "$stage0_json" ]; then
    return 1
  fi
  plat=$(host_platform_key)
  bin_name="term"
  case "$plat" in
    win32-*) bin_name="term.exe" ;;
  esac

  # Extract native stage0 id: supports kind="native" (platforms[plat].id or top-level id)
  # and hybrid pins (native_platforms[plat].id or native_id).
  stage0_id=$(awk -v plat="$plat" '
    BEGIN { buf = "" }
    { buf = buf $0 " " }
    END {
      # 1. Look inside platforms / native_platforms for "<plat>": { ... "id": "<hex>" ... }
      for (s = 1; s <= 2; s++) {
        sec = (s == 1 ? "platforms" : "native_platforms")
        pat = "\"" sec "\"[[:space:]]*:[[:space:]]*\\{"
        if (match(buf, pat)) {
          rest = substr(buf, RSTART + RLENGTH)
          ppat = "\"" plat "\"[[:space:]]*:[[:space:]]*\\{[^\\}]*\\}"
          if (match(rest, ppat)) {
            entry = substr(rest, RSTART, RLENGTH)
            if (match(entry, /"id"[[:space:]]*:[[:space:]]*"[0-9a-fA-F]+"/)) {
              v = substr(entry, RSTART, RLENGTH)
              sub(/^"id"[[:space:]]*:[[:space:]]*"/, "", v)
              sub(/"$/, "", v)
              print v
              exit 0
            }
          }
        }
      }
      # 2. Check top-level native_id
      if (match(buf, /"native_id"[[:space:]]*:[[:space:]]*"[0-9a-fA-F]+"/)) {
        v = substr(buf, RSTART, RLENGTH)
        sub(/^"native_id"[[:space:]]*:[[:space:]]*"/, "", v)
        sub(/"$/, "", v)
        print v
        exit 0
      }
      # 3. Check kind == "native" with top-level id
      if (match(buf, /"kind"[[:space:]]*:[[:space:]]*"native"/)) {
        if (match(buf, /"id"[[:space:]]*:[[:space:]]*"[0-9a-fA-F]+"/)) {
          v = substr(buf, RSTART, RLENGTH)
          sub(/^"id"[[:space:]]*:[[:space:]]*"/, "", v)
          sub(/"$/, "", v)
          print v
          exit 0
        }
      }
    }
  ' "$stage0_json" 2>/dev/null)

  if [ -z "$stage0_id" ]; then
    return 1
  fi

  fate_bin="fate"
  case "$plat" in
    win32-*) fate_bin="fate.exe" ;;
  esac

  for scope_dir in "@fate" "@term"; do
    for try_bin in "$fate_bin" "$bin_name"; do
      candidate="${HOME:-}/.base/$scope_dir/code/stage0/$stage0_id/$try_bin"
      if [ -x "$candidate" ]; then
        actual=$(sha256_file "$candidate")
        if [ "$actual" = "$stage0_id" ]; then
          printf '%s' "$candidate"
          return 0
        fi
      fi
    done
  done
  return 1
}

probe_native_binary() {
  candidate_bin="$1"
  if [ -z "$candidate_bin" ] || [ ! -x "$candidate_bin" ]; then
    return 1
  fi
  probe_out=$("$candidate_bin" --version 2>/dev/null || true)
  if [ -n "$probe_out" ]; then
    return 0
  fi
  return 1
}

resolve_native_driver() {
  explicit_driver="${FATE_NATIVE_DRIVER:-${TERM_NATIVE_DRIVER:-}}"
  if [ -n "$explicit_driver" ] && probe_native_binary "$explicit_driver"; then
    printf '%s' "$explicit_driver"
    return 0
  fi
  for rel_bin in "host/native/fate" "host/native/fate.exe" "host/native/term" "host/native/term.exe"; do
    workspace_bin="$ROOT/$rel_bin"
    if [ -x "$workspace_bin" ]; then
      if [ ! -f "$ROOT/host/line.js" ] || ! [ "$ROOT/host/line.js" -nt "$workspace_bin" ]; then
        if probe_native_binary "$workspace_bin"; then
          printf '%s' "$workspace_bin"
          return 0
        fi
      fi
    fi
  done
  pinned_native=""
  if pinned_native=$(resolve_native_stage0) && [ -n "$pinned_native" ] && probe_native_binary "$pinned_native"; then
    printf '%s' "$pinned_native"
    return 0
  fi
  return 1
}

if [ "$FORCE_NODE" != "1" ] && [ "$BOOTSTRAP_NODE" != "1" ]; then
  # 0. Explicit healthy FATE_NATIVE_DRIVER / TERM_NATIVE_DRIVER (for non-port-build tasks)
  EXPLICIT_DRIVER="${FATE_NATIVE_DRIVER:-${TERM_NATIVE_DRIVER:-}}"
  if [ "$NAME" != "port-build" ] && [ -n "$EXPLICIT_DRIVER" ] && [ -f "$TARGET" ] && probe_native_binary "$EXPLICIT_DRIVER"; then
    export FATE_STAGE0="$EXPLICIT_DRIVER"
    export TERM_STAGE0="$EXPLICIT_DRIVER"
    exec "$EXPLICIT_DRIVER" run "$TARGET" -- "$@"
  fi

  # 1. Workspace native binary (for non-port-build tasks, skipped if host/line.js is newer)
  if [ "$NAME" != "port-build" ] && [ -f "$TARGET" ]; then
    for rel_bin in "host/native/fate" "host/native/fate.exe" "host/native/term" "host/native/term.exe"; do
      workspace_bin="$ROOT/$rel_bin"
      if [ -x "$workspace_bin" ] && ! [ "$ROOT/host/line.js" -nt "$workspace_bin" ] && probe_native_binary "$workspace_bin"; then
        export FATE_STAGE0="$workspace_bin"
        export TERM_STAGE0="$workspace_bin"
        exec "$workspace_bin" run "$TARGET" -- "$@"
      fi
    done
  fi

  # 2. Verified pinned native stage0 binary
  NATIVE_STAGE0=""
  if NATIVE_STAGE0=$(resolve_native_stage0) && [ -n "$NATIVE_STAGE0" ] && [ -f "$TARGET" ] && probe_native_binary "$NATIVE_STAGE0"; then
    export FATE_STAGE0="$NATIVE_STAGE0"
    export TERM_STAGE0="$NATIVE_STAGE0"
    exec "$NATIVE_STAGE0" run "$TARGET" -- "$@"
  fi

  # 3. Native `fate` or `term` on PATH (for non-port-build tasks when non-strict)
  if [ "$REQUIRE_NATIVE" != "1" ] && [ "$STRICT" != "1" ] && [ "$NAME" != "port-build" ] && [ -f "$TARGET" ]; then
    if command -v fate >/dev/null 2>&1; then
      exec fate run "$TARGET" -- "$@"
    elif command -v term >/dev/null 2>&1; then
      exec term run "$TARGET" -- "$@"
    fi
  fi
fi

if [ "$REQUIRE_NATIVE" = "1" ]; then
  echo "task/launch.sh: FATE_REQUIRE_NATIVE/TERM_REQUIRE_NATIVE=1 requires a native host/native/fate, host/native/term, or pinned native stage0 binary." >&2
  exit 3
fi

# For port-build, propagate a verified fresh native Rust driver for parallel workers unless --node-workers is set
if [ "$NAME" = "port-build" ]; then
  if [ "$FORCE_NODE_WORKERS" = "1" ]; then
    export FATE_NODE_WORKERS=1
    unset FATE_NATIVE_DRIVER TERM_NATIVE_DRIVER
  else
    NATIVE_WORKER_DRIVER=""
    if NATIVE_WORKER_DRIVER=$(resolve_native_driver) && [ -n "$NATIVE_WORKER_DRIVER" ]; then
      export FATE_NATIVE_DRIVER="$NATIVE_WORKER_DRIVER"
    fi
  fi
fi

# 4. Optional last-resort bootstrap fallback (or explicit/required Node bootstrap tasks)
if [ -f "$ROOT/task/launch.mjs" ] && command -v node >/dev/null 2>&1; then
  if [ "$FORCE_NODE_WORKERS" = "1" ]; then
    HAS_NODE_WORKERS_FLAG=0
    for task_arg in "$@"; do
      if [ "$task_arg" = "--node-workers" ]; then
        HAS_NODE_WORKERS_FLAG=1
        break
      fi
    done
    if [ "$HAS_NODE_WORKERS_FLAG" = "0" ]; then
      set -- "$@" --node-workers
    fi
  fi
  set -- "$NAME" "$@"
  if [ "$CPU_PROF" = "1" ]; then
    set -- --cpu-prof "$@"
  fi
  if [ "$NO_CACHE" = "1" ]; then
    set -- --no-cache "$@"
  fi
  if [ "$FORCE_NODE" = "1" ]; then
    set -- --node "$@"
  fi
  exec node "$ROOT/task/launch.mjs" "$@"
fi

echo "task/launch.sh: no native term binary, native stage0 pin, or bootstrap node runtime found for task/$NAME.term" >&2
exit 1
