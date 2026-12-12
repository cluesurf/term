#!/bin/sh
# Native-first Term task runner: prefers host/native/term, falls back to host/line.js, then term on PATH.
# Usage: sh task/run.sh <task.term> [-- <verb> [args...]]
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(dirname -- "$SCRIPT_DIR")

if [ $# -lt 1 ]; then
  echo "usage: sh task/run.sh <task.term> [-- <verb> [args...]]" >&2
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

STRICT="${TERM_VERIFY_STRICT:-0}"
REQUIRE_NATIVE="${TERM_REQUIRE_NATIVE:-0}"

NATIVE_BIN=""
if [ -x "$ROOT/host/native/term" ]; then
  NATIVE_BIN="$ROOT/host/native/term"
elif [ -x "$ROOT/host/native/term.exe" ]; then
  NATIVE_BIN="$ROOT/host/native/term.exe"
fi

check_native_freshness() {
  node -e '
    const crypto = require("node:crypto");
    const fs = require("node:fs");
    const path = require("node:path");
    const root = process.argv[1];
    const strict = process.argv[2] === "1";
    const nativeBin = process.argv[3];
    const hashFile = (p) => fs.existsSync(p) ? crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex") : "";
    const nativeManifestPath = path.join(root, "host", "native", "artifact-manifest.json");
    const portManifestPath = path.join(root, ".base", "@term", "code", "port-build.json");
    const nodeManifestPath = path.join(root, "host", "artifact-manifest.json");
    const currentPortHash = hashFile(portManifestPath);
    if (!fs.existsSync(nativeManifestPath)) {
      if (strict && fs.existsSync(path.join(root, "host", "line.js")) && fs.existsSync(nodeManifestPath)) {
        console.error("task/run.sh: host/native/term has no artifact-manifest.json under TERM_VERIFY_STRICT=1; checking host/line.js instead");
        process.exit(10);
      }
      if (strict) {
        console.error("task/run.sh: host/native/term is missing host/native/artifact-manifest.json under TERM_VERIFY_STRICT=1. Run: pnpm run make:native or pnpm run make:cli");
        process.exit(3);
      }
      process.exit(0);
    }
    let manifest;
    try {
      manifest = JSON.parse(fs.readFileSync(nativeManifestPath, "utf8"));
    } catch {
      console.error("task/run.sh: host/native/artifact-manifest.json is unreadable");
      process.exit(10);
    }
    const relBin = path.relative(root, nativeBin).replace(/\\/g, "/");
    const expectedBinHash = manifest?.outputHashes?.[relBin] || manifest?.outputHashes?.["host/native/term"] || "";
    const actualBinHash = hashFile(nativeBin);
    if (manifest?.schema !== 1 || (expectedBinHash && expectedBinHash !== actualBinHash)) {
      console.error("task/run.sh: host/native/term hash does not match host/native/artifact-manifest.json; falling back to fresh host/line.js");
      process.exit(10);
    }
    if (currentPortHash && manifest?.portManifestHash && manifest.portManifestHash !== currentPortHash) {
      console.error("task/run.sh: host/native/term is stale relative to .base/@term/code/port-build.json; using fresh host/line.js");
      process.exit(10);
    }
    process.exit(0);
  ' "$ROOT" "$STRICT" "$NATIVE_BIN"
}

check_node_freshness() {
  node -e '
    const crypto = require("node:crypto");
    const fs = require("node:fs");
    const path = require("node:path");
    const root = process.argv[1];
    const hashFile = (p) => fs.existsSync(p) ? crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex") : "";
    const manifestPath = path.join(root, "host", "artifact-manifest.json");
    const linePath = path.join(root, "host", "line.js");
    const portManifestPath = path.join(root, ".base", "@term", "code", "port-build.json");
    if (!fs.existsSync(manifestPath)) {
      console.error("task/run.sh: host/artifact-manifest.json is missing under TERM_VERIFY_STRICT=1. Run: pnpm run make:cli");
      process.exit(3);
    }
    let manifest;
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    } catch {
      console.error("task/run.sh: host/artifact-manifest.json is unreadable. Run: pnpm run make:cli");
      process.exit(3);
    }
    if (manifest?.schema !== 1) {
      console.error("task/run.sh: host/artifact-manifest.json has unsupported schema. Run: pnpm run make:cli");
      process.exit(3);
    }
    const expectedLineHash = manifest?.outputHashes?.["host/line.js"] || "";
    const actualLineHash = hashFile(linePath);
    if (!expectedLineHash || expectedLineHash !== actualLineHash) {
      console.error("task/run.sh: host/line.js does not match host/artifact-manifest.json (stale CLI bundle). Run: pnpm run make:cli");
      process.exit(3);
    }
    const currentPortHash = hashFile(portManifestPath);
    if (currentPortHash && manifest.portManifestHash !== currentPortHash) {
      console.error("task/run.sh: host/line.js is stale relative to .base/@term/code/port-build.json. Run: pnpm run make:cli");
      process.exit(3);
    }
    if (manifest.entryHashes && typeof manifest.entryHashes === "object") {
      for (const [entryRel, expectedEntryHash] of Object.entries(manifest.entryHashes)) {
        const entryFull = path.join(root, entryRel);
        if (expectedEntryHash && fs.existsSync(entryFull) && hashFile(entryFull) !== expectedEntryHash) {
          console.error("task/run.sh: host/line.js is stale relative to " + entryRel + ". Run: pnpm run make:cli");
          process.exit(3);
        }
      }
    }
    process.exit(0);
  ' "$ROOT"
}

if [ -n "$NATIVE_BIN" ]; then
  NATIVE_STATUS=0
  check_native_freshness || NATIVE_STATUS=$?
  if [ "$NATIVE_STATUS" -eq 0 ]; then
    exec "$NATIVE_BIN" run "$TARGET" "$@"
  elif [ "$NATIVE_STATUS" -eq 10 ] && [ "$REQUIRE_NATIVE" = "1" ]; then
    echo "task/run.sh: TERM_REQUIRE_NATIVE=1 refused stale host/native/term. Run: pnpm run make:native" >&2
    exit 3
  elif [ "$NATIVE_STATUS" -ne 10 ]; then
    exit "$NATIVE_STATUS"
  fi
fi

if [ "$REQUIRE_NATIVE" = "1" ]; then
  echo "task/run.sh: TERM_REQUIRE_NATIVE=1 requires a fresh host/native/term binary. Run: pnpm run make:native" >&2
  exit 3
fi

if [ -f "$ROOT/host/line.js" ]; then
  if [ "$STRICT" = "1" ]; then
    check_node_freshness
  fi
  exec node "$ROOT/host/line.js" run "$TARGET" "$@"
elif [ "$STRICT" = "1" ]; then
  echo "task/run.sh: TERM_VERIFY_STRICT=1 refuses PATH fallback and no workspace Term executable was found (checked host/native/term and host/line.js). Run: pnpm run make:cli" >&2
  exit 3
elif command -v term >/dev/null 2>&1; then
  exec term run "$TARGET" "$@"
else
  echo "task/run.sh: no Term executable found (checked host/native/term, host/line.js, and term on PATH). Run: pnpm make:native or pnpm make:cli" >&2
  exit 1
fi
