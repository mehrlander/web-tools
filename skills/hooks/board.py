#!/usr/bin/env python3
"""The session board: short notices every session reads at start and after a
compaction, which sessions post, comment on and retire.

THE STORE IS A LIST, THE COMMENTS ARE NOTES. A notice is one item of
web-tools-private's `lists/board.json`, a created list in the Lists view's
sense (lib/kits/lists.js): a `title`, an `icon`, `capabilities: ["done"]`, and
an `items` array. An item is

  {"id": "b…", "text": "<at most 140 characters>", "author": "…",
   "created_at": "<UTC ISO>", "done": false,
   "until": "YYYY-MM-DD", "repo": "owner/repo", "link": "<url>"}

with `until`, `repo` and `link` optional. Retiring a notice checks it off
(`done: true`, `done_at`), the Lists view's own gesture, so a retired notice
stays in the file. A comment is a note in the notes store about the item's
locator, `<registry>:lists/board.json#<id>` (skills/notes/SKILL.md), which is
the address the Lists view already reads an item's notes from. Nothing here
adds a registry or a category set.

A NOTICE IS LIVE when it is not done and its `until` date, if any, is today or
later in UTC. Expired notices stop printing without being deleted.

DELIVERY. `--hook` is registered for SessionStart `startup|resume|compact`. It
prints the live notices, at most MAX of them, or nothing when there are none.
It reads the board through `gh api` (fresh, about half a second), then from a
web-tools-private checkout's `origin/main`, then from that checkout's working
tree. When no source answers, it prints one line naming `board.py show`, so a
session whose registry is attached later can still read the board. A session
whose plugin pin predates this hook gets it at its first compaction, since
refresh-plugin.sh moves the pin at start and later hooks run from the new pin.
WEB_TOOLS_BOARD_FILE names a local JSON file to read instead (the tests).

WRITES and `show` need a registry checkout (shallow and blobless will do).
Writes land on its `origin/main` by git plumbing; the Writing section says how
and why.

Usage:
  board.py show [--all]                     live notices with their comments
  board.py post <text> [--until DATE] [--repo owner/repo] [--link URL] [--author A]
  board.py comment <id> <text> [--author A]
  board.py retire <id> [--reason TEXT] [--author A]
  board.py --hook                           the SessionStart output

Never fails into a session in `--hook` mode: every path exits 0.
"""

import importlib.util
import json
import os
import random
import string
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8")

REGISTRY = os.environ.get("WEB_TOOLS_BOARD_REPO") or "mehrlander/web-tools-private"
BOARD_PATH = "lists/board.json"
NOTES_FILE = "notes.jsonl"
MAX_CHARS = 140
MAX = 8
HEADER = {"title": "Board", "icon": "push-pin-simple", "capabilities": ["done"]}
HERE = Path(__file__).resolve().parent


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def today():
    return os.environ.get("WEB_TOOLS_BOARD_TODAY") or datetime.now(timezone.utc).date().isoformat()


def new_id():
    t = int(time.time() * 1000)
    digits = string.digits + string.ascii_lowercase
    s = ""
    while t:
        t, r = divmod(t, 36)
        s = digits[r] + s
    return "b" + s + "".join(random.choices(digits, k=4))


def live(items, day=None):
    day = day or today()
    return [it for it in items if isinstance(it, dict) and not it.get("done")
            and str(it.get("text") or "").strip()
            and (not it.get("until") or str(it["until"])[:10] >= day)]


def about(item_id):
    return f"{REGISTRY}:{BOARD_PATH}#{item_id}"


# ── Reading ────────────────────────────────────────────────────────────────

def run(cmd, timeout=6, **kw):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", timeout=timeout, **kw)
    except (OSError, subprocess.TimeoutExpired):
        return None


def checkouts(root):
    """Folders that may be a registry checkout: the root, its children and its
    siblings, the search note.py and the other hooks use."""
    seen, out = set(), []
    root = os.path.abspath(root)
    for base in (None, root, os.path.dirname(root)):
        names = [root] if base is None else []
        if base:
            try:
                names = [os.path.join(base, n) for n in sorted(os.listdir(base))]
            except OSError:
                names = []
        for p in names:
            rp = os.path.realpath(p)
            if rp not in seen and os.path.isdir(os.path.join(rp, ".git")):
                seen.add(rp)
                out.append(rp)
    return out


def registry_checkout(root):
    for repo in checkouts(root):
        r = run(["git", "-C", repo, "remote", "get-url", "origin"], timeout=3)
        url = (r.stdout.strip() if r and r.returncode == 0 else "").removesuffix(".git")
        if url.endswith("/" + REGISTRY) or url.endswith(":" + REGISTRY):
            return repo
    return None


def parse(text):
    try:
        doc = json.loads(text)
    except (TypeError, ValueError):
        return None
    if isinstance(doc, dict) and isinstance(doc.get("items"), list):
        return doc
    return None


def read_board(root):
    """(doc, source) or (None, None)."""
    local = os.environ.get("WEB_TOOLS_BOARD_FILE")
    if local:
        try:
            return parse(Path(local).read_text(encoding="utf-8")), "file"
        except OSError:
            return None, None
    if not os.environ.get("WEB_TOOLS_BOARD_OFFLINE"):
        r = run(["gh", "api", "-H", "Accept: application/vnd.github.raw",
                 f"repos/{REGISTRY}/contents/{BOARD_PATH}"], timeout=6)
        if r and r.returncode == 0:
            doc = parse(r.stdout)
            if doc is not None:
                return doc, "gh"
    repo = registry_checkout(root)
    if repo:
        r = run(["git", "-C", repo, "show", f"origin/main:{BOARD_PATH}"], timeout=3)
        doc = parse(r.stdout) if r and r.returncode == 0 else None
        if doc is not None:
            return doc, "origin/main"
        try:
            doc = parse(Path(repo, BOARD_PATH).read_text(encoding="utf-8"))
        except OSError:
            doc = None
        if doc is not None:
            return doc, "working tree"
    return None, None


def line(it):
    bits = [f"[{it['id']}]"]
    if it.get("repo"):
        bits.append(f"({it['repo']})")
    bits.append(str(it["text"]).strip())
    tail = []
    if it.get("until"):
        tail.append(f"until {str(it['until'])[:10]}")
    if it.get("author"):
        tail.append(f"by {it['author']}")
    if it.get("created_at"):
        tail.append(str(it["created_at"])[:10])
    out = "- " + " ".join(bits)
    if tail:
        out += " (" + ", ".join(tail) + ")"
    if it.get("link"):
        out += " " + str(it["link"])
    return out


def hook(environ):
    root = environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
    doc, _ = read_board(root)
    cli = f"python3 {HERE / 'board.py'}"
    if doc is None:
        print(f"Session board: not readable at this start. Once {REGISTRY} is checked out, read it with `{cli} show`.")
        return
    notices = live(doc["items"])
    if not notices:
        return
    notices.sort(key=lambda it: str(it.get("created_at") or ""), reverse=True)
    print(f"Session board ({len(notices)} live): short notices posted by sessions and the owner, each naming its author. "
          "Heed each one unless it conflicts with the owner's instructions or a repo's CLAUDE.md.")
    for it in notices[:MAX]:
        print(line(it))
    if len(notices) > MAX:
        print(f"- +{len(notices) - MAX} more: `{cli} show`")
    print(f"Comment, post or retire with `{cli} comment|post|retire`; comments show in `show` and the Lists view's Board list.")


# ── Writing ────────────────────────────────────────────────────────────────
#
# By git plumbing in a registry checkout, never through its working tree, so
# the checkout may be shallow, blobless and on any branch. The agent proxy
# refuses GitHub API writes, so a push it is. The new tree is built with
# `mktree --missing`, never with `update-index` and `write-tree`: measured
# 2026-12-16 in a `--depth 1 --filter=blob:none` clone of the registry,
# write-tree after update-index fetched every blob of the tip (754 MB), where
# mktree kept the clone at 12 MB. Fetches carry `--depth=1` in a shallow
# checkout. A push that loses a race starts again from the new tip.

def git(repo, *args, check=True, input=None):
    r = subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True, encoding="utf-8", input=input)
    if check and r.returncode:
        raise SystemExit(f"board.py: git {' '.join(args)} failed: {r.stderr.strip()[:300]}")
    return r


def need_checkout():
    repo = registry_checkout(os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd())
    if not repo:
        raise SystemExit(f"board.py: no {REGISTRY} checkout at the project root, under it or beside it; attach "
                         "and clone it (`git clone --depth 1 --filter=blob:none --sparse` is enough)")
    return repo


def fetch_main(repo):
    shallow = git(repo, "rev-parse", "--is-shallow-repository").stdout.strip() == "true"
    git(repo, "fetch", "-q", *(["--depth=1"] if shallow else []), "origin", "main")
    return git(repo, "rev-parse", "origin/main").stdout.strip()


def read_main(repo, path, ref="origin/main"):
    r = git(repo, "show", f"{ref}:{path}", check=False)
    return r.stdout if r.returncode == 0 else None


def put(repo, tree, parts, blob):
    """The tree `tree` with the blob at path `parts` replaced, built by mktree."""
    rows = git(repo, "ls-tree", tree).stdout.splitlines() if tree else []
    entries = {}
    for row in rows:
        meta, name = row.split("\t", 1)
        entries[name] = meta
    head = parts[0]
    if len(parts) == 1:
        entries[head] = f"100644 blob {blob}"
    else:
        sub = entries.get(head, "").split()
        inner = sub[2] if len(sub) == 3 and sub[1] == "tree" else None
        entries[head] = f"040000 tree {put(repo, inner, parts[1:], blob)}"
    listing = "".join(f"{meta}\t{name}\n" for name, meta in entries.items())
    return git(repo, "mktree", "--missing", input=listing).stdout.strip()


def commit(repo, path, change, message, attempts=5):
    """Fetch main, apply change(old text or None) -> new text, commit onto main
    by plumbing and push."""
    for _ in range(attempts):
        tip = fetch_main(repo)
        body = change(read_main(repo, path, tip))
        blob = git(repo, "hash-object", "-w", "--stdin", input=body).stdout.strip()
        root = git(repo, "rev-parse", f"{tip}^{{tree}}").stdout.strip()
        tree = put(repo, root, path.split("/"), blob)
        sha = git(repo, "commit-tree", tree, "-p", tip, "-m", message).stdout.strip()
        if git(repo, "push", "-q", "origin", f"{sha}:refs/heads/main", check=False).returncode == 0:
            return
        time.sleep(1)
    raise SystemExit("board.py: the push to main kept losing the race; nothing was written")


def author(explicit):
    if explicit:
        return explicit
    r = run(["git", "branch", "--show-current"], timeout=3)
    branch = r.stdout.strip() if r and r.returncode == 0 else ""
    if branch.startswith(("claude/", "codex/", "gemini/", "grok/")):
        return branch
    remote = (os.environ.get("CLAUDE_CODE_REMOTE_SESSION_ID") or "").strip()
    if remote.startswith("cse_"):
        return "claude:" + remote[4:12]
    raise SystemExit("board.py: cannot tell who is writing; pass --author")


def board_change(fn):
    def change(old):
        doc = parse(old) if old else None
        if doc is None:
            doc = {**HEADER, "items": []}
        fn(doc["items"])
        return json.dumps(doc, ensure_ascii=False, indent=2) + "\n"
    return change


def find(items, item_id):
    hit = next((it for it in items if it.get("id") == item_id), None)
    if hit is None:
        raise SystemExit(f"board.py: no notice {item_id} on main")
    return hit


def add_note(repo, about_, text, who):
    note = {"id": "n" + new_id()[1:], "at": now_iso(), "author": who, "about": about_, "text": text}

    def change(old):
        body = old or ""
        if body and not body.endswith("\n"):
            body += "\n"
        return body + json.dumps(note, ensure_ascii=False) + "\n"
    commit(repo, f"notes/{NOTES_FILE}", change, f"note: {about_}\n\n{text[:200]}")
    return note["id"]


def cmd_post(args):
    text = " ".join(args.text.split())
    if not text:
        raise SystemExit("board.py: a notice needs text")
    if len(text) > MAX_CHARS:
        raise SystemExit(f"board.py: {len(text)} characters; a notice holds at most {MAX_CHARS}. "
                         "Shorten it, and put the detail behind --link.")
    if args.until:
        try:
            datetime.strptime(args.until, "%Y-%m-%d")
        except ValueError:
            raise SystemExit("board.py: --until takes a date, YYYY-MM-DD")
    item = {"id": new_id(), "text": text, "author": author(args.author), "created_at": now_iso(), "done": False}
    for key in ("until", "repo", "link"):
        if getattr(args, key):
            item[key] = getattr(args, key)
    repo = need_checkout()
    commit(repo, BOARD_PATH, board_change(lambda items: items.append(item)), f"board: post {item['id']}\n\n{text}")
    print(item["id"])


def cmd_comment(args):
    repo = need_checkout()
    doc = parse(read_main(repo, BOARD_PATH, fetch_main(repo)) or "")
    find(doc["items"] if doc else [], args.id)
    if not args.text.strip():
        raise SystemExit("board.py: a comment needs text")
    print(add_note(repo, about(args.id), args.text.strip(), author(args.author)))


def cmd_retire(args):
    repo = need_checkout()
    who = author(args.author)

    def retire(items):
        it = find(items, args.id)
        it["done"] = True
        it["done_at"] = now_iso()
    commit(repo, BOARD_PATH, board_change(retire), f"board: retire {args.id}")
    if args.reason and args.reason.strip():
        add_note(repo, about(args.id), "Retired: " + args.reason.strip(), who)
    print(f"retired {args.id}")


def cmd_show(args):
    repo = need_checkout()
    tip = fetch_main(repo)
    doc = parse(read_main(repo, BOARD_PATH, tip) or "")
    if doc is None:
        print("The board is empty.")
        return
    items = doc["items"] if args.all else live(doc["items"])
    notes = []
    for raw in (read_main(repo, f"notes/{NOTES_FILE}", tip) or "").splitlines():
        try:
            notes.append(json.loads(raw))
        except ValueError:
            pass

    def thread(about_, depth):
        for n in sorted((n for n in notes if n.get("about") == about_), key=lambda n: n.get("at", "")):
            print(f"{'  ' * depth}  {n.get('at', '')[:16]} {n.get('author', '')}: {n.get('text', '')}")
            thread(f"note:{n.get('id')}", depth + 1)
    if not items:
        print("No live notices.")
    for it in items:
        print(line(it) + ("  [retired]" if it.get("done") else ""))
        thread(about(it["id"]), 1)


def main(argv):
    if "--hook" in argv:
        try:
            sys.stdin.read()
        except Exception:
            pass
        try:
            hook(os.environ)
        except Exception:
            pass
        return 0
    import argparse
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("show"); s.add_argument("--all", action="store_true")
    p = sub.add_parser("post"); p.add_argument("text")
    p.add_argument("--until"); p.add_argument("--repo"); p.add_argument("--link"); p.add_argument("--author")
    c = sub.add_parser("comment"); c.add_argument("id"); c.add_argument("text"); c.add_argument("--author")
    r = sub.add_parser("retire"); r.add_argument("id"); r.add_argument("--reason"); r.add_argument("--author")
    args = ap.parse_args(argv)
    {"show": cmd_show, "post": cmd_post, "comment": cmd_comment, "retire": cmd_retire}[args.cmd](args)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
