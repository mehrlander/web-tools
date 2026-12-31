#!/usr/bin/env python3
"""inquiry.py: open an inquiry record, inquiries/<id>.json in web-tools-private,
and add entries to one. How to run it is in inquiry-guide.csv beside it, which
--help prints."""
import argparse
import json
import os
import re
import secrets
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent.parent / "hooks"))
import script_guide  # noqa: E402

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


def mint(root, slug):
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
        fail("write the slug in lower-case words joined by hyphens")
    while True:
        rid = slug + "-" + "".join(secrets.choice("abcdefghijklmnopqrstuvwxyz0123456789") for _ in range(6))
        if not any((root / "inquiries" / (rid + ext)).exists() for ext in (".json", ".md")):
            return rid


def write(path, rec):
    if "\u2014" in json.dumps(rec, ensure_ascii=False):
        fail("the entry holds an em dash")
    path.write_text(json.dumps({k: v for k, v in rec.items() if v not in ("", [], None)}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def relate(rec, other, note):
    kept = [x for x in rec.get("related", []) if x.get("id") != other]
    rec["related"] = [*kept, {"id": other, "note": note}]


def step(text, by):
    """The next step, opened with who takes it, as inquiry_check.py's queue reads it."""
    text, name = text.strip(), " and ".join(f"the {a['label']} standing session" if a["kind"] == "program" else a["label"] for a in by)
    first = re.sub("^the ", "", name.split(" and ")[0].lower())
    return text if re.sub("^the ", "", text.lower()).startswith(first) else f"{name}: {text}"


def parser():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--root")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("seed", "promote", "new", "log", "position", "decision", "question", "landing", "related", "status"):
        s = sub.add_parser(name)
        s.add_argument("id")
        if name == "status":
            s.add_argument("status", choices=STATUS)
            continue
        s.add_argument("--text")
        if name not in ("question", "landing", "related"):
            s.add_argument("--author")
        if name == "seed":
            s.add_argument("--title", required=True)
            s.add_argument("--origin", required=True)
            s.add_argument("--program", default="")
        if name in ("new", "promote"):
            for need in ("title", "goal", "program"):
                s.add_argument("--" + need, required=True)
        if name == "new":
            for may in ("origin", "initiative", "branch", "subject"):
                s.add_argument("--" + may, default="")
        if name == "related":
            s.add_argument("other")
            s.add_argument("--back", required=True)
        if name in ("log", "decision", "landing"):
            s.add_argument("--questions", default="")
        if name in ("position", "decision"):
            s.add_argument("--whole", action="store_true")
        if name in ("new", "promote", "log"):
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
    return ap


def main(argv=None):
    script_guide.answer(__file__, argv)
    a = parser().parse_args(argv)
    root = store(a.root)
    def load(rid):
        path = root / "inquiries" / (rid + ".json")
        if not path.is_file():
            fail(f"no data record at {path}")
        return path, json.loads(path.read_text(encoding="utf-8"))

    path, rec = (None, {}) if a.cmd in ("new", "seed") else load(a.id)
    now = datetime.now(timezone.utc)
    if a.cmd == "promote" and rec.get("status") != "seed":
        fail("only a seed can be promoted")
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
        if (a.cmd in ("new", "promote") or getattr(a, "program", "")) and a.program.lower() not in {p["name"] for p in json.loads((root / ".web-tools.json").read_text(encoding="utf-8")).get("programs", [])}:
            fail(f"{a.program} is not a program in .web-tools.json")
        if a.cmd not in ("question", "landing", "related"):
            session = key(os.environ.get("CLAUDE_CODE_REMOTE_SESSION_ID"))
            author = a.author or next((label for _, label, s in known if s and s == session), "")
            if not (author or session):
                fail("this session has no id here; pass --author")
            entry = {"date": f"{now:%Y-%m-%d}", "time": f"{now:%H:%M}", "author": author or "session_" + session}
        if a.cmd == "related":
            other_path, other = load(a.other)
            relate(rec, a.other, text)
            relate(other, a.id, a.back.strip())
            write(other_path, other)
            write(path, rec)
            print(f"{a.id} and {a.other}: related")
            return
        if a.cmd in ("seed", "promote"):
            if not a.title.strip() or (a.cmd == "seed" and not a.origin.strip()):
                fail("give the seed a title and origin")
            if a.cmd == "seed":
                rid = mint(root, a.id)
                path = root / "inquiries" / (rid + ".json")
                rec = {"id": rid, "title": a.title, "status": "seed", "opened": entry["date"],
                       "program": a.program.lower(), "origin": a.origin,
                       "background": f"{a.origin}, {now:%Y-%m-%d %H:%M} UTC: {text}",
                       "log": [{**entry, "text": "Logged the idea."}]}
            else:
                if not a.goal.strip() or not a.program.strip() or not a.next.strip():
                    fail("give the draft a goal, program and next step")
                by = [actor(n, known) for n in a.next_by]
                rec.update(title=a.title, goal=a.goal, intro=text, program=a.program.lower(), status="draft")
                rec.setdefault("log", []).append({**entry, "text": "Opened a draft from the seed.",
                                                   "next": step(a.next, by), "next_by": by})
            write(path, rec)
            print(path.relative_to(root))
            return
        if a.cmd == "new":
            rid = mint(root, a.id)
            path = root / "inquiries" / (rid + ".json")
            by = [actor(n, known) for n in a.next_by]
            write(path, {"id": rid, "title": a.title, "status": "draft", "opened": entry["date"], "program": a.program.lower(), "origin": a.origin,
                         "initiative": a.initiative, "branch": a.branch, "subject": a.subject, "goal": a.goal, "intro": text,
                         "log": [{**entry, **({"session": "session_" + session} if session else {}), "text": "Opened.",
                                  "next": step(a.next, by), "next_by": by}]})
            print(path.relative_to(root))
            return
        if a.cmd == "log":
            by = [actor(n, known) for n in a.next_by]
            entry |= {"session": "session_" + session if session else "", "text": text, "next": step(a.next, by), "next_by": by, "questions": asked}
        elif a.cmd == "position":
            entry |= {"note": a.note, "sessions": ["session_" + session] if session else [],
                      "general": [text] if a.whole else [], "parts": [] if a.whole else [{"questions": asked, "text": text}]}
        elif a.cmd == "landing":
            pr = re.search(r"[\w.-]+#\d+", text)
            entry = {"text": text, "questions": asked, "merged": bool(re.search(r"\bMerged\b", text))}
            if not pr and re.search(r"/pull/\d+|(?:^|\s)#\d+", text):
                fail("name a pull request as its repository and number, web-tools#12")
            if pr:
                rec["landing"] = [x for x in rec.get("landing", []) if not re.search(re.escape(pr[0]) + r"\b", x["text"])]
        elif a.cmd == "decision":
            entry |= {"text": text, "questions": asked, "pending": a.pending}
        else:
            options = [re.match(r"([A-J]):\s*(.+)$", o, re.S) for o in a.option]
            if None in options:
                fail('write each option as "A: text"')
            entry = {"n": max(have, default=0) + 1, "title": a.title, "text": text,
                     "options": [{"key": m[1], "text": m[2]} for m in options], "route": {"kind": a.route, "text": f"*{a.route}*: {a.how}"}}
        entry = {k: v for k, v in entry.items() if v not in ("", [], False)}
        rec.setdefault(a.cmd if a.cmd in ("log", "landing") else a.cmd + "s", []).append(entry)
    write(path, rec)
    print(f"{path.relative_to(root)}: {a.cmd} added" if a.cmd != "status" else f"{path.relative_to(root)}: {a.status}")


if __name__ == "__main__":
    main()
