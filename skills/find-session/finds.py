#!/usr/bin/env python3
"""Log a find to the Finds list and print the block a reply carries.

A find is one ask of the owner's ("which session worked on X?") and what the
search turned up. The Finds list is lists/finds.json in the registry repo
(web-tools-private), drawn as the Search view's Finds tab
(lib/alpineComponents/search-view.js). Each
entry adds `hits`, one row per thing found:

  {"kind": "session|chat|inquiry|task|branch|pr|commit|file|page", "url": "…",
   "title": "…", "glyph": "…"}

`glyph` is optional and only a session reads it: a standing session's seat
emoji in place of 💬. A page (a Web Tools address) is drawn as 🔷 and its
title. The printed block draws each row by kind. A PR, a commit
and a file take no glyph, because their ids (repo#n, a short hash, a path)
already say what they are; a session and a chat are shown by title, so they
carry one. The rows are capped at five.

The store is a checkout whose origin/main holds lists/finds.json, searched in
the project root, its children and its siblings; --repo overrides. Writes land
on the store's origin/main by git plumbing, never through the working tree, so
the checkout can sit on any branch. A push that loses a race refetches and
retries on the new tip.

An entry may also carry `cue`, the short phrase the Finds tab shows for it,
written for recognition with its key word or words in markdown bold ("A
meaning for **show**"), and `image`, one emoji where one comes naturally.
The printed block leads with the cue, bold kept, in place of the text.

Usage:
  finds.py add <text> --ask <owner's words> [--cue CUE] [--image EMOJI]
               [--hit KIND URL [TITLE]]...
               [--glyph KIND-INDEX=EMOJI] [--found STATE] [--standing SEAT]
               [--asked-title T] [--session SHORT] [--dry-run]
  finds.py again <id> [--hit KIND URL [TITLE]]... [--found STATE] [--dry-run]
  finds.py show <id>
"""

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone

for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8")

LIST = "lists/finds.json"
LIST_URL = "https://mehrlander.github.io/web-tools/app/?view=search&tab=finds"
FOUND = ("landed", "open", "chat", "dropped", "none")   # lib/kits/lists.js FOUND
KINDS = ("session", "chat", "inquiry", "task", "branch", "pr", "commit", "file", "page")
CAP = 5


def git(repo, *args, env=None, check=True):
    r = subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True,
                       encoding="utf-8", env={**os.environ, **(env or {})})
    if check and r.returncode:
        raise SystemExit(f"finds.py: git {' '.join(args)} failed: {r.stderr.strip()}")
    return r


def find_store(explicit):
    if explicit:
        return git(os.path.abspath(explicit), "rev-parse", "--show-toplevel").stdout.strip()
    root = os.path.abspath(os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd())
    cands = [root]
    for base in (root, os.path.dirname(root)):
        try:
            cands += [os.path.join(base, d) for d in sorted(os.listdir(base))]
        except OSError:
            pass
    seen = set()
    for repo in cands:
        key = os.path.realpath(repo)
        if key in seen or not os.path.isdir(os.path.join(repo, ".git")):
            continue
        seen.add(key)
        if git(repo, "cat-file", "-e", f"origin/main:{LIST}", check=False).returncode == 0:
            return repo
    raise SystemExit(f"finds.py: no checkout holds {LIST} on origin/main; clone web-tools-private or pass --repo")


def read(repo):
    git(repo, "fetch", "-q", "origin", "main")
    return json.loads(git(repo, "show", f"origin/main:{LIST}").stdout)


def write(repo, change, message, attempts=5):
    """Apply change(doc) to the list on origin/main and push, without touching the working tree."""
    for _ in range(attempts):
        git(repo, "fetch", "-q", "origin", "main")
        tip = git(repo, "rev-parse", "origin/main").stdout.strip()
        doc = json.loads(git(repo, "show", f"{tip}:{LIST}").stdout)
        result = change(doc)
        body = json.dumps(doc, ensure_ascii=False, indent=2) + "\n"
        blob = subprocess.run(["git", "-C", repo, "hash-object", "-w", "--stdin"], input=body,
                              capture_output=True, text=True, encoding="utf-8", check=True).stdout.strip()
        with tempfile.TemporaryDirectory() as tmp:
            env = {"GIT_INDEX_FILE": os.path.join(tmp, "index")}
            git(repo, "read-tree", tip, env=env)
            git(repo, "update-index", "--add", "--cacheinfo", f"100644,{blob},{LIST}", env=env)
            tree = git(repo, "write-tree", env=env).stdout.strip()
        commit = git(repo, "commit-tree", tree, "-p", tip, "-m", message).stdout.strip()
        if git(repo, "push", "-q", "origin", f"{commit}:refs/heads/main", check=False).returncode == 0:
            return result
        time.sleep(1)
    raise SystemExit("finds.py: push to main kept losing the race; nothing was written")


def slug(text):
    words = re.findall(r"[a-z0-9]+", text.lower())
    return "-".join(words[:4]) or "find"


def new_id(items, text):
    base = "f-" + slug(text)
    taken = {it.get("id") for it in items}
    if base not in taken:
        return base
    n = 2
    while f"{base}-{n}" in taken:
        n += 1
    return f"{base}-{n}"


def row(hit):
    """One hit as one markdown row, drawn by kind."""
    kind, url, title = hit["kind"], hit["url"], (hit.get("title") or "").strip()
    after = f" {title}" if title else ""
    if kind == "session":
        return f"{hit.get('glyph') or '💬'} [{title or 'Session'}]({url})"
    if kind == "chat":
        return f"🏷️ [{title or 'Chat'}]({url})"
    if kind in ("inquiry", "task"):
        return f"🎫 [{kind.capitalize()}: {title or url.rsplit('/', 1)[-1]}]({url})"
    if kind == "page":
        return f"🔷 [{title or 'Page'}]({url})"
    if kind == "branch":
        name = title or url.rsplit("@", 1)[-1]
        return f"🌿 [{name}]({url})"
    if kind == "pr":
        m = re.search(r"github\.com/[^/]+/([^/]+)/pull/(\d+)", url)
        return f"[{m.group(1)}#{m.group(2)}]({url}){after}" if m else f"[{title or url}]({url})"
    if kind == "commit":
        m = re.search(r"/commit/([0-9a-f]{7,40})", url)
        return f"[`{m.group(1)[:9]}`]({url}){after}" if m else f"[{title or url}]({url})"
    m = re.search(r"/blob/[^/]+/(.+?)(?:#.*)?$", url)   # file
    return f"[`{m.group(1)}`]({url})" + (f" {title}" if title and m else "") if m else f"[{title or url}]({url})"


def block(entry, again=False):
    cue = (entry.get("cue") or "").strip()
    image = (entry.get("image") or "").strip()
    named = cue if cue and "**" in cue else f"**{cue or entry['text']}**"
    head = f"📌 [{'Updated' if again else 'Logged'} Finds]({LIST_URL}): {image + ' ' if image else ''}{named}"
    hits = entry.get("hits") or []
    if not hits:
        return head + " · nothing found"
    rows = [f"- {row(h)}" for h in hits[:CAP]]
    if len(hits) > CAP:
        rows.append(f"- +{len(hits) - CAP} more in [Finds]({LIST_URL})")
    return "\n".join([head, *rows])


def parse_hits(raw, glyphs):
    hits = []
    for vals in raw or []:
        if len(vals) not in (2, 3):
            raise SystemExit("finds.py: --hit takes KIND URL [TITLE]")
        kind, url = vals[0], vals[1]
        if kind not in KINDS:
            raise SystemExit(f"finds.py: hit kind {kind!r} is not one of {', '.join(KINDS)}")
        if not url.startswith("https://"):
            raise SystemExit(f"finds.py: hit URL must be https: {url!r}")
        hit = {"kind": kind, "url": url}
        if len(vals) == 3 and vals[2].strip():
            hit["title"] = vals[2].strip()
        hits.append(hit)
    for spec in glyphs or []:
        m = re.fullmatch(r"(\d+)=(\S+)", spec)
        if not m or not (1 <= int(m.group(1)) <= len(hits)) or hits[int(m.group(1)) - 1]["kind"] != "session":
            raise SystemExit(f"finds.py: --glyph takes N=EMOJI for the Nth hit, a session: {spec!r}")
        hits[int(m.group(1)) - 1]["glyph"] = m.group(2)
    return hits


def note_of(hits):
    """The list row's note until the row draws hits itself: the rows, joined."""
    return "; ".join(row(h) for h in hits[:CAP])


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--repo", help="the registry checkout, when the search would not find it")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("add", "again"):
        p = sub.add_parser(name)
        p.add_argument("text" if name == "add" else "id")
        p.add_argument("--hit", nargs="+", action="append", metavar="KIND URL [TITLE]")
        p.add_argument("--glyph", action="append", metavar="N=EMOJI")
        p.add_argument("--found", choices=FOUND)
        p.add_argument("--dry-run", action="store_true")
    a = sub.choices["add"]
    a.add_argument("--ask", required=True, help="the owner's words")
    a.add_argument("--cue", help="the phrase the Finds tab shows, key word(s) in **bold**")
    a.add_argument("--image", help="one emoji, where one comes naturally")
    a.add_argument("--standing", help="the asking session's seat, for a standing session")
    a.add_argument("--asked-title", help="the asking session's title")
    a.add_argument("--session", help="the asking session's short id (default: this session)")
    s = sub.add_parser("show"); s.add_argument("id")
    args = ap.parse_args(argv)

    if args.cmd == "show":
        repo = find_store(args.repo)
        entry = next((it for it in read(repo)["items"] if it.get("id") == args.id), None)
        if not entry:
            raise SystemExit(f"finds.py: no entry {args.id} on main")
        print(block(entry))
        return

    hits = parse_hits(args.hit, args.glyph)
    if args.cmd == "add":
        if not args.text.strip() or not args.ask.strip():
            raise SystemExit("finds.py: a find needs its text and the owner's ask")
        session = (args.session or os.environ.get("CLAUDE_CODE_SESSION_ID", ""))[:8]
        entry = {"id": "", "text": args.text.strip(), "note": note_of(hits), "hits": hits,
                 "session": session, "created_at": now(), "ask": args.ask.strip()}
        # Where the thing found stands is a judgment, so it is written only when
        # given, except that a find with no hits is "none" by definition.
        cue, image = (args.cue or "").strip(), (args.image or "").strip()
        if image and (len(image) > 8 or any(c.isalnum() for c in image)):
            raise SystemExit(f"finds.py: --image takes one emoji: {args.image!r}")
        lead = {k: v for k, v in (("cue", cue), ("image", image)) if v}
        entry = {"id": entry["id"], "text": entry["text"], **lead, **{k: v for k, v in entry.items() if k not in ("id", "text")}}
        if args.found or not hits:
            entry["found"] = args.found or "none"
        asked = {k: v for k, v in (("title", args.asked_title), ("standing", args.standing)) if v}
        if asked:
            entry["asked"] = asked
        if args.dry_run:
            entry["id"] = "f-" + slug(entry["text"])
            print(block(entry))
            return
        repo = find_store(args.repo)

        def change(doc):
            entry["id"] = new_id(doc["items"], entry["text"])
            doc["items"].insert(0, entry)
            return entry
        done = write(repo, change, f"finds: {entry['text']}")
        print(block(done))
        return

    repo = find_store(args.repo)    # again: a repeat ask adds a date, and any new hits

    def change(doc):
        entry = next((it for it in doc["items"] if it.get("id") == args.id), None)
        if not entry:
            raise SystemExit(f"finds.py: no entry {args.id} on main")
        entry.setdefault("again", []).append(now())
        if hits:
            known = {h["url"] for h in entry.get("hits", [])}
            entry["hits"] = entry.get("hits", []) + [h for h in hits if h["url"] not in known]
            entry["note"] = note_of(entry["hits"])
        if args.found:
            entry["found"] = args.found
        return entry
    if args.dry_run:
        entry = change(read(repo))
        print(block(entry, again=True))
        return
    print(block(write(repo, change, f"finds: again {args.id}"), again=True))


if __name__ == "__main__":
    main(sys.argv[1:])
