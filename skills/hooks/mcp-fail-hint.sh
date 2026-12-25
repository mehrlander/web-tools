#!/usr/bin/env bash
# PostToolUseFailure: say what to do when an MCP tool answers -32003 "requires
# approval". The error reads as a permission the person could grant; in a cloud
# session no prompt for it can be shown, so asking or reissuing clears nothing
# (measured 2026-08-02, when tool_name and error were in the payload too).
# additionalContext is the output that reaches the model. The payload rides an
# env var because the heredoc program occupies stdin.
HOOK_PAYLOAD="$(cat)" python3 - <<'PY'
import json, os, sys
try:
    d = json.loads(os.environ.get("HOOK_PAYLOAD", "") or "{}")
except Exception:
    sys.exit(0)
err, tool = str(d.get("error", "")), str(d.get("tool_name", ""))
if not tool.startswith("mcp__") or ("-32003" not in err and "requires approval" not in err.lower()):
    sys.exit(0)
hint = (f"{tool} was refused by its connector's own approval check, for which a cloud session can show no prompt. "
        "Reissuing it or asking the owner to approve it does not clear it. For GitHub, make the call with `gh api`. "
        "For another service, tell the owner which call this session cannot make.")
print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUseFailure", "additionalContext": hint}}))
PY
