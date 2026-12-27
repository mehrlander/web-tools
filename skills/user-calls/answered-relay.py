#!/usr/bin/env python3
"""answered-relay.py: the hourly user-call relay. It tells each session that
filed a user call what happened to the call since the last run, by a message
the scheduled task's session sends.

    answered-relay.py plan [--json] [--since T] [--now T] [--store ROOT]
                                    what to send: one message per session to tell
    answered-relay.py advance UNTIL [--store ROOT]
                                    record UNTIL as the next run's --since
    answered-relay.py prompt        the prompt the scheduled task stores

THE EVENTS are `user-call.py answered --since T --json` (beside this script):
an owner's answer, a close by anyone but the filer, and a note on the call by
anyone but the filer. A row goes to the session that filed the call (the
row's `session`, a short id) and, where the call's inquiry record names a
`lead:` session other than the filer, to that lead too.

A RECIPIENT is a full session id, which send_message takes. A short id is
resolved through the session archive in ROOT: sessions/<yyyy>/<mm>/*-<short>.json,
whose `agent_session` is the session's claude.ai/code link. A short id that
resolves to no link is listed under `unresolved`, with its rows, and is not
messaged. An event the recipient made itself is not sent to it: `answered`
drops one signed with the filer's short id, and `plan` lists under `own` one
signed with its full id.

THE WINDOW. `plan` reads the events after `since` and up to `until`, the time
it ran. `since` is --since, else the `since` that state/answered-relay.json in
ROOT holds, else two hours before `until`. `advance` writes `until` there, once
the messages are sent, so a run that stops before sending repeats its window.

ROOT is the web-tools-private checkout: --store, else WEB_TOOLS_PRIVATE, else a
web-tools-private folder beside or under the git checkout this runs in.

The schedule is not here. The scheduled task on the Claude account carries it,
and web-tools-private's data/design/scheduled-tasks.csv copies it as a
`cloud-session` row. Starting, stopping or rescheduling that task is the
owner's decision.
"""
import argparse
import glob
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
STATE = Path("state") / "answered-relay.json"
FIRST_WINDOW = timedelta(hours=2)
NOTE_CHARS = 400
SESSION = re.compile(r"\b(session_[A-Za-z0-9]+)\b")
WHAT = {"answer": "answered", "close": "closed", "note": "noted"}

PROMPT = """You are the hourly user-call relay, the scheduled task answered-relay. This turn is automatic: no person wrote it.

Work in the web-tools checkout, with web-tools-private beside it.
1. Run `python3 skills/user-calls/answered-relay.py plan --json`.
2. For each entry under `messages`, call send_message once with its `session_id` and exactly its `text`. A refused send is noted and the run goes on.
3. Run `python3 skills/user-calls/answered-relay.py advance <until>` with the plan's `until`. Commit web-tools-private's state/answered-relay.json to its main with the message "answered-relay: advance to <until>" and push; after a rejected push, fetch, rebase and push once more.
4. Reply with one line: how many messages were sent, how many were refused, and the short ids under `unresolved`.

Send nothing else, open no pull request, and change no other file."""


def utc(text):
    """An ISO time as an aware UTC datetime; a time with no zone is read as UTC."""
    at = datetime.fromisoformat(str(text).replace("Z", "+00:00"))
    return (at if at.tzinfo else at.replace(tzinfo=timezone.utc)).astimezone(timezone.utc)


def iso(at):
    return at.strftime("%Y-%m-%dT%H:%M:%SZ")


def store_root(given=None, environ=os.environ):
    """The web-tools-private checkout, or None."""
    for cand in (given, environ.get("WEB_TOOLS_PRIVATE")):
        if cand:
            return Path(cand)
    r = subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True)
    top = Path(r.stdout.strip()) if r.returncode == 0 else Path.cwd()
    for cand in (top.parent / "web-tools-private", top / "web-tools-private", top):
        if (cand / "user-calls").is_dir():
            return cand
    return None


def since_of(root, until, given=None):
    if given:
        return utc(given)
    try:
        return utc(json.loads((root / STATE).read_text(encoding="utf-8"))["since"])
    except (OSError, ValueError, KeyError, TypeError):
        return until - FIRST_WINDOW


def answered(root, since):
    """The rows `user-call.py answered` prints as JSON for events after `since`."""
    done = subprocess.run([sys.executable, str(HERE / "user-call.py"), "answered", "--since", iso(since),
                           "--json", "--store", str(root / "user-calls")],
                          capture_output=True, text=True, encoding="utf-8")
    if done.returncode != 0:
        raise SystemExit(f"answered-relay: user-call.py answered failed: {done.stderr.strip()}")
    return json.loads(done.stdout).get("rows") or []


def resolve(root, short):
    """The full session id of a short id, from the session archive, or None."""
    short = str(short or "")
    found = SESSION.search(short)
    if found:
        return found.group(1)
    if not re.fullmatch(r"[0-9a-f]{6,}", short):
        return None
    for path in sorted(glob.glob(str(root / "sessions" / "*" / "*" / f"*-{short}.json")), reverse=True):
        try:
            link = json.loads(Path(path).read_text(encoding="utf-8")).get("agent_session")
        except (OSError, ValueError, AttributeError):
            continue
        found = SESSION.search(str(link or ""))
        if found:
            return found.group(1)
    return None


def shorten(text, n):
    text = " ".join(str(text or "").split())
    return text if len(text) <= n else text[:n].rsplit(" ", 1)[0].rstrip(",;:") + "…"


def row_line(r):
    """One event as a line of a message."""
    what = WHAT.get(r.get("kind"), r.get("kind"))
    if r.get("kind") == "answer" and r.get("final") is False:
        what = "sent back with notes, an edit left open"
    answer = f" “{r['answer']}”" if r.get("answer") else ""
    then = f", then {r['then']}" if r.get("then") else ""
    by = f" by {r['by']}" if r.get("by") else ""
    note = f" Note: {shorten(r.get('note'), NOTE_CHARS)}" if r.get("note") else ""
    record = f" Inquiry: {r['inquiry_record']}." if r.get("inquiry_record") else ""
    return (f"- {r['id']}: “{r.get('question', '')}” {what}{answer}{then}{by} at {r.get('at', '')}."
            f"{note}{record} Page: {r.get('page', '')}")


def text_for(rows, since):
    return "\n".join([
        f"⚖️ User calls of yours moved since {iso(since)} (the hourly answered-relay). "
        "Take the step each one leaves you: apply the answer, log it in the inquiry record "
        "with a Next:, or close what is done.",
        *[row_line(r) for r in rows]])


def plan(root, until, since):
    rows = [r for r in answered(root, since) if not r.get("at") or utc(r["at"]) <= until]
    to = {}         # full session id -> {"shorts": set, "rows": [...]}
    unresolved, own = {}, set()
    for r in rows:
        names = [r.get("session")]
        if r.get("lead") and not str(r.get("lead")).startswith(str(r.get("session"))):
            names.append(r.get("lead"))
        for name in names:
            full = resolve(root, name)
            if not full:
                unresolved.setdefault(str(name), []).append(r["id"])
                continue
            if full in str(r.get("by") or ""):
                own.add(r["id"])
                continue
            box = to.setdefault(full, {"short": str(name), "rows": []})
            if r not in box["rows"]:
                box["rows"].append(r)
    messages = [{"session_id": sid, "short": box["short"], "calls": [r["id"] for r in box["rows"]],
                 "text": text_for(box["rows"], since)} for sid, box in sorted(to.items())]
    return {"since": iso(since), "until": iso(until), "events": len(rows), "own": sorted(own), "messages": messages,
            "unresolved": [{"short": k, "calls": v} for k, v in sorted(unresolved.items())]}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("plan")
    p.add_argument("--json", action="store_true")
    p.add_argument("--since")
    p.add_argument("--now")
    p.add_argument("--store")
    a = sub.add_parser("advance")
    a.add_argument("until")
    a.add_argument("--store")
    sub.add_parser("prompt")
    args = ap.parse_args(argv)
    if args.cmd == "prompt":
        print(PROMPT)
        return
    root = store_root(args.store)
    if root is None:
        raise SystemExit("answered-relay: no web-tools-private checkout found; pass --store")
    if args.cmd == "advance":
        path = root / STATE
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"since": iso(utc(args.until))}, indent=1) + "\n", encoding="utf-8")
        print(f"answered-relay: next run reads from {iso(utc(args.until))}")
        return
    until = utc(args.now) if args.now else datetime.now(timezone.utc).replace(microsecond=0)
    out = plan(root, until, since_of(root, until, args.since))
    if args.json:
        print(json.dumps(out, indent=1, ensure_ascii=False))
        return
    print(f"{out['events']} events from {out['since']} to {out['until']}")
    for m in out["messages"]:
        print(f"\nto {m['session_id']} ({m['short']}):\n{m['text']}")
    for u in out["unresolved"]:
        print(f"\nunresolved {u['short']}: {', '.join(u['calls'])}")


if __name__ == "__main__":
    main()
