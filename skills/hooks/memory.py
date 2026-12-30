#!/usr/bin/env python3
"""A standing session's memory: memory.json in web-tools-private, beside the
role page or the charter. It holds three short lists, insights, owner and
mistakes, whose items have the fields the estate's lists use: id, text, seen (the
dates it came up).

    memory.py show [--role <name>]                       print it as plain lines
    memory.py add <list> "<text>" [--seen <date>...]     add an entry; today is the default date
    memory.py change <id> [--text "<text>"] [--seen <date>...]   reword it, or add a date
    memory.py drop <id>                                  remove an entry

--role is another role's name; without it, the role this session holds. The
script edits the web-tools-private checkout and leaves the commit to the session.
It refuses an entry that would take the memory past LIMIT characters as printed.
standing-context.py prints the same lines after a compaction.
"""
import argparse
import json
import os
import re
import secrets
import sys
from datetime import datetime, timezone
from pathlib import Path

import strings_file

HERE = os.path.dirname(os.path.abspath(__file__))
LISTS = {"insights": "Insights", "owner": "The owner", "mistakes": "Mistakes to avoid"}
LIMIT = 3000
wording = strings_file.read("hook-strings.csv")


def fail(why):
    sys.exit("memory.py: " + why)


def entries(memory):
    """The lists as plain lines."""
    out = []
    for key, title in LISTS.items():
        rows = [f"- {e['text']}" + (f" ({', '.join(e['seen'])})" if e.get("seen") else "") + f" [{e['id']}]" for e in memory.get(key, [])]
        out += [f"## {title}", "", *rows, ""] if rows else []
    return "\n".join(out)


def text(raw):
    """What a session is shown of a memory.json: how it is kept, then the lists."""
    memory = json.loads(raw)
    return wording("memory").format(script=os.path.join(HERE, "memory.py"), limit=f"{LIMIT:,}") + "\n\n" + (entries(memory) or "No entries yet.\n")


def store(given):
    here = Path.cwd().resolve()
    for d in ([Path(given)] if given else [here, *here.parents, *(p / "web-tools-private" for p in (here, *here.parents))]):
        if (d / "personas").is_dir() and (d / ".web-tools.json").is_file():
            return d
    fail("found no web-tools-private checkout; pass --root")


def find(root, role):
    """The memory.json that a role's entry in .web-tools.json lists."""
    manifest = json.loads((root / ".web-tools.json").read_text(encoding="utf-8"))
    bare = lambda s: re.sub(r"^(?:session|cse)_", "", s or "")
    mine = bare(os.environ.get("CLAUDE_CODE_REMOTE_SESSION_ID"))
    for e in manifest.get("standing", []) + manifest.get("programs", []):
        if role.lower() in (e.get("name", "").lower(), e.get("label", "").lower()) if role else mine and bare(e.get("session")) == mine:
            at = next((c.split(":")[-1] for c in e.get("context", []) if c.endswith("/memory.json")), "")
            return root / at if at else fail(f"{e.get('name')} lists no memory.json in .web-tools.json")
    fail(f"no role is named {role}" if role else "this session holds no role; pass --role")


def day(value):
    try:
        return datetime.strptime(value, "%Y-%m-%d").strftime("%Y-%m-%d")
    except ValueError:
        raise argparse.ArgumentTypeError(f"{value} is not a date, YYYY-MM-DD")


def main(argv):
    p = argparse.ArgumentParser(prog="memory.py", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    shared = argparse.ArgumentParser(add_help=False)
    shared.add_argument("--role", default="")
    shared.add_argument("--root", default="")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("show", parents=[shared])
    a = sub.add_parser("add", parents=[shared])
    a.add_argument("list", choices=LISTS)
    a.add_argument("text")
    a.add_argument("--seen", nargs="+", type=day, default=[datetime.now(timezone.utc).strftime("%Y-%m-%d")])
    c = sub.add_parser("change", parents=[shared])
    c.add_argument("id")
    c.add_argument("--text")
    c.add_argument("--seen", nargs="+", type=day, default=[])
    sub.add_parser("drop", parents=[shared]).add_argument("id")
    o = p.parse_args(argv)

    path = find(store(o.root), o.role)
    memory = json.loads(path.read_text(encoding="utf-8"))
    if o.cmd == "show":
        print(text(path.read_text(encoding="utf-8")))
        return
    if o.cmd == "add":
        entry = {"id": secrets.token_hex(3), "text": o.text.strip(), "seen": sorted(set(o.seen))}
        memory.setdefault(o.list, []).append(entry)
    else:
        rows, entry = next(((memory[k], e) for k in LISTS for e in memory.get(k, []) if e["id"] == o.id), (None, None))
        if not entry:
            fail(f"{path.name} has no entry {o.id}")
        if o.cmd == "drop":
            rows.remove(entry)
        else:
            entry.update(text=(o.text or entry["text"]).strip(), seen=sorted({*entry.get("seen", []), *o.seen}))
    if not entry["text"] or "\u2014" in entry["text"]:
        fail("an entry needs text, with no em dash")
    size = len(entries(memory))
    if o.cmd != "drop" and size > LIMIT:
        fail(f"that would make the memory {size:,} characters, past {LIMIT:,}. Merge or drop an older entry first")
    path.write_text(json.dumps(memory, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{o.cmd} {entry['id']}: {path}, {size:,} of {LIMIT:,} characters. Commit it to main.")


if __name__ == "__main__":
    main(sys.argv[1:])
