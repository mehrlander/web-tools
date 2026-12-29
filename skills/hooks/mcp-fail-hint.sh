#!/usr/bin/env bash
# PostToolUseFailure: say what to do when an MCP tool answers -32003 "requires
# approval". The error reads as a permission the person could grant; in a cloud
# session no prompt for it can be shown, so asking or reissuing clears nothing
# (measured 2026-08-02, when tool_name and error were in the payload too).
# additionalContext is the output that reaches the model. The payload rides an
# env var because the heredoc program occupies stdin.
HOOK="${BASH_SOURCE[0]}" HOOK_PAYLOAD="$(cat)" python3 - <<'PY' 2>/dev/null || exit 0
import json, os, sys
try:
    d = json.loads(os.environ.get("HOOK_PAYLOAD", "") or "{}")
except Exception:
    sys.exit(0)
err, tool = str(d.get("error", "")), str(d.get("tool_name", ""))
if not tool.startswith("mcp__") or ("-32003" not in err and "requires approval" not in err.lower()):
    sys.exit(0)
sys.path.insert(0, os.path.dirname(os.environ["HOOK"]))
import strings_file
wording = strings_file.read("hook-strings.csv")
hint = wording("mcp_fail_hint").format(tool=tool)
print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUseFailure", "additionalContext": hint}}))
PY
