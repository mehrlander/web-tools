#!/usr/bin/env bash
# PreToolUse: refuse WrapUp in every session the plugin reaches.
#
# WrapUp fills a next-step box under the closing message, with buttons whose
# labels are sent back as the user's next message, and its result asks for
# the question to be restated at the end of the reply. The owner's rule is
# that a reply closes on one closing state (docs/CONVERSATION.md) and that a
# question is asked in prose, so the box duplicates the closing state.
# Same channel as ask-question-guard.sh, for the same reason: a plugin cannot
# ship permissions.deny. The project settings deny in web-tools stays as a
# backstop.
#
# Denies nothing else: the tool name is re-checked, and any other payload exits
# 0 silently.
set -uo pipefail

HOOK_PAYLOAD="$(cat)" python3 <<'PY' 2>/dev/null || exit 0
import json, os, sys

try:
    d = json.loads(os.environ.get("HOOK_PAYLOAD", "") or "{}")
except Exception:
    sys.exit(0)

if d.get("tool_name") != "WrapUp":
    sys.exit(0)

print(json.dumps({"hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "permissionDecision": "deny",
    "permissionDecisionReason": (
        "WrapUp is refused in this estate. Close the reply with its closing state "
        "instead, as docs/CONVERSATION.md says, and ask any question in prose. "
        "Do not retry this call."
    ),
}}))
PY
