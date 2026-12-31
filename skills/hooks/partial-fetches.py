#!/usr/bin/env python3
"""SessionStart (startup, resume), cloud containers only: delete the partial
downloads that interrupted git fetches left behind.

WHY. git writes an incoming pack to objects/pack/tmp_pack_* and renames it when
the transfer finishes. A fetch cut off partway leaves the file, and git removes
it only in a gc, which a short-lived checkout seldom reaches. On 2026-12-27 one
five-day-old container held 14 of them, 12.5 GB of web-tools-private's 32 GB
.git, with 11 GB of disk left. python/sandbox-sizes.py reports the files.

WHAT IT DELETES. In the project root, its children and its siblings, each that
is a git checkout: regular files named tmp_pack_* directly in the repository's
objects/pack, last modified more than an hour ago. Nothing else, and no symlink
is followed to reach one. Linked worktrees share their repository's objects, so
each object directory is read once.

WHEN. Only while no process in BUSY is running, read from /proc. Other hooks
start a background fetch at session start, so with something to delete it waits
up to WAIT seconds for them, then leaves the files for the next start. A process
list it cannot read deletes nothing.

It prints one line when it deleted something and nothing otherwise, and exits 0
on any failure, so it never blocks a session start. PARTIAL_FETCH_PROC and
PARTIAL_FETCH_WAIT replace /proc and WAIT, for the tests.
"""
import importlib.util
import json
import os
from pathlib import Path
import stat
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
AGE = 3600
WAIT = 8
BUSY = {"fetch", "pull", "clone", "index-pack", "unpack-objects", "repack", "gc"}


def load(file):
    spec = importlib.util.spec_from_file_location(file.replace("-", "_"), os.path.join(HERE, file + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def pack_dirs(root):
    """The objects/pack directory of each checkout in the workspace, once each."""
    candidates = load("pr-conflict-hint").candidates
    git_dirs = load("session-detail-caption").git_dirs
    found = {}
    for repo in candidates(root):
        # candidates() resolves links, so a linked folder can name a checkout elsewhere.
        if repo != root and repo.parent not in (root, root.parent) or not (repo / ".git").exists():
            continue
        try:
            objects = Path(git_dirs(str(repo))[1]) / "objects"
        except (OSError, ValueError):
            continue
        pack = objects / "pack"
        if pack.is_dir() and not pack.is_symlink() and not objects.is_symlink():
            found[pack.resolve()] = None
    return list(found)


def partials(packs):
    """(path, bytes) for each partial download over AGE seconds old."""
    found = []
    for pack in packs:
        try:
            entries = list(os.scandir(pack))
        except OSError:
            continue
        for entry in entries:
            if not entry.name.startswith("tmp_pack_"):
                continue
            try:
                st = entry.stat(follow_symlinks=False)
            except OSError:
                continue
            if stat.S_ISREG(st.st_mode) and time.time() - st.st_mtime > AGE:
                found.append((entry.path, st.st_size))
    return found


def git_busy(proc):
    """Whether a git process in BUSY is running. Any word of a git command line
    counts, so an option before the subcommand cannot hide it. True when the
    list names no process at all."""
    seen = False
    for pid in os.listdir(proc):
        if not pid.isdigit():
            continue
        try:
            words = Path(proc, pid, "cmdline").read_bytes().decode("utf-8", "replace").split("\0")
        except (FileNotFoundError, ProcessLookupError):
            continue   # it ended while the list was read
        seen = True
        name = os.path.basename(words[0])
        if name == "git" and BUSY.intersection(words[1:]) or name.startswith("git-") and name[4:] in BUSY:
            return True
    return not seen


def main():
    if os.environ.get("CLAUDE_CODE_REMOTE") != "true":
        return
    try:
        payload = json.load(sys.stdin)
    except ValueError:
        payload = {}
    cwd = payload.get("cwd") if isinstance(payload, dict) else None
    root = Path(os.environ.get("CLAUDE_PROJECT_DIR") or cwd or os.getcwd()).resolve()
    packs = pack_dirs(root)
    if not partials(packs):
        return
    proc = os.environ.get("PARTIAL_FETCH_PROC") or "/proc"
    until = time.monotonic() + float(os.environ.get("PARTIAL_FETCH_WAIT") or WAIT)
    while git_busy(proc):
        if time.monotonic() >= until:
            return
        time.sleep(0.5)
    count = freed = 0
    for path, size in partials(packs):
        try:
            os.unlink(path)
        except OSError:
            continue
        count += 1
        freed += size
    if count:
        gb = freed / 1024 ** 3
        print(f"Deleted {count} partial download{'' if count == 1 else 's'} left by interrupted git fetches, "
              f"freeing {f'{gb:.1f}' if gb >= 0.05 else 'under 0.1'} GB.")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        import hook_log
        hook_log.note("partial-fetches", e)
    sys.exit(0)
