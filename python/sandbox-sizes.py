#!/usr/bin/env python3
"""What has accumulated on this sandbox's disk, one row per item, with the
change since the last report.

THE WHY. A standing session lives for days in one container, and several
things in it grow with every turn or every refresh: the harness's transcript,
each checkout's history, the sessions recorder's publish clone, and whatever a
fetch cut short leaves behind in a pack directory. Only context size had a
monitor (skills/hooks/context-size-hint.py). Measured 2026-11-28 in the
Alignment standing session: two interrupted fetches of web-tools-private had
left 3.75 GiB of tmp_pack files, more than that repo's whole history, and
nothing reported them. This script reports; it deletes nothing.

THE ROWS. For each git checkout directly under the root (default /home/user,
the parent of the session's checkouts): its working tree, its .git, and the
garbage `git count-objects` finds there (tmp_pack files from a fetch that
never finished). For the checkout that holds .git/sessions-publish.git, the
recorder's publish clone, whose loose objects nothing cleans. Then the
harness's own store (~/.claude/projects, the transcripts and saved tool
outputs), the recorder's stage (/tmp/sessions-stage), everything else in
/tmp, and the disk's used total as df reports it. The sandbox's real limit is a
per-session allowance df does not show, so the total is a reading, not a
margin.

THE CHANGE COLUMN. Each run saves its sizes to ~/.claude/sandbox-sizes.json
and compares against the previous save, which survives as long as the
container does.

Usage:  sandbox-sizes.py [--root DIR] [--json] [--no-save]
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

STATE = Path.home() / ".claude" / "sandbox-sizes.json"


def du(path, exclude=None):
    """Bytes under path, by du, or None when it is absent."""
    if not os.path.exists(path):
        return None
    cmd = ["du", "-sb", str(path)]
    if exclude:
        cmd[2:2] = [f"--exclude={exclude}"]
    out = subprocess.run(cmd, capture_output=True, text=True).stdout.split()
    return int(out[0]) if out else None


def garbage(repo):
    """Bytes git count-objects calls garbage in repo, or 0."""
    out = subprocess.run(["git", "-C", str(repo), "count-objects", "-v"],
                         capture_output=True, text=True).stdout
    for line in out.splitlines():
        if line.startswith("size-garbage:"):
            return int(line.split()[1]) * 1024
    return 0


def rows(root):
    """(item, bytes, note) for everything measured."""
    found = []
    for repo in sorted(p for p in Path(root).iterdir() if (p / ".git").exists()):
        found.append((f"{repo.name}: working tree", du(repo, ".git"), ""))
        if (repo / ".git").is_dir():
            found.append((f"{repo.name}: .git", du(repo / ".git"), "history store"))
            junk = garbage(repo)
            if junk:
                found.append((f"{repo.name}: garbage", junk, "tmp_pack from an unfinished fetch; safe to delete when no fetch is running"))
            pub = repo / ".git" / "sessions-publish.git"
            if pub.is_dir():
                found.append((f"{repo.name}: recorder publish clone", du(pub), "loose objects, never cleaned"))
    found.append(("harness store (~/.claude/projects)", du(Path.home() / ".claude" / "projects"), "transcripts, tool outputs"))
    found.append(("recorder stage (/tmp/sessions-stage)", du("/tmp/sessions-stage"), ""))
    tmp = du("/tmp") or 0
    stage = du("/tmp/sessions-stage") or 0
    found.append(("rest of /tmp", tmp - stage, "logs, caches, scratchpad"))
    found.append(("disk used (df /)", shutil.disk_usage("/").used, "allowance not shown"))
    return found


def human(n):
    if n is None:
        return "absent"
    sign = "-" if n < 0 else ""
    n = abs(n)
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024 or unit == "GB":
            return f"{sign}{n:.0f} {unit}" if unit == "B" else f"{sign}{n:.1f} {unit}"
        n /= 1024


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--root", default="/home/user")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--no-save", action="store_true")
    args = ap.parse_args()

    now = rows(args.root)
    try:
        before = json.loads(STATE.read_text())
    except Exception:
        before = {}
    then = before.get("sizes", {})

    if args.json:
        print(json.dumps([{"item": i, "bytes": b, "since": (b - then[i]) if b is not None and i in then else None, "note": n}
                          for i, b, n in now], indent=1))
    else:
        if before.get("at"):
            print(f"Change since {before['at']}.\n")
        print("| Item | Size | Change | Note |\n| --- | --- | --- | --- |")
        for item, b, note in now:
            delta = human(b - then[item]) if b is not None and item in then else ""
            print(f"| {item} | {human(b)} | {delta} | {note} |")

    if not args.no_save:
        STATE.parent.mkdir(parents=True, exist_ok=True)
        STATE.write_text(json.dumps({"at": time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime()),
                                     "sizes": {i: b for i, b, _ in now if b is not None}}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
