#!/usr/bin/env python3
"""SessionStart hook, and a lookup: the owner's standing sessions by name.

web-tools-private's .web-tools.json declares them: `standing` holds the cast
and Search, and each entry of `programs` with a `session` holds a program's.
A hand-off to a new session changes that one field, so a name read here keeps
working.

With no argument it is the hook: one line at session start, resume and after a
compaction, naming each standing session with its emoji and the command that
turns a name into an id. It prints nothing where no web-tools-private checkout
is beside the project.

    standing-sessions.py <name>    print that session's id, for send_message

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


def plain(name):
    """A name as it is compared: no accents, no case."""
    split = unicodedata.normalize("NFKD", str(name or ""))
    return "".join(c for c in split if not unicodedata.combining(c)).strip().casefold()


def rows(config):
    """The declared standing sessions: [{name, label, emoji, session, group}]."""
    out = []
    for group in ("standing", "programs"):
        for r in (config.get(group) if isinstance(config, dict) else None) or []:
            if isinstance(r, dict) and r.get("name") and r.get("session"):
                out.append({"name": r["name"], "label": r.get("label") or r["name"],
                            "emoji": r.get("emoji") or "", "session": r["session"], "group": group})
    return out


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
    return " ".join(parts) + f" For the id send_message takes: python3 {script} <name>"


def main(argv):
    if argv:
        name = " ".join(argv)
        local = archive(os.environ)
        for found in (live, lambda: read(local) if local else []):
            row = find(found(), name)
            if row:
                print(row["session"])
                return 0
        print(f"standing-sessions: no standing session is named {name!r}", file=sys.stderr)
        return 2
    try:
        local = archive(os.environ)
        text = line(live(HOOK_WAIT) or read(local), os.path.abspath(__file__)) if local else ""
        if text:
            print(text)
    except Exception:  # a hook never fails into the session
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
