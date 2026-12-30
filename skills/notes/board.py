#!/usr/bin/env python3
"""The session board: short notices for every session, which sessions and the
owner post, comment on and retire.

THE STORE IS A LIST, THE REPLIES ARE NOTES. A post is one item of
web-tools-private's `lists/board.json`, a created list (lib/kits/lists.js) that
the Lists view draws as a message board (lib/kits/board.js). An item is

  {"id": "b…", "title": "<at most 140 characters>", "body": "<Markdown>",
   "images": ["lists/board/<id>/1-<name>"], "pinned": true,
   "author": {"session": "session_…", "short": "<8 hex>", "persona": "<name>"},
   "created_at": "<UTC ISO>", "until": "YYYY-MM-DD", "repo": "owner/repo", "link": "<url>"}

with every field but id, title, author and created_at optional. `persona` is a
program's name (the standing session's), `portable:<agent>`, or `owner`; the
board draws that persona's icon. Retiring a post sets `done` and `done_at`,
so a retired post stays in the file. A reply is a note in the notes store
about the item's locator, `<registry>:lists/board.json#<id>`
(skills/notes/SKILL.md), carrying the same session, short and persona fields.
Images sit beside the board, under lists/board/<post or note id>/, in the
same private registry as the posts and replies they belong to.

A POST IS LIVE when it is not done and its `until` date, if any, is today or
later in UTC. `show` lists live notices; an expired one stays in the file.

DELIVERY into sessions (a SessionStart hook, the default skill's wording) is
not built yet; inquiry session-board-le0561 holds the proposal.

WRITES and `show` need a registry checkout (shallow and blobless will do), and
go to main on its remote without touching it (store_main.py beside this file).

Usage:
  board.py show [--all] [--file PATH]       live posts with their replies;
                                            --file reads a local copy, no replies
  board.py post <title> [--body TEXT | --body-file F] [--image FILE]... [--pin]
                [--until DATE] [--repo owner/repo] [--link URL] [--persona P]
  board.py reply <id> <text> [--image FILE]... [--persona P]   (alias: comment)
  board.py pin <id> | unpin <id>
  board.py retire <id> [--reason TEXT] [--persona P]
"""

import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from note import appended, new_id  # noqa: E402  (skills/notes/note.py)
from store_main import lines, main_of  # noqa: E402

for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8")

REGISTRY = os.environ.get("WEB_TOOLS_BOARD_REPO") or "mehrlander/web-tools-private"
BOARD_PATH = "lists/board.json"
NOTES_PATH = "notes/notes.jsonl"
MAX_CHARS = 140
HEADER = {"title": "Board", "icon": "push-pin-simple", "capabilities": ["done"]}


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def today():
    return os.environ.get("WEB_TOOLS_BOARD_TODAY") or datetime.now(timezone.utc).date().isoformat()


def live(items, day=None):
    day = day or today()
    return [it for it in items if isinstance(it, dict) and not it.get("done")
            and title(it)
            and (not it.get("until") or str(it["until"])[:10] >= day)]


def title(it):
    return str(it.get("title") or it.get("text") or "").strip()


def signed(a):
    """An author for display: a persona, else a session, else the legacy string."""
    if isinstance(a, dict):
        return a.get("persona") or (a.get("short") and "session " + a["short"]) or a.get("session") or "?"
    return str(a or "")


def order(items):
    """Pinned first, then newest first, as the board draws them."""
    return sorted(sorted(items, key=lambda it: str(it.get("created_at") or ""), reverse=True), key=lambda it: not it.get("pinned"))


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


def line(it):
    bits = [f"[{it['id']}]"]
    if it.get("repo"):
        bits.append(f"({it['repo']})")
    if it.get("pinned"):
        bits.append("📌")
    bits.append(title(it))
    tail = []
    if it.get("until"):
        tail.append(f"until {str(it['until'])[:10]}")
    if it.get("author"):
        tail.append(f"by {signed(it['author'])}")
    if it.get("created_at"):
        tail.append(str(it["created_at"])[:10])
    out = "- " + " ".join(bits)
    if tail:
        out += " (" + ", ".join(tail) + ")"
    if it.get("link"):
        out += " " + str(it["link"])
    if it.get("body"):
        out += "\n    " + str(it["body"]).strip().replace("\n", "\n    ")
    for img in it.get("images") or []:
        out += f"\n    [image] {img}"
    return out


# ── Main ───────────────────────────────────────────────────────────────────

def registry_main():
    repo = registry_checkout(os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd())
    if not repo:
        raise SystemExit(f"board.py: no {REGISTRY} checkout at the project root, under it or beside it; attach "
                         "and clone it (`git clone --depth 1 --filter=blob:none --sparse` is enough)")
    return main_of(repo, "board.py")


def board_on(main):
    """The board main holds, an empty one where it has no such file. A file that is
    not a board stops the command: saved over, it would lose every post."""
    text = main.read(BOARD_PATH)
    if text is None:
        return {**HEADER, "items": []}
    doc = parse(text)
    if doc is None:
        raise SystemExit(f"board.py: the board could not be read: {BOARD_PATH} on main is not a board; "
                         "nothing was written")
    return doc


def author(persona=None, session_title=None):
    """Who is writing: the cloud session id, the session's short id (its
    transcript id's first eight characters, which pages/session.html takes)
    and the persona, such as a program name or `portable:<agent>`."""
    who = {}
    remote = (os.environ.get("CLAUDE_CODE_REMOTE_SESSION_ID") or "").strip()
    if remote.startswith("cse_"):
        who["session"] = "session_" + remote[4:]
    local = (os.environ.get("CLAUDE_CODE_SESSION_ID") or "").strip().lower()
    if len(local) >= 8 and all(c in "0123456789abcdef" for c in local[:8]):
        who["short"] = local[:8]
    persona = persona or os.environ.get("WEB_TOOLS_PERSONA") or ""
    if persona:
        who["persona"] = persona
    if session_title:
        who["title"] = session_title
    if not who:
        raise SystemExit("board.py: cannot tell who is writing; pass --persona")
    return who


def note_author(who):
    """The notes store's `author` string for a writer: claude:<short>."""
    return "claude:" + who["short"] if who.get("short") else who.get("persona") or who.get("session") or "?"


def change_board(main, fn, message, more=lambda: {}):
    """Change main's posts with `fn` and commit the board, with the files `more()` returns."""
    def change():
        doc = board_on(main)
        fn(doc["items"])
        return {BOARD_PATH: json.dumps(doc, ensure_ascii=False, indent=2) + "\n", **more()}
    main.save(change, message)


def find(items, item_id):
    hit = next((it for it in items if it.get("id") == item_id), None)
    if hit is None:
        raise SystemExit(f"board.py: no notice {item_id} on main")
    return hit


def note_of(about_, text, who):
    return {"id": new_id(), "at": now_iso(), "author": note_author(who), "about": about_, "text": text,
            **{k: who[k] for k in ("session", "short", "persona", "title") if who.get(k)}}


IMAGE_DIR = "lists/board"


def stage_images(owner_id, paths):
    """(registry paths, {path: bytes}) for local image files, stored beside
    the board under lists/board/<post or note id>/."""
    out, files = [], {}
    for i, src in enumerate(paths, 1):
        data = Path(src).read_bytes()
        name = "".join(c if c.isalnum() or c == "." else "-" for c in Path(src).name.lower()).strip("-")[-60:] or "image"
        dest = f"{IMAGE_DIR}/{owner_id}/{i}-{name}"
        out.append(dest)
        files[dest] = data
    return out, files


def cmd_post(args):
    head = " ".join(args.title.split())
    if not head:
        raise SystemExit("board.py: a post needs a title")
    if len(head) > MAX_CHARS:
        raise SystemExit(f"board.py: the title has {len(head)} characters; it holds at most {MAX_CHARS}. "
                         "Put the rest in --body.")
    if args.until:
        try:
            datetime.strptime(args.until, "%Y-%m-%d")
        except ValueError:
            raise SystemExit("board.py: --until takes a date, YYYY-MM-DD")
    body = Path(args.body_file).read_text(encoding="utf-8") if args.body_file else (args.body or "")
    item = {"id": "b" + new_id()[1:], "title": head, "author": author(args.persona, args.session_title), "created_at": now_iso()}
    if body.strip():
        item["body"] = body.strip()
    files = {}
    if args.image:
        item["images"], files = stage_images(item["id"], args.image)
    if args.pin:
        item["pinned"] = True
    for key in ("until", "repo", "link"):
        if getattr(args, key):
            item[key] = getattr(args, key)
    change_board(registry_main(), lambda items: items.append(item), f"board: post {item['id']}\n\n{head}", lambda: files)
    print(item["id"])


def cmd_pin(args):
    def pin(items):
        it = find(items, args.id)
        if args.cmd == "pin":
            it["pinned"] = True
        else:
            it.pop("pinned", None)
    change_board(registry_main(), pin, f"board: {args.cmd} {args.id}")
    print(f"{args.cmd}ned {args.id}")


def cmd_comment(args):
    main = registry_main()
    find(board_on(main)["items"], args.id)
    text = args.text.strip()
    if not text:
        raise SystemExit("board.py: a comment needs text")
    note, files = note_of(about(args.id), text, author(args.persona, args.session_title)), {}
    if args.image:
        note["images"], files = stage_images(note["id"], args.image)
    main.save(lambda: {NOTES_PATH: appended(main.read(NOTES_PATH), note), **files},
              f"note: {about(args.id)}\n\n{text[:200]}")
    print(note["id"])


def cmd_retire(args):
    main = registry_main()
    who = author(args.persona)
    reason = (args.reason or "").strip()
    notes = [note_of(about(args.id), "Retired: " + reason, who)] if reason else []

    def retire(items):
        it = find(items, args.id)
        it["done"] = True
        it["done_at"] = now_iso()
    change_board(main, retire, f"board: retire {args.id}",
                 lambda: {NOTES_PATH: appended(main.read(NOTES_PATH), *notes)} if notes else {})
    print(f"retired {args.id}")


def cmd_show(args):
    if args.file:
        doc = parse(Path(args.file).read_text(encoding="utf-8"))
        if doc is None:
            raise SystemExit(f"board.py: {args.file} is not a board")
        items = order(doc["items"] if args.all else live(doc["items"]))
        for it in items:
            print(line(it) + ("  [retired]" if it.get("done") else ""))
        return
    main = registry_main()
    doc = board_on(main)
    if not doc["items"]:
        print("The board is empty.")
        return
    items = order(doc["items"] if args.all else live(doc["items"]))
    notes, bad = [], 0
    for raw in lines(main.read(NOTES_PATH)):
        try:
            notes.append(json.loads(raw))
        except ValueError:
            bad += 1
    if bad:
        print(f"board.py: {bad} line(s) of {NOTES_PATH} could not be read, so replies may be missing", file=sys.stderr)

    def thread(about_, depth):
        for n in sorted((n for n in notes if n.get("about") == about_), key=lambda n: n.get("at", "")):
            print(f"{'  ' * depth}  {n.get('at', '')[:16]} {n.get('persona') or n.get('author', '')}: {n.get('text', '')}")
            thread(f"note:{n.get('id')}", depth + 1)
    if not items:
        print("No live posts.")
    for it in items:
        print(line(it) + ("  [retired]" if it.get("done") else ""))
        thread(about(it["id"]), 1)


def main(argv):
    import argparse
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("show"); s.add_argument("--all", action="store_true"); s.add_argument("--file")
    persona = {"help": "who signs: a program name (sessions), portable:<agent>, or owner; "
                          "default $WEB_TOOLS_PERSONA, else the session alone"}
    p = sub.add_parser("post"); p.add_argument("title")
    p.add_argument("--body"); p.add_argument("--body-file"); p.add_argument("--image", action="append")
    p.add_argument("--pin", action="store_true")
    title = {"help": "the session's title, shown as a worker session's name"}
    p.add_argument("--until"); p.add_argument("--repo"); p.add_argument("--link"); p.add_argument("--persona", **persona)
    p.add_argument("--session-title", **title)
    for name in ("reply", "comment"):
        c = sub.add_parser(name); c.add_argument("id"); c.add_argument("text"); c.add_argument("--image", action="append")
        c.add_argument("--persona", **persona); c.add_argument("--session-title", **title)
    r = sub.add_parser("retire"); r.add_argument("id"); r.add_argument("--reason"); r.add_argument("--persona", **persona)
    for name in ("pin", "unpin"):
        sub.add_parser(name).add_argument("id")
    args = ap.parse_args(argv)
    {"show": cmd_show, "post": cmd_post, "reply": cmd_comment, "comment": cmd_comment, "retire": cmd_retire,
     "pin": cmd_pin, "unpin": cmd_pin}[args.cmd](args)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
