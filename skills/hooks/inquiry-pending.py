#!/usr/bin/env python3
"""SessionStart hook: name the draft inquiry records this session leads.

An inquiry's opener may leave its record at `status: draft` with `lead:` set
to the session it briefs; the lead sets `status: open` when it takes the
record up (skills/inquiries/SKILL.md). The brief travels as a cross-session
message, which nothing records as read. So at each start and resume this
prints one line per draft record whose `lead:` is the current session, and a
brief that went unread is named at the lead's next start.

The session id comes from CLAUDE_CODE_REMOTE_SESSION_ID (`cse_<id>`), the
variable session-activity.py and session-detail-caption.py read; a record's
`lead:` holds the same id as `session_<id>`. The hook payload's `session_id`
is the local transcript id and never matches a lead. Outside a cloud session
the variable is unset and the hook is silent.

The records are read from each web-tools checkout found at the project root or
directly under it (a folder holding tracker/inquiries/ and
skills/inquiries/inquiry_check.py), in the working tree as checked out. The
parsing is inquiry_check.py's own, imported from beside this hook, so the
hook and `inquiry_check.py pending` print the same records.

Never fails into the session: every path exits 0, and it prints nothing when
there is nothing to name.
"""
import importlib.util
import os
import sys
from datetime import date
from pathlib import Path


def checkouts(root):
    """Checkouts holding tracker/inquiries/ at root, one level under it, or sibling web-tools-private."""
    out = []
    cands = [root] + (sorted(p for p in root.iterdir() if p.is_dir()) if root.is_dir() else [])
    parent = root.resolve().parent
    cands += [
        parent / "web-tools-private" / "main",
        parent / "web-tools-private-main",
        parent / "web-tools-private",
    ]
    for c in cands:
        if (c / "tracker" / "inquiries").is_dir():
            out.append(c.resolve())
    return list(dict.fromkeys(out))


def checker():
    path = Path(__file__).resolve().parent.parent / "inquiries" / "inquiry_check.py"
    spec = importlib.util.spec_from_file_location("inquiry_check", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


# The record's inquiry page, which shows where it stands and who holds its next step.
PAGE = "https://mehrlander.github.io/web-tools/pages/inquiry.html#id="


def lines(environ, today=None):
    remote = (environ.get("CLAUDE_CODE_REMOTE_SESSION_ID") or "").strip()
    if not remote.startswith("cse_"):
        return []
    root = Path(environ.get("CLAUDE_PROJECT_DIR") or os.getcwd())
    found = checkouts(root)
    if not found:
        return []
    ic = checker()
    today = today or date.today()
    out = []
    for repo in found:
        for row in ic.drafts(ic.records(repo), today, lead=remote):
            out.append(f"Draft inquiry you lead, not yet taken up: tracker/inquiries/{row['id']}.md, "
                       f"\"{row['title']}\" ({ic.age_text(row)}). Take it up and set status: open, "
                       f"per the inquiries skill. Page: {PAGE}{row['id']}")
    return list(dict.fromkeys(out))


def main():
    try:
        sys.stdin.read()
    except OSError:
        pass
    try:
        today = date.fromisoformat(os.environ["INQUIRY_PENDING_TODAY"]) if os.environ.get("INQUIRY_PENDING_TODAY") else None
        for line in lines(os.environ, today):
            print(line)
    except Exception:
        pass


if __name__ == "__main__":
    main()
