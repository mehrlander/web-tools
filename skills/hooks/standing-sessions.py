#!/usr/bin/env python3
"""SessionStart hook, and a lookup: the owner's standing sessions by name.

web-tools-private's .web-tools.json declares them: `standing` holds the cast
and Search, and each entry of `programs` with a `session` holds a program's.
standing-pass.py changes that field at a hand-off, so a name read here keeps
working.

With no argument it is the hook: one line at session start, resume and after a
compaction, naming each standing session with its emoji and the command that
turns a name into an id. It prints nothing where no web-tools-private checkout
is beside the project.

In a cloud session the hook adds at most one more line, by where the session's
id stands in the declarations. A session that holds a role gets none. A session
in a role's `past` list, the earlier holders standing-pass.py records, gets
the wind-down line. Any other session gets the line that says how a session
whose title is a role's title takes that role. A script cannot read its
session's title, so that line asks the model to. The added line is printed only
from GitHub's main: a checkout made before a pass names an earlier holder.

    standing-sessions.py <name>            print that session's id, for send_message
    standing-sessions.py --title <name>    the id, then its title on a second line

A sender passes the title as session_name with the id as session_id: a session
that passed its role on is renamed, so it refuses the message.

Both read main on GitHub through `gh api`, since a checkout can hold an id from
before a hand-off, and fall back to the checkout. A name is the
entry's `name` or `label`, in any case and without its accents. Exit 2 when no
standing session has it. python/cite.py loads this file for the same rows.
"""
import importlib.util
import json
import os
import subprocess
import sys
import unicodedata

REMOTE = "repos/mehrlander/web-tools-private/contents/.web-tools.json"
HOOK_WAIT = 3    # seconds the hook gives GitHub; hooks.json stops it at 5
PASS = "standing-pass"    # the stem of the script that gives a role to a session

SENDER = (" For the id send_message takes: python3 {script} <name> (with --title before the name, "
          "the title follows on a second line). Pass the title as session_name and the id as session_id: "
          "a session that passed its role on and was renamed then refuses the message.")
TAKE = ("If this session's title (get_session, no id) is one of {titles}, run: "
        "python3 {script} take <name> --title \"<title>\"")
WIND_DOWN = ("This session held the standing role {title} until {to}; {holder} holds it now. Wind down: "
             "send that session (send_message, session_id {holder}) a brief of work in flight: open pull "
             "requests, held documents, child sessions with their ids, decisions waiting. Tell each child "
             "session the holder's id. Cancel this session's pending check-in (delete_trigger) and "
             "unsubscribe from its pull requests (unsubscribe_pr_activity). Start no new work for the role.")


def plain(name):
    """A name as it is compared: no accents, no case."""
    split = unicodedata.normalize("NFKD", str(name or ""))
    return "".join(c for c in split if not unicodedata.combining(c)).strip().casefold()


def rows(config):
    """The declared standing sessions: [{name, label, emoji, session, group,
    since, past}]. `since` is when the holder took the role, or ""; `past` the
    earlier holders, oldest first, each {session, from, to}."""
    out = []
    for group in ("standing", "programs"):
        for r in (config.get(group) if isinstance(config, dict) else None) or []:
            if isinstance(r, dict) and r.get("name") and r.get("session"):
                past = [p for p in (r.get("past") if isinstance(r.get("past"), list) else [])
                        if isinstance(p, dict) and p.get("session")]
                out.append({"name": r["name"], "label": r.get("label") or r["name"],
                            "emoji": r.get("emoji") or "", "session": r["session"], "group": group,
                            "since": str(r.get("since") or ""), "past": past})
    return out


def title(row):
    """A role's title, which its holder's session carries: emoji, space, label."""
    return f"{row['emoji']} {row['label']}".strip()


def same_title(a, b):
    """Whether two titles are the same once composed alike, with the emoji
    variation selector and the amount of spacing set aside. Case and accents count."""
    def norm(text):
        text = unicodedata.normalize("NFC", str(text or "")).replace("\ufe0f", "")
        return " ".join(text.split())
    return bool(norm(a)) and norm(a) == norm(b)


def key(session):
    """The part of a session id after its prefix (cse_ or session_), or ""."""
    session = str(session or "").strip()
    return session.split("_", 1)[1] if "_" in session else ""


def role(found, session):
    """Where a session stands in the declarations: ("holder", row) when a role
    declares it, else ("past", row, entry) for the role that most recently
    listed it as an earlier holder, else (None, None, None)."""
    mine = key(session)
    if not mine:
        return None, None, None
    for r in found:
        if key(r["session"]) == mine:
            return "holder", r, None
    was = [(str(p.get("to") or ""), i, r, p) for i, r in enumerate(found)
           for p in r["past"] if key(p["session"]) == mine]
    if was:
        _, _, r, p = max(was, key=lambda w: w[:2])
        return "past", r, p
    return None, None, None


def wind_down(row, entry):
    """The words that tell an earlier holder of a role to hand its work on."""
    return WIND_DOWN.format(title=title(row), to=str(entry.get("to") or "an unrecorded time"),
                            holder=row["session"])


def declared(environ, wait):
    """The rows check-in.py reads: the file WEB_TOOLS_PROGRAMS names where it
    is set, as session-detail-caption.py's declarations() does, else GitHub's
    main within `wait` seconds, else []. The checkout is not read: one made
    before a pass names an earlier holder, and would end a holder's check-ins."""
    override = environ.get("WEB_TOOLS_PROGRAMS")
    if override:
        try:
            with open(os.path.expanduser(override), encoding="utf-8") as fh:
                return rows(json.load(fh))
        except (OSError, ValueError):
            return []
    return live(wait)


def read(checkout):
    """The rows a web-tools-private checkout declares, or []."""
    try:
        with open(os.path.join(str(checkout), ".web-tools.json"), encoding="utf-8") as fh:
            return rows(json.load(fh))
    except (OSError, ValueError):
        return []


def live(timeout=15):
    """The rows on GitHub's main, or [] where gh cannot read them."""
    try:
        got = subprocess.run(["gh", "api", REMOTE, "-H", "Accept: application/vnd.github.raw"],
                             capture_output=True, encoding="utf-8", timeout=timeout)
        return rows(json.loads(got.stdout)) if got.returncode == 0 else []
    except (OSError, ValueError, subprocess.SubprocessError):
        return []


def find(found, name):
    """The row a name or label picks out, or None."""
    want = plain(name)
    return next((r for r in found if want in (plain(r["name"]), plain(r["label"]))), None)


def archive(environ):
    """The web-tools-private checkout, by session-detail-caption.py's search."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "session-detail-caption.py")
    spec = importlib.util.spec_from_file_location("session_detail_caption", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.archive(environ.get("CLAUDE_PROJECT_DIR") or os.getcwd())


def line(found, script):
    """The hook's line, or "" with nothing declared."""
    def names(group):
        return ", ".join(f"{r['emoji']} {r['label']}".strip() for r in found if r["group"] == group)
    parts = [f"{head}: {names(group)}." for head, group in
             (("The owner's standing sessions", "standing"), ("Program sessions", "programs")) if names(group)]
    if not parts:
        return ""
    return " ".join(parts) + SENDER.format(script=script)


def added(found, session, script):
    """The second line a cloud session gets, or "" for a holder."""
    kind, row, entry = role(found, session)
    if kind == "holder" or not key(session):
        return ""
    if kind == "past":
        return wind_down(row, entry)
    titles = ", ".join(f"\"{title(r)}\" ({r['name']})" for r in found if r["emoji"])
    # The hook prints the other script's command and does not load it; the name is
    # built from its stem so that node/build/tools-index.mjs, which reads a quoted
    # .py name beside spec_from_file_location as a load, lists no caller for it.
    taker = os.path.join(os.path.dirname(script), PASS + ".py")
    return TAKE.format(titles=titles, script=taker) if titles else ""


def main(argv):
    if argv:
        with_title = "--title" in argv
        name = " ".join(a for a in argv if a != "--title")
        local = archive(os.environ)
        for found in (live, lambda: read(local) if local else []):
            row = find(found(), name)
            if row:
                print(row["session"])
                if with_title:
                    print(title(row))
                return 0
        print(f"standing-sessions: no standing session is named {name!r}", file=sys.stderr)
        return 2
    try:
        local = archive(os.environ)
        current = live(HOOK_WAIT) if local else []
        script = os.path.abspath(__file__)
        text = line(current or read(local), script) if local else ""
        if text:
            print(text)
            # Only from GitHub's main: a checkout made before a pass names an earlier holder.
            more = added(current, os.environ.get("CLAUDE_CODE_REMOTE_SESSION_ID"), script)
            if more:
                print(more)
    except Exception:  # a hook never fails into the session
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
