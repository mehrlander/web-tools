#!/usr/bin/env bash
# PreToolUse: a pull request is merged with a merge commit; a squash or rebase
# merge is refused unless the command quotes the owner's permission.
#
# WHY THIS EXISTS. A squash or rebase merge leaves main without the branch's
# commits, so git ancestry can no longer show that the branch landed and its
# history survives only while the branch or its PR does. home's
# chron/2026/08/2026-08-07-merge-methods-and-ancestry.md states the cost; the
# in-flight skill and the branch tending pass carry workarounds for it. Nothing
# in the record argued for squash, yet sessions chose it by habit: 23 of the 71
# pull request merges among main's last 200 first-parent commits on 2026-12-01.
# The owner's rule, given that day: merge commit by default, and a squash needs
# the owner's permission.
#
# WHAT IT CATCHES. A merge that names its method, since both GitHub's merge API
# and the GitHub MCP merge tool make a merge commit when none is named:
#   - a GitHub MCP merge_pull_request call, under any server name, whose
#     merge_method is squash or rebase;
#   - a Bash command that calls the merge endpoint (pulls/<n>/merge) with
#     merge_method squash or rebase, or runs `gh pr merge` with --squash,
#     --rebase, -s or -r.
# `git merge --squash` is left alone: it changes a working tree, not a pull
# request, and sessions use it to carry changes between branches.
#
# HOW PERMISSION PASSES. The session asks the owner in chat, then runs the
# merge from Bash with the owner's words in a trailing comment:
#   gh api -X PUT .../pulls/12/merge -f merge_method=squash  # Squash-approved: "<owner's words>"
# The comment must hold a quote, so the permission is on the record in the
# transcript, the way commit-consent.py asks for one. An MCP merge has no place
# for the quote, so a squash or rebase goes through Bash.
#
# WHY NOT A PERMISSION PROMPT. A hook's "ask" decision should prompt the owner,
# but in auto mode it does not: measured 2026-12-01, the hook fired, returned
# "ask", and the command ran with no prompt. So the hook refuses, and the
# permission comes from the conversation.
#
# Never touches anything it was not aimed at, and never fails a turn: any other
# shape exits 0 and says nothing.
set -uo pipefail

HOOK_PAYLOAD="$(cat)" python3 <<'PY' 2>/dev/null || exit 0
import json, os, re, sys

try:
    d = json.loads(os.environ.get("HOOK_PAYLOAD", "") or "{}")
except Exception:
    sys.exit(0)

name = str(d.get("tool_name", ""))
given = d.get("tool_input") if isinstance(d.get("tool_input"), dict) else {}
method = None

if re.fullmatch(r"mcp__.+__merge_pull_request", name):
    m = str(given.get("merge_method") or "").lower()
    if m in ("squash", "rebase"):
        method = m
elif name == "Bash":
    cmd = str(given.get("command") or "")
    if re.search(r"#\s*(Squash|Rebase)-approved:\s*[\"\u201c].{3,}[\"\u201d]", cmd, re.I):
        sys.exit(0)
    api = re.search(r"pulls/\d+/merge\b", cmd) and re.search(
        r"merge_method\W{0,3}(squash|rebase)\b", cmd)
    gh = re.search(r"\bgh\s+pr\s+merge\b[^\n;&|]*?\s(--squash|--rebase|-s|-r)\b", cmd)
    if api:
        method = api.group(1)
    elif gh:
        method = "squash" if gh.group(1) in ("--squash", "-s") else "rebase"

if not method:
    sys.exit(0)

print(json.dumps({"hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "permissionDecision": "deny",
    "permissionDecisionReason": (
        f"Refused: a {method} merge drops the branch's commits from main's history, and "
        "pull requests merge with a merge commit by default. Merge with a merge commit "
        f"(merge_method=merge, or name no method). If a {method} is really wanted, ask the "
        "owner in chat, then run the merge from Bash ending in "
        f'# {method.capitalize()}-approved: "<the owner\'s words>".'
    ),
}}))
PY
