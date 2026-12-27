#!/usr/bin/env bash
# PostToolUse: a workstream PR has just been created, so prompt the session to
# subscribe to it while the number is in hand.
#
# Why a hook rather than a line in CLAUDE.md: a convention competes with
# everything else in context and weakens as a session grows, while this fires at
# the instant of creation carrying the number. Why a hook rather than something
# that just does it: hooks run shell commands and subscribe_pr_activity is an
# MCP tool with no command-line equivalent, so nothing here can call it.
# Detection is machinery; the call is always the model. Say "reliable", never
# "automatic", because a reader who believes subscription is guaranteed stops
# checking that it happened.
#
# It lives in the plugin rather than a repo's .claude/settings.json because a
# session can open with the repo one level below its project root, and Claude
# Code then reads project settings from a path that does not exist and registers
# none of the repo's hooks. See docs/environment/extending.md. The plugin
# registers at user scope and runs from any root.
#
# The gap worth knowing: this matcher is the MCP tool, so a PR the PLATFORM
# creates automatically does not fire it.
#
# Shape copied from mcp-fail-hint.sh, including the env-var payload: a
# `python3 - <<HEREDOC` occupies stdin with the program text, so hook JSON piped
# to this script would be lost.
HOOK="${BASH_SOURCE[0]}" HOOK_PAYLOAD="$(cat)" python3 - <<'PY' 2>/dev/null || exit 0
import json, os, re, sys

try:
    d = json.loads(os.environ.get("HOOK_PAYLOAD", "") or "{}")
except Exception:
    sys.exit(0)

if not re.fullmatch(r"mcp__.+__create_pull_request", str(d.get("tool_name", ""))):
    sys.exit(0)

# The PR URL is the one field worth having and the payload shape is not
# guaranteed, so search the whole response rather than trusting a key path.
blob = json.dumps(d.get("tool_response", d.get("tool_result", d)))
m = re.search(r"https://github\.com/([^/\"]+)/([^/\"]+)/pull/(\d+)", blob)
if not m:
    sys.exit(0)
owner, repo, number = m.groups()

sys.path.insert(0, os.path.dirname(os.environ["HOOK"]))
import hook_strings
wording = hook_strings.read("hook-strings.csv")
print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext":
    wording("pr_subscribe_hint").format(owner=owner, repo=repo, number=number)}}))
PY
