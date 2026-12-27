#!/usr/bin/env python3
"""SessionStart hook: name the inquiry records waiting on this session.

An inquiry's opener may leave its record at `status: draft` for the standing
session of the record's `program:` (that program's `session` in
`.web-tools.json`), which sets `status: open` when it takes the record up
(skills/inquiries/SKILL.md). So at each start and resume this prints one line
per draft record whose program's standing session is the current session.

It also prints one line per open record whose current `Next:` names this
session: by its id, or as "the <Program> standing session" for the program
whose `.web-tools.json` declaration names this session. Each line carries the record's Goal and the
Next text, so the session receives the aim and its latitude along with the
step. Standing sessions run for days and rarely start or resume, so the hook
also runs after a compaction (inquiries/inquiry-throughput-gxwl5k.md,
question 1). At most MAX lines print, then a "+N more" line.

The session id comes from CLAUDE_CODE_REMOTE_SESSION_ID (`cse_<id>`), the
variable session-activity.py and session-detail-caption.py read; a program's
`session` holds the same id as `session_<id>`. The hook payload's `session_id`
is the local transcript id and never matches one. Outside a cloud session
the variable is unset and the hook is silent.

The records are read from inquiry stores at the project root, directly under
it, or in the private sibling checkout, accepting container main and task
layouts as well as legacy siblings. Each store is read at its origin/main,
fetched first, and in the working tree only where that cannot be read: a
long-lived session's checkout is often days behind. The reading and parsing are
inquiry_check.py's own (main_records), imported from beside this hook, so the
hook and `inquiry_check.py pending --main` print the same records.

Never fails into the session: every path exits 0, and it prints nothing when
there is nothing to name.
"""
import importlib.util
import os
import sys
import time
from datetime import date
from pathlib import Path

MAX = 6
GOAL_CHARS = 240
NEXT_CHARS = 400


def checkouts(root):
    return checker().tracker_checkouts(root)


def checker():
    path = Path(__file__).resolve().parent.parent / "inquiries" / "inquiry_check.py"
    spec = importlib.util.spec_from_file_location("inquiry_check", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def page(rid):
    """The record's inquiry page, which shows where it stands and who holds its
    next step: the `inquiry` row of skills/default/cite-kinds.csv."""
    return cite_kinds().url("inquiry", id=rid)


_CITE = []


def cite_kinds():
    """The plugin's citation module, loaded once."""
    if not _CITE:
        path = Path(__file__).resolve().parent.parent / "default" / "cite_kinds.py"
        spec = importlib.util.spec_from_file_location("cite_kinds", path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        _CITE.append(mod)
    return _CITE[0]


def lines(environ, today=None):
    remote = (environ.get("CLAUDE_CODE_REMOTE_SESSION_ID") or "").strip()
    if not remote.startswith("cse_"):
        return []
    root = Path(environ.get("CLAUDE_PROJECT_DIR") or os.getcwd())
    ic = checker()
    found = ic.tracker_checkouts(root)
    if not found:
        return []
    today = today or date.today()
    out, deadline = [], time.monotonic() + ic.MAIN_WAIT
    for repo in found:
        where = ic.inquiry_dir(repo).relative_to(repo).as_posix()
        rows = ic.pending(ic.main_records(repo, deadline), today, remote, ic.programs(environ, repo))
        for row in rows["drafts"]:
            out.append(f"Draft inquiry your program keeps, not yet taken up: {where}/{row['id']}.md, "
                       f"\"{row['title']}\" ({ic.age_text(row)}). Take it up and set status: open, "
                       f"per the inquiries skill. Page: {page(row['id'])}")
        for row in rows["next"]:
            out.append(f"Inquiry step naming you: {where}/{row['id']}.md, \"{row['title']}\". "
                       f"Goal: {ic.shorten(row['goal'], GOAL_CHARS)} "
                       f"Next: {ic.shorten(row['next'], NEXT_CHARS)} "
                       f"Take the step, or a better one toward the Goal. Page: {page(row['id'])}")
    out = list(dict.fromkeys(out))
    if len(out) > MAX:
        more = len(out) - (MAX - 1)
        out = out[:MAX - 1] + [f"+{more} more; `inquiry_check.py pending {remote} --main` lists them all."]
    return out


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
