#!/usr/bin/env python3
"""inquiry.py: add an entry to an inquiry record kept as data, inquiries/<id>.json in web-tools-private.

    inquiry.py log <id> --next "<step>" --next-by <actor>... [--questions 1,2]
    inquiry.py position <id> (--question N | --whole) [--note "<note>"]
    inquiry.py decision <id> (--questions 1,2 | --whole) [--pending]
    inquiry.py question <id> --title "<title>" --route owner|step|evidence --how "<how it is answered>" [--option "A: text"]...
    inquiry.py status <id> closed|dropped|open|draft|seed

The entry's text is --text, or standard input. The script supplies the date, the
time (UTC), the session and, where the session keeps a program or a role in
.web-tools.json, its name as the author; --author names another. An actor is
`owner`, a program's or role's name, or a session id. The script refuses an
entry that leaves out one of these parts, names a question the record does not
have, or holds an em dash. It writes the file and leaves the commit to the
session."""
import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

STATUS = ("seed", "draft", "open", "closed", "dropped")


def fail(why):
    sys.exit("inquiry.py: " + why)


def store(given):
    here = Path.cwd().resolve()
    for d in ([Path(given)] if given else [here, *here.parents, *(p / "web-tools-private" for p in (here, *here.parents))]):
        if (d / "inquiries").is_dir() and (d / ".web-tools.json").is_file():
            return d
    fail("found no web-tools-private checkout; pass --root")


def seats(root):
    """Each program and role that a standing session keeps: [(name, label, session)]."""
    m = json.loads((root / ".web-tools.json").read_text(encoding="utf-8"))
    return [(e.get("name", ""), e.get("label") or e.get("name", ""), key(e.get("session", "")))
            for part in ("programs", "standing") for e in m.get(part, []) if isinstance(e, dict)]


def key(session):
    return re.sub(r"^(?:session|cse)_", "", session or "")


def actor(name, known):
    if name.lower() == "owner":
        return {"kind": "owner", "label": "the owner"}
    if re.match(r"(?:session|cse)_\w{12,}$", name):
        return {"kind": "session", "label": "session_" + key(name), "key": "session_" + key(name)}
    for n, label, _ in known:
        if name.lower() in (n.lower(), label.lower()):
            return {"kind": "program", "label": label}
    fail(f"{name} is not the owner, a session id, or a program or role in .web-tools.json")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", help="the web-tools-private checkout (default: found from here)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("log", "position", "decision", "question", "status"):
        s = sub.add_parser(name)
        s.add_argument("id")
        if name == "status":
            s.add_argument("status", choices=STATUS)
            continue
        s.add_argument("--text")
        if name != "question":
            s.add_argument("--author")
        if name in ("log", "decision"):
            s.add_argument("--questions", default="")
        if name in ("position", "decision"):
            s.add_argument("--whole", action="store_true", help="it speaks to the whole inquiry, not to one question")
        if name == "log":
            s.add_argument("--next", required=True)
            s.add_argument("--next-by", nargs="+", required=True)
        if name == "position":
            s.add_argument("--question", type=int)
            s.add_argument("--note", default="")
        if name == "decision":
            s.add_argument("--pending", action="store_true")
        if name == "question":
            s.add_argument("--title", required=True)
            s.add_argument("--route", required=True, choices=("owner", "step", "evidence"))
            s.add_argument("--how", required=True)
            s.add_argument("--option", action="append", default=[])
    a = ap.parse_args(argv)
    root = store(a.root)
    path = root / "inquiries" / (a.id + ".json")
    if not path.is_file():
        fail(f"no data record at {path}")
    rec = json.loads(path.read_text(encoding="utf-8"))
    now = datetime.now(timezone.utc)
    if a.cmd == "status":
        rec["status"] = a.status
        rec.pop("closed", None)
        if a.status in ("closed", "dropped"):
            rec["closed"] = f"{now:%Y-%m-%d}"
    else:
        text = (a.text if a.text is not None else sys.stdin.read()).strip()
        if not text and a.cmd != "question":
            fail("the entry has no text")
        have = {q["n"] for q in rec.get("questions", [])}
        asked = [a.question] if getattr(a, "question", None) else [int(n) for n in re.findall(r"\d+", getattr(a, "questions", ""))]
        if missing := [n for n in asked if n not in have]:
            fail(f"the record has no question {', '.join(map(str, missing))}")
        if a.cmd in ("position", "decision") and bool(asked) == a.whole:
            fail("name the question it answers, or pass --whole")
        known = seats(root)
        entry = {}
        if a.cmd != "question":
            session = key(os.environ.get("CLAUDE_CODE_REMOTE_SESSION_ID"))
            author = a.author or next((label for _, label, s in known if s and s == session), "")
            if not (author or session):
                fail("this session has no id here; pass --author")
            entry = {"date": f"{now:%Y-%m-%d}", "time": f"{now:%H:%M}", "author": author or "session_" + session}
        if a.cmd == "log":
            entry |= {"session": "session_" + session if session else "", "text": text, "next": a.next.strip(),
                      "next_by": [actor(n, known) for n in a.next_by], "questions": asked}
        elif a.cmd == "position":
            entry |= {"note": a.note, "sessions": ["session_" + session] if session else [],
                      "general": [text] if a.whole else [], "parts": [] if a.whole else [{"questions": asked, "text": text}]}
        elif a.cmd == "decision":
            entry |= {"text": text, "questions": asked, "pending": a.pending}
        else:
            options = [re.match(r"([A-J]):\s*(.+)$", o, re.S) for o in a.option]
            if None in options:
                fail('write each option as "A: text"')
            entry = {"n": max(have, default=0) + 1, "title": a.title, "text": text,
                     "options": [{"key": m[1], "text": m[2]} for m in options], "route": {"kind": a.route, "text": f"*{a.route}*: {a.how}"}}
        entry = {k: v for k, v in entry.items() if v not in ("", [], False)}
        if "\u2014" in json.dumps(entry, ensure_ascii=False):
            fail("the entry holds an em dash")
        rec.setdefault({"log": "log"}.get(a.cmd, a.cmd + "s"), []).append(entry)
    path.write_text(json.dumps(rec, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{path.relative_to(root)}: {a.cmd} added" if a.cmd != "status" else f"{path.relative_to(root)}: {a.status}")


if __name__ == "__main__":
    main()
