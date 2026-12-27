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
meaning for **show**"). The printed block leads with the cue, bold kept, in place of the text.

An entry may carry `kind`, which request the owner made: `find` when the ask
seeks one particular item, `dish` when it seeks what exists on one topic, with
no single target. `add --kind` writes it; an entry without one predates the
field. The registry's sessions/tools/questions.py, which sorts each owner
prompt as a question, a find or a dish, writes the same field on the finds it
logs for asks no session logged.

Usage:
  finds.py add <text> --ask <owner's words> [--cue CUE] [--kind find|dish]
               [--hit KIND URL [TITLE]]...
               [--glyph KIND-INDEX=EMOJI] [--standing SEAT]
               [--asked-title T] [--session SHORT] [--at TIME] [--dry-run]
  finds.py again <id> [--hit KIND URL [TITLE]]... [--dry-run]
  finds.py show <id>
  finds.py harvest --since YYYY-MM-DD [--all] [--json]

`add` gives the entry `n`, one past the highest index on main, which the
floor panel shows as F<n>; it is written once and never renumbered.

`harvest` reads the session archive in the registry checkout and lists the
owner's find-shaped asks (FIND_PATTERNS) since a date, each with the session's
answer, marking those Finds already holds; it writes nothing. A chosen one is
logged with `add --session SHORT --at TIME`, so the entry names the session
and time it was asked in rather than the harvesting session's.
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
from pathlib import Path

for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8")

LIST = "lists/finds.json"
LIST_URL = "https://mehrlander.github.io/web-tools/app/?floor=finds"
KINDS = ("session", "chat", "inquiry", "task", "branch", "pr", "commit", "file", "page")
KIND_OF_ASK = ("find", "dish")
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
        # Bytes, not text: a text pipe on Windows turns each LF into CRLF, and
        # hash-object --stdin applies no .gitattributes conversion.
        blob = subprocess.run(["git", "-C", repo, "hash-object", "-w", "--stdin"], input=body.encode("utf-8"),
                              capture_output=True, check=True).stdout.decode().strip()
        with tempfile.TemporaryDirectory() as tmp:
            env = {"GIT_INDEX_FILE": os.path.join(tmp, "index")}
            git(repo, "read-tree", tip, env=env)
            git(repo, "update-index", "--add", "--cacheinfo", f"100644,{blob},{LIST}", env=env)
            tree = git(repo, "write-tree", "--missing-ok", env=env).stdout.strip()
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
    named = cue if cue and "**" in cue else f"**{cue or entry['text']}**"
    head = f"📌 [{'Updated' if again else 'Logged'} Finds]({LIST_URL}): {named}"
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


# ── harvest: find-shaped asks in the session archive ─────────────────────────

# What makes an owner's prompt find-shaped, matched case-insensitively anywhere
# in it. One list, so widening the net is one line.
FIND_PATTERNS = [
    r"\bwhich session\b",
    r"\bwhere did (?:we|i|you)\b",
    r"\bdo we (?:have|already have)\b",
    r"\bdid \S+(?: \S+){0,4} land\b",
    r"\bcan you (?:find|point (?:me )?to|locate|dig up)\b",
    r"\bis there (?:a|an|any)\b.{0,80}?\bfor\b",
]
FIND_RE = re.compile("|".join(f"(?:{p})" for p in FIND_PATTERNS), re.I | re.S)
TRIM = 300
NOISE = re.compile(r"`?Stop hook|Quiet (?:idle prod|check-in)|\*\*Recap\b", re.I)
ENDED = re.compile(r'"ended":\s*"([^"]+)"')


def since_date(text):
    try:
        datetime.strptime(text, "%Y-%m-%d")
    except ValueError:
        raise argparse.ArgumentTypeError(f"not a YYYY-MM-DD date: {text!r}")
    return text


def iso(text):
    """A time as the Z-suffixed ISO form the list keeps."""
    try:
        t = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        raise SystemExit(f"finds.py: --at takes an ISO 8601 time: {text!r}")
    if t.tzinfo is None:
        t = t.replace(tzinfo=timezone.utc)
    return t.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def trim(text, n=TRIM):
    text = " ".join(str(text or "").split())
    return text if len(text) <= n else text[: n - 1].rstrip() + "…"


def shards_module(repo):
    """The registry's sessions/tools/shards.py, imported by path: every record
    is read through its load(), which assembles a sharded record."""
    import importlib.util
    path = Path(repo) / "sessions" / "tools" / "shards.py"
    if not path.is_file():
        raise SystemExit(f"finds.py: {path} is missing; harvest needs the registry checkout")
    spec = importlib.util.spec_from_file_location("registry_shards", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def is_owner(prompt):
    """A prompt the owner typed, not a task notification or a system turn."""
    line = prompt.get("line") or {}
    origin = prompt.get("origin") or (line.get("origin") or {}).get("kind") or line.get("turnOrigin")
    if origin and str(origin).replace("-", "_") not in ("human",):
        return False
    if line.get("renderedRole") == "system":
        return False
    return not str(prompt.get("text") or "").lstrip().startswith("<")


# Antigravity stores what the owner typed inside this tag, with IDE metadata
# after it, so its prompts would read as system turns.
USER_REQUEST = re.compile(r"\s*<USER_REQUEST>(.*?)</USER_REQUEST>", re.S)


def owner_prompts(rec):
    """The prompts the owner typed, as typed, that carry a time. A Codex or
    Antigravity run whose `kind` is not `user` is a helper's and has none."""
    if str(rec.get("format") or "").startswith("local-conversation/") and (rec.get("kind") or "user") != "user":
        return []
    prompts = rec.get("prompts") or []
    if rec.get("engine") == "antigravity":
        prompts = [{**p, "text": m.group(1).strip()} if (m := USER_REQUEST.match(str(p.get("text") or ""))) else p
                   for p in prompts]
    return [p for p in prompts if is_owner(p) and p.get("at")]


def seats(*roots):
    """Standing sessions' seats, by claude.ai session key, from .web-tools.json."""
    out = {}
    for root in roots:
        if not root:
            continue
        try:
            programs = json.loads((Path(root) / ".web-tools.json").read_text(encoding="utf-8")).get("programs") or []
        except (OSError, ValueError):
            continue
        for p in programs:
            key = str(p.get("session") or "").partition("_")[2]
            if key and (p.get("label") or p.get("name")) and key not in out:
                out[key] = p.get("label") or p.get("name")
    return out


def records(repo, since):
    """Every record whose `ended` is on or after `since`, assembled. A record's
    `ended` is read from the head of its file first, so a record that ended
    earlier is never assembled; a file whose head does not show it is loaded."""
    shards = shards_module(repo)
    month = since[:7]
    for path in sorted((Path(repo) / "sessions").glob("[0-9][0-9][0-9][0-9]/[0-9][0-9]/*.json")):
        if path.parent.parent.name + "-" + path.parent.name < month[:4] + "-00":
            continue
        with open(path, encoding="utf-8", errors="replace") as fh:
            m = ENDED.search(fh.read(65536))
        if m and m.group(1)[:10] < since:
            continue
        rec = shards.load(path, root=repo)
        if str(rec.get("ended") or "")[:10] < since:
            continue
        yield rec


def answer(prompt, prompts, replies):
    """The session's reply to a prompt: of its replies before the owner's next
    prompt, the longest, since a turn's answer outweighs its progress lines and
    the Stop-hook and idle-prod notes that can follow it."""
    at = prompt["at"]
    nxt = min((p["at"] for p in prompts if p["at"] > at), default="\uffff")
    turn = [str(r.get("text") or "").strip() for r in replies if at < str(r.get("at") or "") < nxt]
    said = [t for t in turn if not NOISE.match(t)] or turn
    return max(said, key=len, default="")


def logged_by(items):
    asks = [" ".join(str(it.get("ask") or "").split()).lower() for it in items]
    asks = [a for a in asks if a]
    times = [(str(it.get("session") or ""), str((it.get("asked") or {}).get("at") or "")[:16]) for it in items]

    def logged(short, at, text):
        norm = " ".join(text.split()).lower()
        if any(a == norm or (len(a) >= 20 and (a in norm or norm in a)) for a in asks):
            return True
        return any(s and s == short and t and t == at[:16] for s, t in times)
    return logged


def harvest(repo, since, items):
    seat_of = seats(repo, Path(__file__).resolve().parents[2])
    logged = logged_by(items)
    out = []
    for rec in records(repo, since):
        short = str(rec.get("short") or rec.get("session_id") or "")[:16]
        key = (re.search(r"session_([A-Za-z0-9]+)", str(rec.get("agent_session") or "")) or [None, ""])[1]
        standing = seat_of.get(key, "")
        prompts = owner_prompts(rec)
        opening = prompts[0]["text"] if prompts and rec.get("engine") == "antigravity" else rec.get("opening_ask")
        name = (f"{standing} standing session" if standing
                else trim(rec.get("title") or opening or "Session " + short, 70))
        replies = rec.get("replies") or []
        for p in prompts:
            text = str(p.get("text") or "")
            if p["at"][:10] < since or not FIND_RE.search(text):
                continue
            at = iso(p["at"])
            out.append({"day": at[:10], "time": at[11:16], "at": at, "session": short,
                        "name": name, "standing": standing, "title": trim(rec.get("title") or "", 120),
                        "ask": trim(text), "reply": trim(answer(p, prompts, replies)),
                        "logged": logged(short, at, text)})
    out.sort(key=lambda c: c["at"])
    return out


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--repo", help="the registry checkout, when the search would not find it")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("add", "again"):
        p = sub.add_parser(name)
        p.add_argument("text" if name == "add" else "id")
        p.add_argument("--hit", nargs="+", action="append", metavar="KIND URL [TITLE]")
        p.add_argument("--glyph", action="append", metavar="N=EMOJI")
        # Where the thing found stands is no longer recorded (the owner,
        # 2026-12-15). The flag is still accepted so an older call logs its
        # find, and is ignored with a note.
        p.add_argument("--found", help=argparse.SUPPRESS)
        p.add_argument("--dry-run", action="store_true")
    a = sub.choices["add"]
    a.add_argument("--ask", required=True, help="the owner's words")
    a.add_argument("--cue", help="the phrase the Finds tab shows, key word(s) in **bold**")
    a.add_argument("--kind", choices=KIND_OF_ASK,
                   help="which request it was: find (one particular item) or dish (what exists on one topic)")
    a.add_argument("--standing", help="the asking session's seat, for a standing session")
    a.add_argument("--asked-title", help="the asking session's title")
    a.add_argument("--session", help="the asking session's short id (default: this session)")
    a.add_argument("--at", help="when the owner asked, ISO 8601 (a harvested find's prompt time)")
    s = sub.add_parser("show"); s.add_argument("id")
    h = sub.add_parser("harvest", help="list find-shaped owner asks from the session archive")
    h.add_argument("--since", required=True, type=since_date, metavar="YYYY-MM-DD")
    h.add_argument("--all", action="store_true", help="include asks Finds already holds")
    h.add_argument("--json", action="store_true")
    args = ap.parse_args(argv)

    if args.cmd == "harvest":
        repo = find_store(args.repo)
        cands = harvest(repo, args.since, read(repo)["items"])
        shown = cands if args.all else [c for c in cands if not c["logged"]]
        if args.json:
            print(json.dumps(shown, ensure_ascii=False, indent=2))
            return
        print(f"{len(cands)} find-shaped asks since {args.since}, {sum(c['logged'] for c in cands)} already in Finds"
              + ("" if args.all else f"; showing the {len(shown)} not logged"))
        for c in shown:
            print()
            print(f"{c['day']} {c['time']} · {c['session']} · {c['name']}" + (" · logged" if c["logged"] else ""))
            print(f"  ask:   {c['ask']}")
            print(f"  reply: {c['reply'] or '(no reply)'}")
            print(f"  log:   finds.py add <text> --ask <words> --session {c['session']} --at {c['at']}"
                  + (f" --standing {c['standing']}" if c["standing"] else ""))
        return

    if args.cmd == "show":
        repo = find_store(args.repo)
        entry = next((it for it in read(repo)["items"] if it.get("id") == args.id), None)
        if not entry:
            raise SystemExit(f"finds.py: no entry {args.id} on main")
        print(block(entry))
        return

    if args.found:
        print("finds.py: --found is no longer recorded; ignored", file=sys.stderr)
    hits = parse_hits(args.hit, args.glyph)
    if args.cmd == "add":
        if not args.text.strip() or not args.ask.strip():
            raise SystemExit("finds.py: a find needs its text and the owner's ask")
        session = args.session.strip() if args.session else os.environ.get("CLAUDE_CODE_SESSION_ID", "")[:8]
        entry = {"id": "", "text": args.text.strip(), "note": note_of(hits), "hits": hits,
                 "session": session, "created_at": now(), "ask": args.ask.strip()}
        cue = (args.cue or "").strip()
        lead = {"cue": cue} if cue else {}
        if args.kind:
            entry["kind"] = args.kind
        entry = {"id": entry["id"], "text": entry["text"], **lead, **{k: v for k, v in entry.items() if k not in ("id", "text")}}
        asked = {k: v for k, v in (("title", args.asked_title), ("standing", args.standing),
                                   ("at", iso(args.at) if args.at else None)) if v}
        if asked:
            entry["asked"] = asked
        if args.dry_run:
            entry["id"] = "f-" + slug(entry["text"])
            print(block(entry))
            return
        repo = find_store(args.repo)

        def change(doc):
            entry["id"] = new_id(doc["items"], entry["text"])
            # The find's index (F<n> on the floor panel): one past the highest
            # on main, written once and never renumbered.
            n = max((it["n"] for it in doc["items"] if isinstance(it.get("n"), int)), default=0) + 1
            doc["items"].insert(0, {"id": entry["id"], "n": n, **{k: v for k, v in entry.items() if k != "id"}})
            return doc["items"][0]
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
        return entry
    if args.dry_run:
        entry = change(read(repo))
        print(block(entry, again=True))
        return
    print(block(write(repo, change, f"finds: again {args.id}"), again=True))


if __name__ == "__main__":
    main(sys.argv[1:])
