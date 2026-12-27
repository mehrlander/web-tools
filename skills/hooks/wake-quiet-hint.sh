#!/usr/bin/env bash
# PostToolUse on ReadNotifications: says whether the PR events just read call for
# a reply. CONVERSATION.md's no-reply rule arrives once at start; the harness's own
# PR guidance arrives beside every event. This puts the rule at the same moment.
# Prose, not enforcement. Evidence: 205 of 250 surplus closing states in the week
# to 2026-09-28 followed a PR event (web-tools-private search.py --surplus).
#
# Unknown kinds (comments, reviews) count as work, never as echoes. Silent and
# exit 0 on any other tool or an unparseable payload.
#
# A batch can also hold an idle prod, the message idle-prod.py has a session send
# itself. That hook runs after the same read and says how the turn goes: one of
# its instructions ends the turn with no text, two ask for one line it
# supplies, and one asks for a recap. Left as they were, the two hooks could
# contradict each other over such a batch: this one telling a turn to end
# silent that the other tells to write a recap, or the other ending a turn in
# which this one found work. So with an idle prod in the batch this hook leaves
# the turn's ending to that one, and says that work and a report these events
# call for still stand. A batch with no PR event in it gets nothing from this
# hook, as before.
HOOK="${BASH_SOURCE[0]}" HOOK_PAYLOAD="$(cat)" python3 - <<'PY' 2>/dev/null || exit 0
import json, os, re, sys

try:
    d = json.loads(os.environ.get("HOOK_PAYLOAD", "") or "{}")
except Exception:
    sys.exit(0)

if d.get("tool_name") != "ReadNotifications":
    sys.exit(0)

# The response shape is not guaranteed, so gather every string in it rather
# than trusting a key path. The event markup lives inside one of them.
def strings(v):
    if isinstance(v, str):
        yield v
    elif isinstance(v, dict):
        for x in v.values():
            yield from strings(x)
    elif isinstance(v, list):
        for x in v:
            yield from strings(x)

text = "\n".join(strings(d.get("tool_response", d.get("tool_result"))))
kinds = re.findall(r'<event source="github" kind="([^"]+)"', text)
if not kinds:
    sys.exit(0)

# What each quiet kind usually is, from the 2026-09 records.
QUIET = {
    "check_suite.completed": "a green CI rollup",
    "subscription.created": "a subscription confirmation",
    "pull_request.ready_for_review": "a ready-for-review marker",
    "pull_request.closed": "a merge or close",
}
sys.path.insert(0, os.path.dirname(os.environ["HOOK"]))
import hook_strings
wording = hook_strings.read("wake-quiet-hint-strings.csv")
WORK = {"check_run.completed": wording("work_check")}

tally = {}
for k in kinds:
    tally[k] = tally.get(k, 0) + 1
seen = ", ".join(f"{k} x{n}" if n > 1 else k for k, n in tally.items())
work = [k for k in tally if k not in QUIET]
# idle-prod.py's mark, or its old name, at the start of a line as that hook
# reads it.
idle_prod = re.search("^[ \\t]*\u23f1\ufe0f? (?:idle-prod|check-in) ", text, re.M)

if work:
    named = ", ".join(WORK.get(k, k) for k in work)
    msg = wording("work").format(seen=seen, named=named)
    if idle_prod:
        msg += " " + wording("work_idle_prod")
elif idle_prod:
    msg = wording("quiet_idle_prod").format(seen=seen)
else:
    msg = wording("quiet").format(seen=seen)

print(json.dumps({"hookSpecificOutput": {
    "hookEventName": "PostToolUse",
    "additionalContext": msg,
}}))
PY
