#!/usr/bin/env python3
"""inquiry_check.py: find related inquiry records and list where records disagree with GitHub.

An inquiry record is a Markdown or JSON file in inquiries/ (the inquiries skill,
skills/inquiries/SKILL.md, states its format; inquiry_text.py reads the JSON one
as that Markdown). This script reads those files and
prints plain, sorted text, so two runs on the same tree and the same GitHub
state print the same lines.

    inquiry_check.py related <term>...        rank records by the terms: words, paths, PR numbers
    inquiry_check.py state [--days N]         list each open record's problems
    inquiry_check.py state --offline          the same, without asking GitHub
    inquiry_check.py mint <slug>              print a new record id, <slug>-<6 random [a-z0-9]>
    inquiry_check.py pending <session>        list the drafts that session keeps and the Next: steps naming it
    inquiry_check.py queue                    group open records' next steps by the actor each names

A term with a "/" or a file extension is a path; a term of digits, optionally
after "#", is a pull request number; anything else is a word. `related` scores a
record 3 for a term in its title, 2 in its Goal line, 3 for a PR its Landing
names, 2 for a path the record names, and 1 for a term anywhere in its Related
section, and prints records with a score above 0, highest first.

`state` reports, for each open record:
  goal       no "Goal:" in the text above the first section
  next       the last Progress log entry has no "Next:"
  stale      the last Progress log entry is older than --days (default 3)
  date       a log entry's date is no day of the calendar
  heading    a section heading outside the skill's list, or out of its order
  pr         a Landing line whose stated state for a web-tools PR (open,
             draft, merged, closed) disagrees with GitHub
  branch     a branch: value GitHub does not have, or whose pull request has
             merged or closed
  link       a relative link to a record that is not among the inquiry records
  reciprocal a record this one's Related names that never links back
  call       an open user call whose inquiry_record names this record, in
             user-calls/ beside inquiries/, that its Decisions section does not
             list by id
--offline skips the pr and branch checks. Where GitHub cannot be read, `state`
says so, with the reason, and goes on without them. After the open records, `state`
lists each draft record with its program and the date and age of its last log
entry, then each seed, an idea logged before it is a question for an inquiry,
with the same two. A seed is checked for nothing and names no next step, so
`queue` and `pending` pass over it.

A record's program: names a program in .web-tools.json; that program's
`session`, its standing session, keeps the record. `pending` takes a session id
as `session_<id>`, `cse_<id>` or the bare `<id>`, and prints one line per draft
record whose program's standing session is that session, then one per open
record whose current Next: names it: by id, or as "the <Program> standing
session" for the program whose `session` it is. A named role, an entry of that
file's `standing` list, is named by a step that opens with its label or name,
accents aside. The inquiry-pending SessionStart hook prints the same set. Exit
status is 0 whatever it finds, and 2 where there is no folder of records to
look in.

Every command reads the working tree, so a record being edited is read as it
stands. A long-lived session's checkout can be days behind, and its records
then name steps already taken; `pending --main` reads the records on
origin/main instead, as main_records() does for the hooks: fetched first where
that takes under MAIN_WAIT seconds, else as last fetched, else the working
tree. It moves refs/remotes/origin/main and leaves the branch, the index and
the working tree alone.
"""
import argparse
import json
import os
import re
import secrets
import string
import subprocess
import sys
import time
import unicodedata
from datetime import date
from pathlib import Path

# A hook loads this file by its path, which leaves its folder off sys.path.
sys.path.append(str(Path(__file__).resolve().parent))
sys.path.append(str(Path(__file__).resolve().parent.parent / "hooks"))
from inquiry_text import as_markdown, chosen  # noqa: E402
try:
    import script_guide  # noqa: E402
except ImportError:
    script_guide = None  # copied without skills/hooks, --help is argparse's

REPO = "mehrlander/web-tools"
SECTIONS = ["Where things stand", "Questions", "Starting material", "Prior discussion",
            "Positions", "Decisions", "Landing", "Related", "Progress log"]
PR_LINK = re.compile(r"github\.com/(mehrlander/[\w.-]+)/pull/(\d+)")
PR_TEXT = re.compile(r"(?:\bweb-tools#|\bPR |(?<![\w-])#)(\d{3,5})\b")
MD_LINK = re.compile(r"\[([^\]]*)\]\(([^)\s]+)\)")
STATE = re.compile(r"\b(merged|closed|open draft|open|draft)\b", re.I)
REL = re.compile(r"\]\(([\w.-]+-[0-9a-z]{6})\.(?:md|json)\)")
PATH = re.compile(r"`([\w./-]+/[\w.-]+)`|github\.com/mehrlander/[\w.-]+/blob/[^/\s)]+/([^\s)#]+)")
DATE = re.compile(r"^- (\d{4}-\d{2}-\d{2})")
MAIN_WAIT = 2.0  # seconds main_records() may take in all; the hooks that call it are stopped at 5
GH_WAIT = 30     # seconds one question to GitHub may take
READ_SHARE = 0.5 # of those, the seconds the fetch leaves for reading the records


def inquiry_dir(root):
    """A store's inquiry folder: inquiries/ at its root, else tracker/inquiries/,
    where records lived until the move out of tracker/ (2026-12-09)."""
    root = Path(root)
    new = root / "inquiries"
    return new if new.is_dir() or not (root / "tracker" / "inquiries").is_dir() else root / "tracker" / "inquiries"


def has_store(p):
    return (p / "inquiries").is_dir() or (p / "tracker" / "inquiries").is_dir()


def tracker_checkouts(root):
    """Inquiry stores beside a checkout or under an estate, without walking its contents.

    Git boundaries distinguish a container's main and worktrees/<task> from
    folders with those names inside a checkout. Installed skills have no
    dependency on the public repository's Python helpers.
    """
    root = Path(root).resolve()
    boundary = next((p for p in (root, *root.parents) if (p / ".git").exists()), None)
    estate = root
    if boundary:
        container = (boundary.parent.parent if boundary.parent.name == "worktrees"
                     else boundary.parent if boundary.name == "main" else None)
        if container and not any((p / ".git").exists() for p in (container, *container.parents)):
            estate = container.parent
        else:
            estate = boundary.parent
    # Select one private store by the estate's checkout order. Retained public
    # trackers and independent legacy clones must not duplicate current work.
    for parent in dict.fromkeys((estate, root.parent)):
        private = parent / "web-tools-private"
        choices = ([] if (private / ".git").exists() else [private / "main"])
        choices.extend((parent / "web-tools-private-main", private))
        for candidate in choices:
            if has_store(candidate):
                return [candidate.resolve()]
    cands = [root]
    try:
        children = sorted(p for p in root.iterdir() if p.is_dir() and not p.is_symlink()
                          and p.name not in ("_archive", "archive", "worktrees", "tracker")
                          and not p.name.startswith(".workspace-migration-"))
    except OSError:
        children = []
    for child in children:
        if not (child / ".git").exists():
            cands.append(child / "main")
        cands.append(child)
    return list(dict.fromkeys(p.resolve() for p in cands if has_store(p)))


def root_dir(given):
    if given:
        return Path(given)
    r = subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True)
    top = Path(r.stdout.strip()) if r.returncode == 0 else Path.cwd()
    found = tracker_checkouts(top)
    return found[0] if found else top


def front_value(v):
    """A front matter value: without the quotes around it or a comment after it,
    and with a # that is part of a word or of a quoted text."""
    v = v.strip()
    m = re.match(r"""(["'])(.*)\1\s*(?:#.*)?$""", v)
    return m.group(2) if m else re.split(r"(?:^|\s)#", v, maxsplit=1)[0].strip()


def day(line):
    """(the date a log entry opens with, as written; that day, or None where it
    is none, as 2026-02-30 is), or (None, None) for an entry with no date."""
    m = DATE.match(line)
    try:
        return (m.group(1), date.fromisoformat(m.group(1))) if m else (None, None)
    except ValueError:
        return m.group(1), None


def parse_text(text, name):
    text = as_markdown(text)
    m = re.match(r"^---\n(.*?)\n---\n", text, re.S)
    front = {}
    if m:
        for line in m.group(1).splitlines():
            if ":" in line:
                k, v = line.split(":", 1)
                front[k.strip()] = front_value(v)
    sections, current = {}, "_intro"
    order = []
    for line in text[m.end() if m else 0:].splitlines():
        if line.startswith("## "):
            current = line[3:].strip()
            order.append(current)
            sections.setdefault(current, [])
        else:
            sections.setdefault(current, []).append(line)
    goal = next((l[l.index("Goal:"):] for l in sections.get("_intro", []) if "Goal:" in l), "")
    # An entry runs on over the lines under it, and its Next: may be on any.
    log = []
    for line in sections.get("Progress log", []):
        if line.startswith("- "):
            log.append(line)
        elif log and line.strip():
            log[-1] += " " + line.strip()
    return {"id": front.get("id", Path(name).stem), "file": name, "front": front, "text": text,
            "title": front.get("title", ""), "goal": goal, "order": order,
            "sections": {k: "\n".join(v) for k, v in sections.items()}, "log": log}


def open_calls(root):
    """The open user calls in the checkout's user-calls/ folder that name an
    inquiry record, as {record id: [call id, ...]}."""
    out = {}
    for f in sorted((root / "user-calls").glob("*.json")):
        try:
            c = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(c, dict) or c.get("status") != "open":
            continue
        rid = str(c.get("inquiry_record") or "").split("#", 1)[0]
        if rid:
            out.setdefault(rid, []).append(str(c.get("id") or f.stem))
    return out


def parsed(name, read):
    """[the record], or [] with a line on stderr for one that does not parse."""
    try:
        return [parse_text(read(), name)]
    except (KeyError, TypeError, ValueError) as e:
        print(f"inquiry_check: {name} is left out, as it could not be read: {e}", file=sys.stderr)
        return []


def records(root):
    d = inquiry_dir(root)
    names = chosen(p.name for p in d.iterdir() if p.is_file()) if d.is_dir() else []
    return [r for n in names for r in parsed(n, lambda: (d / n).read_text(encoding="utf-8"))]


def main_records(root, deadline=None):
    """The records on the store's origin/main, or records(root) where that cannot
    be read by `deadline` (time.monotonic(); default MAIN_WAIT seconds from now).
    A fetch that outlasts its share is left to finish in the background, for the
    next call to read, since stopping it could leave a partial pack behind."""
    root = Path(root)
    deadline = time.monotonic() + MAIN_WAIT if deadline is None else deadline
    if not (root / ".git").exists():
        return records(root)
    # A caller's own GIT_DIR and the like would point these commands elsewhere.
    env = {k: v for k, v in os.environ.items()
           if k not in ("GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY")}
    env["GIT_TERMINAL_PROMPT"] = "0"
    git = ["git", "-c", "gc.auto=0", "-c", "maintenance.auto=false", "-C", str(root)]

    def read(*args, data=None):
        return subprocess.run([*git, *args], input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                              env=env, check=True, timeout=max(0.1, deadline - time.monotonic())).stdout

    left = deadline - time.monotonic() - READ_SHARE
    if left > 0:
        try:
            subprocess.Popen(["timeout", "90", *git, "fetch", "-q", "--no-tags", "--no-write-fetch-head", "origin",
                              "+refs/heads/main:refs/remotes/origin/main"], env=env, start_new_session=True,
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).wait(left)
        except (OSError, subprocess.SubprocessError):
            pass
    try:
        # One commit for both reads, as a fetch may still be moving the ref.
        tip = read("rev-parse", "-q", "--verify", "refs/remotes/origin/main^{commit}").decode().strip()
        listed = chosen(read("ls-tree", "-z", "--name-only", tip, "inquiries/", "tracker/inquiries/")
                        .decode("utf-8", "replace").split("\0"))
        listed = [p for p in listed if p.startswith("inquiries/")] or listed
        out = read("cat-file", "--batch", data="".join(f"{tip}:{p}\n" for p in listed).encode())
        recs, at = [], 0
        for p in listed:
            end = out.index(b"\n", at)
            size = int(out[at:end].split()[2])
            body = out[end + 1:end + 1 + size].decode("utf-8", "replace").replace("\r\n", "\n")
            recs += parsed(p.rsplit("/", 1)[-1], lambda: body)
            at = end + size + 2
        return recs or records(root)
    except (OSError, ValueError, IndexError, subprocess.SubprocessError):
        return records(root)


def prs_in(text):
    """PR numbers a text names in mehrlander/web-tools, by link or as #n, web-tools#n, PR n."""
    out = {int(n) for repo, n in PR_LINK.findall(text) if repo == REPO}
    out |= {int(n) for n in PR_TEXT.findall(re.sub(r"https?://\S+", "", text))}
    return out


def kind(term):
    t = term.lstrip("#")
    if t.isdigit():
        return "pr", int(t)
    if "/" in term or re.search(r"\.\w{1,5}$", term):
        return "path", term.strip("/")
    return "word", term.lower()


def related(recs, terms):
    rows = []
    for r in recs:
        score, why = 0, []
        paths = {a or b for a, b in PATH.findall(r["text"])}
        landing = prs_in(r["sections"].get("Landing", ""))
        rel = r["sections"].get("Related", "").lower()
        for term in terms:
            k, v = kind(term)
            if k == "pr":
                if v in landing:
                    score += 3; why.append(f"Landing #{v}")
                elif v in prs_in(r["text"]):
                    score += 1; why.append(f"names #{v}")
            elif k == "path":
                hits = sorted(p for p in paths if p == v or p.startswith(v.rstrip("/") + "/") or v in p)
                if hits:
                    score += 2; why.append("path " + hits[0])
            else:
                if v in r["title"].lower():
                    score += 3; why.append(f"title '{v}'")
                if v in r["goal"].lower():
                    score += 2; why.append(f"goal '{v}'")
                if v in rel:
                    score += 1; why.append(f"related '{v}'")
        if score:
            rows.append((-score, r["id"], score, r["front"].get("status", "?"), r["title"], why))
    rows.sort()
    return [{"id": i, "score": s, "status": st, "title": t, "why": w} for _, i, s, st, t, w in rows]


_cache = {}


class NoAnswer(Exception):
    """GitHub could not be read; why."""


def gh(path):
    """What GitHub has at `path`, or None where it says there is nothing. Any
    other failure raises NoAnswer: a branch nobody could look up is not gone."""
    if path not in _cache:
        try:
            r = subprocess.run(["gh", "api", path], capture_output=True, text=True, timeout=GH_WAIT)
            if r.returncode and "HTTP 404" not in r.stderr:
                raise NoAnswer((r.stderr.strip().splitlines() or [f"gh ended with {r.returncode}"])[-1])
            _cache[path] = json.loads(r.stdout) if r.returncode == 0 else None
        except subprocess.TimeoutExpired:
            raise NoAnswer(f"gh gave no answer in {GH_WAIT} seconds")
        except FileNotFoundError:
            raise NoAnswer("there is no gh here")
        except (OSError, ValueError) as e:
            raise NoAnswer(str(e))
    return _cache[path]


def pr_state(n):
    p = gh(f"repos/{REPO}/pulls/{n}")
    if not p:
        return None
    if p.get("merged_at"):
        return "merged"
    return "closed" if p.get("state") == "closed" else "open"


def claims(line):
    """(PR number, stated state) for each web-tools PR a Landing line states a
    state for. The PRs that open the line are its subject and take the first
    state word after them. Any other PR takes a state word only when one of the
    two words right after it is one ("PR 1506 closed", "#1564, merged"), so a
    PR named in passing ("based on #1562's branch. Open draft") is not read.
    PRs listed together with only commas or "and" between them share a state.
    Where a line states a PR's state twice, the later one counts."""
    def token(m):
        hit = PR_LINK.search(m.group(2))
        return f"\x00{hit.group(2)}\x00" if hit and hit.group(1) == REPO else m.group(1)
    text = MD_LINK.sub(token, line)
    text = PR_TEXT.sub(lambda m: f"\x00{m.group(1)}\x00", text)
    parts = text.split("\x00")
    out, pending = {}, []
    lead = re.fullmatch(r"\s*-\s*", parts[0]) is not None
    for i in range(1, len(parts), 2):
        pending.append(int(parts[i]))
        after = parts[i + 1] if i + 1 < len(parts) else ""
        if i + 2 < len(parts) and re.fullmatch(r"[\s,]*(and)?[\s,]*", after):
            continue
        near = " ".join(after.split()[:2])
        w = STATE.search(after if lead else near)
        if w:
            said = {"open draft": "open", "draft": "open"}.get(w.group(1).lower(), w.group(1).lower())
            out.update({n: said for n in pending})
        pending, lead = [], False
    return sorted(out.items())


def heading_problems(order):
    out, last = [], -1
    for h in order:
        base = next((s for s in SECTIONS if h == s or h.startswith(s + " (")), None)
        if base is None:
            out.append(f"heading: '## {h}' is not one of the skill's sections")
            continue
        i = SECTIONS.index(base)
        if i < last:
            out.append(f"heading: '## {h}' is out of order")
        last = max(last, i)
    return out


def session_key(sid):
    """The id after a session_ or cse_ prefix, so the two spellings match."""
    sid = (sid or "").strip()
    return sid.split("_", 1)[1] if re.fullmatch(r"(?:session|cse)_\w+", sid) else sid


def last_logged(r, today):
    """(date, age in days) of the record's last dated log entry, or (None, None)."""
    for line in reversed(r["log"]):
        said, when = day(line)
        if when:
            return said, (today - when).days
    return None, None


def keeper(r, progs):
    """The standing session of the record's program, or "" where none is declared."""
    name = r["front"].get("program", "")
    for p in progs or []:
        if name and p.get("name") == name and not p.get("role"):
            return str(p.get("session") or "")
    return ""


def drafts(recs, today, session=None, progs=None, status="draft"):
    """Draft records, or those at another `status`, the longest unlogged first; with session, only those its program's
    standing session keeps."""
    rows = []
    for r in recs:
        if r["front"].get("status") != status:
            continue
        if session is not None:
            who = keeper(r, progs)
            if not who or session_key(who) != session_key(session):
                continue
        when, age = last_logged(r, today)
        rows.append({"id": r["id"], "file": r["file"], "title": r["title"], "program": r["front"].get("program", ""),
                     "logged": when, "age": age})
    rows.sort(key=lambda x: (-(10**6 if x["age"] is None else x["age"]), x["id"]))
    return rows


UNCHANGED = re.compile(r"^unchanged\b[^;:.]*[;:.,]?\s*", re.I)
CONDITION = re.compile(r"^(?:then|until then|on take,|on a yes,|on \(?[a-z]\)?,)\s+", re.I)
ACTORS = [
    (re.compile(r"^(?:the )?owner\b", re.I), lambda m, r: "the owner"),
    (re.compile(r"^(?:[Tt]he )?([A-Z][\w-]*) standing session\b"), lambda m, r: m.group(1) + " standing session"),
    (re.compile(r"^the (?:name|record)\b", re.I), lambda m, r: "no one (a standing condition)"),
    (re.compile(r"^questions?\b.*\bstay open\b", re.I), lambda m, r: "no one (a standing condition)"),
    (re.compile(r"^(?:a|any|the) (?:worker|session)\b", re.I), lambda m, r: "any session"),
]


def next_step(r):
    """The record's current Next: text, following "unchanged" back to the step it repeats."""
    for line in reversed(r["log"]):
        if "Next:" not in line:
            continue
        text = line.split("Next:", 1)[1].strip()
        rest = UNCHANGED.sub("", text)
        if rest == text:
            return text
        if rest and not re.match(r"^(?:from|as in) the entry above\.?$", rest, re.I):
            return rest
    return ""


def fold(text):
    """Text without its accents, as names are compared here."""
    return "".join(c for c in unicodedata.normalize("NFKD", str(text)) if not unicodedata.combining(c))


def opener(step, progs):
    """The declared program or role a step opens with, by its label or name, as
    in "Fénéon cuts it" and "the DRS budget standing session", or None. Before
    "standing session" or "worker" in any case; by itself with a capital."""
    for p in progs or []:
        for name in {str(p.get("label") or ""), str(p.get("name") or "")} - {""}:
            n = re.escape(fold(name))
            if (re.match(rf"(?:the |an? )?{n} (?:standing session|worker)\b", fold(step), re.I)
                    or re.match(rf"(?:[Tt]he |[Aa]n? )?{re.escape(fold(name[:1].upper() + name[1:]))}\b", fold(step))):
                return p
    return None


def steps(r, text, progs=None):
    """[(actor, step)] for each step a Next: text names, the actor read from the step's start."""
    out = []
    for step in [t.strip() for t in re.split(r";\s+|\.\s+(?=[A-Z])", text) if t.strip()] or ["(no Next:)"]:
        step = CONDITION.sub("", step)
        actor, who = "unnamed actor", opener(step, progs)
        if who:
            label = str(who.get("label") or who.get("name"))
            out.append((label[:1].upper() + label[1:] + " standing session", step.rstrip(".")))
            continue
        for rx, name in ACTORS:
            m = rx.match(step)
            if m:
                actor = name(m, r); break
        out.append((actor, step.rstrip(".")))
    return out


def queue(recs, progs=None):
    """{actor: [(record id, step)]} for open records, one row per step their Next: names."""
    out = {}
    for r in recs:
        if r["front"].get("status") != "open":
            continue
        for actor, step in steps(r, next_step(r), progs):
            out.setdefault(actor, []).append((r["id"], step))
    return dict(sorted(out.items(), key=lambda kv: (-len(kv[1]), kv[0])))


MARKETPLACE_PROGRAMS = Path("~/.claude/plugins/marketplaces/web-tools/.web-tools.json")
SAVED_DECLARATIONS = "standing-declarations.json"   # skills/hooks/standing-sessions.py, THE SAVED DECLARATIONS
SESSION_REF = re.compile(r"\b(?:session|cse)_([A-Za-z0-9]+)")


def programs(environ=None, root=None):
    """The first available program declarations, or [] where none can be read,
    then the named roles of the same file's `standing` list, each marked `role`.
    WEB_TOOLS_PROGRAMS is authoritative; otherwise prefer the canonical private
    store, with record-root, public and plugin copies as legacy fallbacks. Beside
    each, the copy standing-sessions.py saved from GitHub's main comes first: the
    checkout's own manifest is as old as its last pull, and a role may have passed
    to another session since."""
    environ = environ if environ is not None else {}
    given = environ.get("WEB_TOOLS_PROGRAMS")
    paths = [Path(given).expanduser()] if given else [
        *([Path(root) / ".web-tools.json"] if root else []),
        Path(__file__).resolve().parent.parent.parent / ".web-tools.json",
        MARKETPLACE_PROGRAMS.expanduser(),
    ]
    if not given:
        base = root or environ.get("CLAUDE_PROJECT_DIR") or Path.cwd()
        # Programs moved to the private store. A stale plugin must not replace
        # the current standing session with its older declaration.
        paths = [repo / ".web-tools.json" for repo in tracker_checkouts(base)] + paths
        paths = [p for path in paths for p in (path.parent / ".git" / SAVED_DECLARATIONS, path)]
    for path in paths:
        try:
            said = json.loads(path.read_text(encoding="utf-8"))
            found = [p for p in said.get("programs") or [] if isinstance(p, dict)]
            roles = [{**p, "role": True} for p in said.get("standing") or [] if isinstance(p, dict)]
        except (OSError, ValueError, AttributeError):
            continue
        if found or given:
            return found + roles
    return []


def held_by(session, progs):
    """The programs and roles whose standing session is this session."""
    key = session_key(session)
    return [p for p in progs or [] if key and session_key(str(p.get("session") or "")) == key and p.get("name")]


def names_session(r, text, session, progs=None):
    """Whether a Next: text names the session: by id (session_, cse_, or a claude.ai/code
    link), as "the <Program> standing session" where the program is the session's, or
    in a step that opens with the role it holds."""
    key = session_key(session)
    if not key or not text:
        return False
    if key in SESSION_REF.findall(text):
        return True
    parts = steps(r, text)
    for mine in held_by(session, progs):
        if mine.get("role"):
            if any(opener(step, [mine]) for _, step in parts):
                return True
            continue
        name = re.escape(str(mine["name"]))
        if re.search(r"\b" + name + r" standing session\b", text, re.I):
            return True
        if any(re.match(r"(?:an? |the )?" + name + r"(?: worker)?\b", step, re.I) for _, step in parts):
            return True
    return False


def shorten(text, n):
    text = " ".join(text.split())
    if len(text) <= n:
        return text
    cut = text[:n].rsplit(" ", 1)[0].rstrip(",;:")
    return cut + "…"


def nexts(recs, session, progs):
    """Open records whose current Next: names the session, with each record's Goal and Next."""
    rows = []
    for r in recs:
        if r["front"].get("status") != "open":
            continue
        text = next_step(r)
        if names_session(r, text, session, progs):
            goal = re.sub(r"^Goal:\s*", "", r["goal"]).strip()
            rows.append({"id": r["id"], "file": r["file"], "title": r["title"], "goal": goal, "next": text})
    return rows


def pending(recs, today, session, progs):
    """What waits on the session: drafts its program keeps, then open records whose Next: names it."""
    return {"drafts": drafts(recs, today, session=session, progs=progs), "next": nexts(recs, session, progs)}


def age_text(row):
    if row["logged"] is None:
        return "no dated log entry"
    return f"last log entry {row['logged']}, {row['age']} day{'' if row['age'] == 1 else 's'} ago"


def state(recs, days, offline, today, calls=None):
    calls = calls or {}
    ids = {r["id"] for r in recs}
    links = {r["id"]: set(REL.findall(r["text"])) - {r["id"]} for r in recs}
    named = {r["id"]: set(REL.findall(r["sections"].get("Related", ""))) - {r["id"]} for r in recs}
    report = {}
    for r in recs:
        if r["front"].get("status") != "open":
            continue
        probs = []
        if not r["goal"]:
            probs.append("goal: no 'Goal:' above the first section")
        if r["log"]:
            last = r["log"][-1]
            if "Next:" not in last:
                probs.append("next: the last log entry has no 'Next:'")
            said, when = day(last)
            if when and (today - when).days > days:
                probs.append(f"stale: last log entry {said}, over {days} days ago")
            probs += [f"date: {said} is not a date" for said, when in map(day, r["log"]) if said and not when]
        else:
            probs.append("next: no Progress log entries")
        probs += heading_problems(r["order"])
        for target in sorted(links[r["id"]]):
            if target not in ids:
                name = target + (".md" if f"]({target}.md)" in r["text"] else ".json")
                probs.append(f"link: {name} is not among the inquiry records")
            elif target in named[r["id"]] and r["id"] not in links[target]:
                probs.append(f"reciprocal: {target} does not link back")
        listed = r["sections"].get("Decisions", "")
        for cid in calls.get(r["id"], []):
            if cid not in listed:
                probs.append(f"call: open user call {cid} names this record; ## Decisions does not list it")
        if not offline:
            for line in r["sections"].get("Landing", "").splitlines():
                for n, said in claims(line):
                    real = pr_state(n)
                    if real and real != said and not (said == "closed" and real == "merged"):
                        probs.append(f"pr: #{n} stated {said}, GitHub says {real}")
            b = r["front"].get("branch")
            if b:
                if gh(f"repos/{REPO}/branches/{b}") is None:
                    probs.append(f"branch: {b} is not on GitHub")
                else:
                    pulls = gh(f"repos/{REPO}/pulls?state=all&head=mehrlander:{b}") or []
                    if pulls and all(p.get("state") == "closed" for p in pulls):
                        probs.append(f"branch: {b}'s pull request #{pulls[0]['number']} is closed or merged")
        if probs:
            report[r["id"]] = sorted(set(probs))
    return report


def parser():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--root", help="the repository checkout (default: the current one)")
    ap.add_argument("--json", action="store_true")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("related"); s.add_argument("terms", nargs="+")
    s = sub.add_parser("state"); s.add_argument("--days", type=int, default=3)
    s.add_argument("--offline", action="store_true"); s.add_argument("--today", type=date.fromisoformat)
    s = sub.add_parser("mint"); s.add_argument("slug")
    s = sub.add_parser("pending"); s.add_argument("session"); s.add_argument("--today", type=date.fromisoformat)
    s.add_argument("--main", action="store_true", help="read origin/main, freshly fetched, not the working tree")
    sub.add_parser("queue")
    return ap


def main():
    if script_guide:
        script_guide.answer(__file__)
    a = parser().parse_args()
    root = root_dir(a.root)
    recs = main_records(root) if getattr(a, "main", False) else records(root)
    if not recs and not has_store(root):
        print(f"inquiry_check: no inquiry records under {root}; attach web-tools-private or pass --root"
              + (", so this id was compared with none" if a.cmd == "mint" else ""), file=sys.stderr)
        if a.cmd != "mint":
            sys.exit(2)

    if a.cmd == "mint":
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", a.slug):
            sys.exit("slug: lowercase letters, digits and hyphens")
        taken = {r["id"] for r in recs}
        while True:
            rid = a.slug + "-" + "".join(secrets.choice(string.ascii_lowercase + string.digits) for _ in range(6))
            if rid not in taken:
                print(rid); return
    if a.cmd == "related":
        rows = related(recs, a.terms)
        if a.json:
            print(json.dumps(rows, indent=1)); return
        for row in rows:
            print(f"{row['score']:>3}  {row['id']}  [{row['status']}]  {row['title']}")
            print("     " + "; ".join(row["why"]))
        if not rows:
            print("no record matches; check the terms, then consider opening one")
        return
    if a.cmd == "queue":
        rows = queue(recs, programs(os.environ, root))
        if a.json:
            print(json.dumps(rows, indent=1)); return
        for actor, items in rows.items():
            print(f"{actor} ({len(items)})")
            for rid, step in items:
                print(f"  {rid}: {step}")
        return
    today = a.today or date.today()
    if a.cmd == "pending":
        rows = pending(recs, today, a.session, programs(os.environ, root))
        if a.json:
            print(json.dumps(rows, indent=1)); return
        for row in rows["drafts"]:
            print(f"{row['id']}: {row['title']} (draft, {age_text(row)})")
        for row in rows["next"]:
            print(f"{row['id']}: {row['title']} (open, Next: {row['next']})")
        return
    unread = "offline: no pr or branch checks" if a.offline else ""
    try:
        rep = state(recs, a.days, a.offline, today, open_calls(root))
    except NoAnswer as e:
        unread = f"GitHub could not be read, so no pr or branch checks: {e}"
        rep = state(recs, a.days, True, today, open_calls(root))
    drafted = drafts(recs, today)
    seeds = drafts(recs, today, status="seed")
    if a.json:
        print(json.dumps({"problems": rep, "drafts": drafted, "seeds": seeds,
                          **({"unread": unread} if unread and not a.offline else {})}, indent=1)); return
    open_n = sum(r["front"].get("status") == "open" for r in recs)
    print(f"{open_n} open records, {len(rep)} with problems" + (f" ({unread})" if unread else ""))
    for rid, probs in rep.items():
        print(rid)
        for p in probs:
            print("  " + p)
    if drafted:
        print(f"{len(drafted)} draft record{'' if len(drafted) == 1 else 's'}, not yet taken up by the program's standing session")
        for row in drafted:
            print(row["id"])
            print(f"  program: {row['program'] or 'none'}; {age_text(row)}")
    print(f"{len(seeds)} seed{'' if len(seeds) == 1 else 's'}, ideas not yet inquiries")
    for row in seeds:
        print(f"{row['id']}: {row['title']}")
        print(f"  program: {row['program'] or 'none'}; {age_text(row)}")


if __name__ == "__main__":
    main()
