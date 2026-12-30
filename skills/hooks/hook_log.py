#!/usr/bin/env python3
"""Where a hook that failed leaves a trace.

A hook must never stop a session, so each ends in a catch of every error, and
one could fail for weeks unseen. That catch calls note(), which adds one line to
a file in the temp folder: when, which hook, the kind of error and the line it
came from. The error's own words are left out, since they can hold a path or a
private file's text. environment-report.sh says at a session's start how many
the last day held.

    python3 hook_log.py             the failures kept, oldest first
    python3 hook_log.py --summary   one line on the last day's, or nothing
"""
import json
import os
import sys
import tempfile
import time
import traceback

KEEP = 200
DAY = 86400
PATH = os.path.join(tempfile.gettempdir(), "web-tools-hook-failures.jsonl")
OURS = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def kept():
    try:
        with open(PATH, encoding="utf-8") as fh:
            return [json.loads(line) for line in fh.read().split("\n") if line]
    except (OSError, ValueError):
        return []


def note(hook, error):
    """Keep that `hook` failed with `error`. Never raises."""
    try:
        frames = [f for f in traceback.extract_tb(error.__traceback__) if os.path.abspath(f.filename).startswith(OURS)]
        row = {"at": int(time.time()), "hook": hook, "kind": type(error).__name__,
               "line": f"{os.path.basename(frames[-1].filename)}:{frames[-1].lineno}" if frames else ""}
        with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=os.path.dirname(PATH), delete=False) as fh:
            fh.write("".join(json.dumps(r) + "\n" for r in [*kept(), row][-KEEP:]))
        os.replace(fh.name, PATH)
    except Exception:
        pass


def main(argv):
    rows = kept()
    if "--summary" not in argv:
        for r in rows:
            print(f"{time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime(r['at']))}  {r['hook']}  {r['kind']}  {r['line']}")
        return
    rows = [r for r in rows if time.time() - r["at"] < DAY]
    if rows:
        named = ", ".join(dict.fromkeys(f"{r['hook']} ({r['kind']} at {r['line']})" for r in rows))
        print(f"{len(rows)} hook failure{'' if len(rows) == 1 else 's'} in the last day, each of which went on without its "
              f"output: {named}. List: python3 {os.path.abspath(__file__)}")


if __name__ == "__main__":
    main(sys.argv[1:])
