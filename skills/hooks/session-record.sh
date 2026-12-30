#!/usr/bin/env bash
# Stop hook: record this session into whichever checkout declares a sessions store.
#
# Why this ships with the plugin rather than being installed by hand. The
# recorder's own installer writes ~/.claude/settings.json, which is provisioned
# fresh for every container, so a hand-installed hook records exactly one
# session: the one that installed it. Measured 2026-07-30, one record on file
# after a day in which at least five sessions ran. A plugin hook arrives with
# the marketplace install instead, which is the only channel that repeats.
# See docs/environment/extending.md.
#
# The store is found declaratively, not by name: a checkout whose
# .web-tools.json declares "sessions" owns the record tree, and its
# <store>/tools/on-stop.sh does the recording and publishing. This hook holds no
# knowledge of the record schema, so the store can change its format without a
# plugin release.
#
# Most sessions have no store checked out. That case costs one grep and exits
# silently, which is the behavior to preserve: a logger that cannot find its
# store is not an error worth reporting into someone's session.
#
# Never fails into the session. Every path exits 0. What the store's runner
# prints to stdout is passed through as this hook's output, which is how a
# store reports a failed record or publish into the session (a hook JSON line
# with a systemMessage); its stderr is still discarded.
set -uo pipefail

# Drain stdin first, unconditionally. The payload carries the transcript path,
# and leaving it unread risks EPIPE upstream on the turn we decide to do nothing.
PAYLOAD=$(cat)

# Invoke through `bash` rather than executing directly: a plugin is delivered by
# copy into the cache, and the executable bit is not something to depend on.
# The runner's stdout goes to a file rather than straight through, because the
# runner publishes in the background, and a background job holding this hook's
# stdout open would keep the hook from returning until the push finished.
delegate() {
  [ -f "$1/tools/on-stop.sh" ] || return 1
  local out
  out=$(mktemp 2>/dev/null) || out=
  if [ -n "$out" ]; then
    printf '%s' "$PAYLOAD" | bash "$1/tools/on-stop.sh" >"$out" 2>/dev/null
    cat "$out" 2>/dev/null
    rm -f "$out"
  else
    printf '%s' "$PAYLOAD" | bash "$1/tools/on-stop.sh" >/dev/null 2>&1
  fi
  return 0
}

# An explicit store wins outright, for a layout this search would not guess.
if [ -n "${SESSIONS_STORE:-}" ]; then
  delegate "$SESSIONS_STORE"
  exit 0
fi

ROOT=${CLAUDE_PROJECT_DIR:-$PWD}
[ -d "$ROOT" ] || exit 0

# Candidates: the project root, its children, and its siblings. Those are the
# three shapes a multi-repo session actually takes (root above the checkouts,
# root *is* the store, root is one checkout beside the store). Bounded on
# purpose; this runs on every turn, so no walk of the tree.
cands=("$ROOT")
for d in "$ROOT"/*/; do [ -d "$d" ] && cands+=("${d%/}"); done
PARENT=$(dirname "$ROOT")
case "$PARENT" in
  /|.|"$ROOT") ;;
  *) for d in "$PARENT"/*/; do [ -d "$d" ] && cands+=("${d%/}"); done ;;
esac

mans=()
for repo in "${cands[@]}"; do
  [ -f "$repo/.web-tools.json" ] && mans+=("$repo/.web-tools.json")
done
[ "${#mans[@]}" -gt 0 ] || exit 0

# Cheap gate before paying for a Python start. Almost every session stops here.
grep -l '"sessions"' "${mans[@]}" >/dev/null 2>&1 || exit 0

STORE=$(python3 - "${mans[@]}" <<'PY' 2>/dev/null
import json, os, sys

for manifest in sys.argv[1:]:
    try:
        with open(manifest, encoding="utf-8") as fh:
            declared = json.load(fh).get("sessions")
    except Exception:
        continue
    if not isinstance(declared, str) or not declared:
        continue
    store = os.path.join(os.path.dirname(manifest), declared)
    # Only a store that carries the runner counts. A checkout can declare the
    # field on a branch that predates the tooling, and that is not a failure.
    if os.path.isfile(os.path.join(store, "tools", "on-stop.sh")):
        print(store)
        break
PY
)

[ -n "$STORE" ] || exit 0

# A checkout keeps the tools it was cloned with, so a session older than a
# repair would record without it for as long as it lives. The tools therefore run
# from a copy of main's, kept in the checkout's own git directory as
# sessions-tools/<tree id>/, and the checkout itself is never written. The copy
# is made in the background after a Stop, for the next one. Without a copy that
# knows SESSIONS_CHECKOUT, the checkout's own tools run.
TOP=$(git -C "$STORE" rev-parse --show-toplevel 2>/dev/null)
GITDIR=$(cd "$STORE" 2>/dev/null && cd "$(git rev-parse --git-common-dir 2>/dev/null)" 2>/dev/null && pwd)
if [ -z "$TOP" ] || [ -z "$GITDIR" ] || [ ! -d "$GITDIR/objects" ]; then
  delegate "$STORE"
  exit 0
fi
COPIES=$GITDIR/sessions-tools
SUB=$(git -C "$STORE" rev-parse --show-prefix 2>/dev/null)
SUB=${SUB%/}

# The copy the last refresh named, or nothing.
CURRENT=$(cat "$COPIES/current" 2>/dev/null)
if [ -n "$CURRENT" ] && grep -q SESSIONS_CHECKOUT "$COPIES/$CURRENT/$SUB/tools/on-stop.sh" 2>/dev/null; then
  export SESSIONS_CHECKOUT=$TOP
  delegate "$COPIES/$CURRENT/$SUB"
  unset SESSIONS_CHECKOUT
else
  delegate "$STORE"
fi

# Fetch main's tools at most every ten minutes (SESSIONS_TOOLS_SECS; 0 turns the
# copy off), into a bare repository of their own: one commit, and only the blobs
# the tools need, asked for in one request rather than one at a time.
refresh() {
  local every=${SESSIONS_TOOLS_SECS:-600} now last repo url tree tmp
  [ "$every" -gt 0 ] 2>/dev/null || return 0
  mkdir -p "$COPIES" || return 0
  now=$(date +%s)
  last=$(cat "$COPIES/checked" 2>/dev/null || echo 0)
  [ $((now - last)) -ge "$every" ] || return 0
  # One refresh at a time; a lock left by a killed container expires.
  [ -n "$(find "$COPIES/lock" -maxdepth 0 -mmin +10 2>/dev/null)" ] && rmdir "$COPIES/lock"
  mkdir "$COPIES/lock" 2>/dev/null || return 0
  trap 'rmdir "$COPIES/lock" 2>/dev/null' EXIT
  echo "$now" > "$COPIES/checked"
  url=$(git -C "$TOP" remote get-url origin 2>/dev/null) || return 0
  case "$url" in /*) url="file://$url" ;; esac
  repo=$COPIES/main.git
  if ! git --git-dir="$repo" fetch -q --depth=1 origin +refs/heads/main:refs/heads/main 2>/dev/null; then
    rm -rf "$repo"
    git clone -q --bare --depth=1 --filter=blob:none --single-branch --branch main "$url" "$repo" || return 0
  fi
  tree=$(git --git-dir="$repo" rev-parse -q --verify "refs/heads/main:$SUB/tools") || return 0
  if [ "$tree" != "$CURRENT" ] || [ ! -f "$COPIES/$tree/$SUB/tools/on-stop.sh" ]; then
    git --git-dir="$repo" ls-tree -r "$tree" | awk '$2 == "blob" {print $3}' | sort -u |
      git --git-dir="$repo" -c fetch.negotiationAlgorithm=noop fetch -q --no-tags \
        --no-write-fetch-head --filter=blob:none --stdin origin || return 0
    tmp=$(mktemp -d "$COPIES/new.XXXXXX") || return 0
    # The tree alone, and no lazy fetch: archiving the commit reads the root
    # .gitattributes, and fetching that one blob brought history with it for four
    # minutes (measured 2026-12-26).
    if GIT_NO_LAZY_FETCH=1 git --git-dir="$repo" archive --prefix="$SUB/tools/" "$tree" | tar -x -C "$tmp" &&
       [ -f "$tmp/$SUB/tools/on-stop.sh" ]; then
      rm -rf "${COPIES:?}/$tree"
      mv "$tmp" "$COPIES/$tree" && printf '%s\n' "$tree" > "$COPIES/current.new" &&
        mv "$COPIES/current.new" "$COPIES/current"
      # The copy this Stop ran from can still be recording and publishing, and
      # a Stop just before it can have used another, so a copy goes a day after
      # it was made, and never while it is the one this Stop ran from.
      find "$COPIES" -mindepth 1 -maxdepth 1 -type d ! -name main.git ! -name lock \
        ! -name "$tree" ! -name "${CURRENT:-$tree}" -mmin +1440 -exec rm -rf {} +
    else
      rm -rf "$tmp"
    fi
  fi
}
( refresh ) >/dev/null 2>&1 </dev/null &
exit 0
