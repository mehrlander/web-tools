#!/usr/bin/env bash
# PreToolUse: refuse AskUserQuestion in every session the plugin reaches.
#
# The owner's rule is a question asked in prose, not a menu. A plugin cannot
# ship permissions.deny (its settings.json honors only `agent` and
# `subagentStatusLine`), and project settings are not read when a session's
# root sits above the checkouts, so a hook is the one channel that reaches
# every session.
#
# Not verified: whether PreToolUse fires for AskUserQuestion. The project
# settings deny in home and web-tools stays as a backstop.
#
# Denies nothing else: the tool name is re-checked, and any other payload exits
# 0 silently.
set -uo pipefail

HOOK="${BASH_SOURCE[0]}" HOOK_PAYLOAD="$(cat)" python3 <<'PY' 2>/dev/null || exit 0
import json, os, sys

try:
    d = json.loads(os.environ.get("HOOK_PAYLOAD", "") or "{}")
except Exception:
    sys.exit(0)

if d.get("tool_name") != "AskUserQuestion":
    sys.exit(0)

sys.path.insert(0, os.path.dirname(os.environ["HOOK"]))
import hook_strings
wording = hook_strings.read("hook-strings.csv")
print(json.dumps({"hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "permissionDecision": "deny",
    "permissionDecisionReason": wording("ask_question_guard"),
}}))
PY
