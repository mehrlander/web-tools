#!/usr/bin/env python3
"""What a declared program's standing session reports from, gathered the same way each run.

A program is declared under `programs` in web-tools-private's .web-tools.json
(docs/CONSTELLATION.md, "Projects and research"). This reads the declaration
and collects what needs no judgment: commits to the watched files since the
program's last note (a generator-written registry left out, and a warning
where they may not be all), its open inquiries, the snags whose targets include a watched
file, the notes addressed to the charter (the README.md of the program's folder,
or of a folder the declaration's `formerly` names) or a watched file, and each measure's
summary. Reading it is the session's job.

The watched files are the declaration's `watches` (`governs`, its deprecated
alias), read by watches.py beside this file: a path in the declaring
repository, or in the declaration's `repo` when it names one, or
`owner/repo:path` in another. A watched path in another repository is read
from that repository's checkout beside the declaring one, and is reported as
unread when there is none.

  python3 program.py list
  python3 program.py report <name> [--since YYYY-MM-DD]

Declarations are read from the web-tools-private checkout only: the working
directory's repository or a checkout beside it, else a child of the working
directory. PROGRAMS_HOME (owner/repo) names another declaring repository, for
tests. The notes store, and the
snag list in the same checkout, are found as note.py finds the store.

A measure is a repo-root-relative path or an 'owner/repo[@ref]:path' locator,
read at origin's ref (main by default): another repository or ref through a
bare side repository that fetches only that ref's tip (read_measure). A JSON measure may hold "summary" ({"columns": [...],
"rows": [[...]]} or a flat {metric: value} object) and "caveats" ([...]); those are printed first.
"""
import argparse
import csv
import io
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "notes"))
import note  # noqa: E402  (skills/notes/note.py, the notes store's one reader and writer)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import watches  # noqa: E402  (skills/programs/watches.py, a declaration's watched paths)
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "inquiries"))
import inquiry_text  # noqa: E402  (skills/inquiries/inquiry_text.py, a record's Markdown or JSON)

# The one repository that declares programs (docs/manifest.md, `programs`).
HOME = "mehrlander/web-tools-private"


def git(repo, *args):
    return subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True, encoding="utf-8", errors="replace")


def words(res):
    """git's last line of complaint."""
    return ((res.stderr or "").strip().splitlines() or [f"git exited {res.returncode}"])[-1][:300]


def git_blobs(repo, oids):
    """{oid: text}, leaving out what could not be read. A repository kept without
    file contents is sent them in one fetch, since git would fetch them one by one."""
    if not oids:
        return {}
    if git(repo, "config", "remote.origin.promisor").stdout.strip() == "true":
        subprocess.run(["git", "-C", repo, "-c", "fetch.negotiationAlgorithm=noop", "fetch", "-q", "--no-tags",
                        "--no-write-fetch-head", "--filter=blob:none", "--stdin", "origin"],
                       input=("\n".join(oids) + "\n").encode(), capture_output=True)
    res = subprocess.run(["git", "-C", repo, "cat-file", "--batch"],
                         input=("\n".join(oids) + "\n").encode(), capture_output=True)
    buf, pos, out = res.stdout, 0, {}
    for oid in oids:
        nl = buf.find(b"\n", pos)
        if nl == -1:
            break
        hdr = buf[pos:nl].decode("utf-8", errors="replace")
        pos = nl + 1
        if hdr.endswith(" missing"):
            continue
        size = int(hdr.split()[2])
        out[oid] = buf[pos:pos + size].decode("utf-8", errors="replace")
        pos += size + 1
    return out


def find_declarations():
    """[(slug, checkout, program)] declared in the web-tools-private checkout
    (HOME): the working directory's repository or one beside it, else the
    first child of the working directory that is that checkout."""
    home = os.environ.get("PROGRAMS_HOME") or HOME
    here = git(os.getcwd(), "rev-parse", "--show-toplevel").stdout.strip() or os.getcwd()
    every = watches.declarations(here)
    for stray in sorted({d[0] for d in every if d[0] != home}):
        print(f"program.py: {stray} declares programs, which are read only from {home}; ignored", file=sys.stderr)
    found = [d for d in every if d[0] == home]
    if not found:
        try:
            kids = [os.path.join(here, d) for d in sorted(os.listdir(here))]
        except OSError:
            kids = []
        kid = next((k for k in kids if os.path.isdir(k) and watches.programs_of(k) and watches.slug(k) == home), None)
        found = [d for d in watches.declarations(kid) if d[0] == home] if kid else []
    if not found:
        raise SystemExit(f"program.py: no {home} checkout here or beside it declares programs in .web-tools.json")
    return found


MEASURE_FETCH_TIMEOUT = 120
# How far back a side repository reads main, first to last, until it holds the
# window asked for, from the depth that served the last report. At 2,000 commits
# web-tools-private took 32 MB and 7 s, and 1 s at each report after (2026-12-27).
HISTORY_DEPTHS = (200, 1000, 5000, 20000)


def side_repo(repo, owner):
    """The bare side repository in checkout `repo`'s git directory that reads
    `owner`, as (its path, the address it fetches, why there is none or "")."""
    checkout = repo if owner == watches.slug(repo) else watches.sibling(repo, owner)
    url = git(checkout, "remote", "get-url", "origin").stdout.strip() if checkout else ""
    url = url or f"https://github.com/{owner}.git"
    common = git(repo, "rev-parse", "--path-format=absolute", "--git-common-dir").stdout.strip()
    side = os.path.join(common, "program-measures", owner.replace("/", "__") + ".git")
    if not os.path.isdir(side):
        res = subprocess.run(["git", "init", "-q", "--bare", side], capture_output=True, text=True)
        if res.returncode:
            return side, url, f"no side repository at {side}: {res.stderr.strip()}"
    if git(side, "remote", "get-url", "origin").returncode:
        git(side, "remote", "add", "origin", url)
    else:
        git(side, "remote", "set-url", "origin", url)
    return side, url, ""


def side_fetch(side, url, ref, depth=1):
    """Fetch a ref into the side repository's origin/<ref>, without blobs; "" or why not."""
    try:
        res = subprocess.run(["git", "-C", side, "fetch", "-q", f"--depth={depth}", "--filter=blob:none", "origin",
                              f"+refs/heads/{ref}:refs/remotes/origin/{ref}"], capture_output=True, text=True,
                             timeout=MEASURE_FETCH_TIMEOUT, env={**os.environ, "GIT_TERMINAL_PROMPT": "0"})
    except subprocess.TimeoutExpired:
        return f"fetching {ref} from {url} took over {MEASURE_FETCH_TIMEOUT} s"
    return f"fetching {ref} from {url} failed: {words(res)}" if res.returncode else ""


def current(repo, base, owner, start):
    """The repository to read `owner`'s main from, and "" or why it may be old. A
    full checkout is fetched and read. A shallow one is left as it is: a bounded
    fetch cuts what its branches stand on and an unbounded one can bring the whole
    history, so main is read through the side repository, back to `start`."""
    if git(base, "rev-parse", "--is-shallow-repository").stdout.strip() != "true":
        res = git(base, "fetch", "-q", "origin", "main")
        return base, words(res) if res.returncode else ""
    side, url, why = side_repo(repo, owner)
    served = int(git(side, "config", "program.depth").stdout.strip() or 0)
    for depth in [d for d in HISTORY_DEPTHS if d >= served] if not why else ():
        why = side_fetch(side, url, "main", depth)
        if why:
            break
        git(side, "config", "program.depth", str(depth))
        cut = complete_from(side)
        if not cut or (start and cut <= start):
            break
    held = git(side, "rev-parse", "-q", "--verify", "origin/main").returncode == 0
    return side if held else base, why


def read_measure(repo, view, owner, ref, path):
    """A measure's text and None, or None and the reason it could not be read.

    A path on the declaring repository's main is read from `view`, where the
    report has just read that main. Any other repository or ref is read
    through a bare side repository in the declaring checkout's git directory,
    one per source repository: it fetches only the ref's tip, without blobs,
    into its own origin/<ref>, and `git show` then pulls the one blob. A
    checkout's own fetch would not do: a single-branch clone maps only main,
    so a fetch of another ref lands in FETCH_HEAD and origin/<ref> never
    appears or stays stale, and a full clone would pull the ref's whole history
    (the background branch runs to tens of thousands of commits)."""
    me = watches.slug(repo)
    if (not owner or owner == me) and ref == "main":
        res = git(view, "show", f"origin/main:{path}")
        return (res.stdout, None) if res.returncode == 0 else (None, f"`{path}` is not on {me}'s origin/main")
    owner = owner or me
    side, url, why = side_repo(repo, owner)
    why = why or side_fetch(side, url, ref)
    if why:
        return None, why
    try:
        res = subprocess.run(["git", "-C", side, "show", f"refs/remotes/origin/{ref}:{path}"], capture_output=True, text=True,
                             encoding="utf-8", errors="replace", timeout=MEASURE_FETCH_TIMEOUT,
                             env={**os.environ, "GIT_TERMINAL_PROMPT": "0"})
    except subprocess.TimeoutExpired:
        return None, f"fetching `{path}` from {url} took over {MEASURE_FETCH_TIMEOUT} s"
    if res.returncode:
        return None, f"`{path}` is not on {owner}'s {ref}"
    return res.stdout, None


def parse_time(text):
    try:
        t = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None
    return t if t.tzinfo else t.replace(tzinfo=timezone.utc)


def complete_from(repo):
    """The date from which a shallow checkout holds every commit on origin/main,
    or None for a full one: the newest commit at which its history was cut."""
    if git(repo, "rev-parse", "--is-shallow-repository").stdout.strip() != "true":
        return None
    try:
        with open(os.path.join(repo, git(repo, "rev-parse", "--git-path", "shallow").stdout.strip())) as fh:
            cuts = set(fh.read().split())
    except OSError:
        return None
    held = dict(line.split() for line in git(repo, "log", "--format=%H %cI", "origin/main").stdout.splitlines())
    return max((d for c in cuts if (d := parse_time(held.get(c, "")))), default=None)


def generator_written(repo, watched):
    """The watched files a generator writes whole: registries whose every
    column is `computed` in docs/properties.csv (docs/registries.md). A commit
    to one records another file's change, so it is no change to the program."""
    def rows(path):
        return list(csv.DictReader(io.StringIO(git(repo, "show", f"origin/main:{path}").stdout)))
    modes = {}
    for r in rows("docs/properties.csv"):
        modes.setdefault(r.get("registry"), set()).add(r.get("mode"))
    paths = {r.get("path") for r in rows("docs/registries.csv") if modes.get(r.get("id")) == {"computed"}}
    return [g for g in watched if g in paths]


def open_program_inquiries(repos, prog):
    """The open and draft inquiry records whose program: is this program (or a
    name its `formerly` gave it), read at origin/main of the first repository
    that holds inquiry records: inquiries/, or tracker/inquiries/ before the
    2026-12-09 move, with how many records could not be read. None where main
    itself could not. Tracker tasks, which this listed before, are retired."""
    names = {prog["name"]} | {old.rstrip("/").split("/")[-1] for old in prog.get("formerly") or [] if old.strip("/")}
    for repo in dict.fromkeys(r for r in repos if r):
        for folder in ("inquiries/", "tracker/inquiries/"):
            listing = git(repo, "ls-tree", "-z", "origin/main", "--", folder)
            if listing.returncode:
                return None, 0
            files = {name.rsplit("/", 1)[1]: meta.split()[2] for meta, name in
                     (row.split("\t", 1) for row in listing.stdout.split("\0") if row)}
            files = {name: files[name] for name in inquiry_text.chosen(files)}
            if files:
                break
        if not files:
            continue
        blobs = git_blobs(repo, list(files.values()))
        rows, broken = [], 0
        for f, oid in files.items():
            try:
                text = inquiry_text.as_markdown(blobs.get(oid, ""))
            except (KeyError, TypeError, ValueError):
                broken += 1
                continue
            m = re.match(r"^---\n(.*?)\n---\n", text, re.S)
            front = dict((k.strip(), v.strip()) for k, v in
                         (l.split(":", 1) for l in (m.group(1).splitlines() if m else []) if ":" in l))
            if front.get("status") not in ("open", "draft") or front.get("program") not in names:
                continue
            log = [l for l in text.split("## Progress log", 1)[-1].splitlines() if l.startswith("- ")] if "## Progress log" in text else []
            nxt = log[-1].split("Next:", 1)[1].strip() if log and "Next:" in log[-1] else ""
            rows.append({"id": front.get("id") or f.rpartition(".")[0], "status": front["status"],
                         "next": nxt[:120], "title": front.get("title") or ""})
        return sorted(rows, key=lambda r: (r["status"] != "open", r["id"])), len(set(files.values()) - set(blobs)) + broken
    return [], 0


def stale(name, repo, why):
    held = git(repo, "log", "-1", "--format=%h, %cd", "--date=short", "origin/main").stdout.strip()
    return f"Not up to date: {name} ({why})" + (f"; read at {held}" if held else "") + ".\n"


def table(columns, rows):
    out = ["| " + " | ".join(columns) + " |", "| " + " | ".join("---" for _ in columns) + " |"]
    out += ["| " + " | ".join(str(c) for c in r) + " |" for r in rows]
    return "\n".join(out)


def report(repo, prog, since):
    me = watches.slug(repo)
    pairs = watches.watched(prog, me)
    # The watched paths by repository, each read from its own checkout: this
    # one for the declaring repository, a sibling for another.
    by_repo = {}
    for r, p in pairs:
        by_repo.setdefault(r, []).append(p)
    charter_path = f"{prog['path']}/README.md"
    charter = f"{me}:{charter_path}"
    # A program that moved keeps its notes: a note addressed to the charter
    # under a folder `formerly` names, or at the repository its declaration
    # moved from, counts as addressed to this one (watches.charters).
    charters = {charter, *watches.charters(prog, me)}
    subjects = charters | {f"{r}:{p}" for r, p in pairs}

    def about_program(locator):
        # A locator names the program when it is the charter or a watched
        # path, or sits under a watched folder (an entry ending in /).
        loc = (locator or "").split("#")[0]
        return loc in subjects or any(s.endswith("/") and loc.startswith(s) for s in subjects)
    print(f"# {prog.get('label') or prog['name']}: program report\n")
    print(f"Charter: `{charter}` · {len(pairs)} watched paths\n")

    try:
        store_repo, store = note.find_store(None)
        notes = sorted((n for n in note.read_notes(store_repo, store)
                        if about_program(n.get("about"))), key=lambda n: n["at"])
    except SystemExit as e:
        store_repo, notes = None, None
        print(f"Notes: unavailable ({e})\n")
    if not since:
        last = [n["at"] for n in notes or [] if n.get("about", "").split("#")[0] in charters]
        # The note's full timestamp: git reads a bare date as that day at the
        # current clock time, which drops the commits made earlier that day.
        since = last[-1] if last else (datetime.now(timezone.utc) - timedelta(days=30)).strftime("%Y-%m-%d")

    print(f"## Changes to watched files since {since}\n")
    # Each commit with the files it touched, so the count can be read per
    # watched entry: a month of a broad program runs to hundreds of commits.
    # A path in another repository is named owner/repo:path, and its commits
    # are that repository's.
    start, commits, per_entry, generated, unread, failed = parse_time(since), [], {}, [], [], []
    view, why = current(repo, repo, me, start)
    if why and me not in by_repo:
        print(stale(me, view, why))
    for r, paths in by_repo.items():
        base = repo if r == me else watches.sibling(repo, r)
        label = (lambda g: g) if r == me else (lambda g, r=r: f"{r}:{g}")
        if not base:
            unread.append(r)
            continue
        base, old = (view, why) if r == me else current(repo, base, r, start)
        if old:
            print(stale(r, base, old))
        cut = complete_from(base)
        if cut and start and start < cut:
            print(f"The history of {r} read here is shallow and complete only from {cut.date()}, so earlier "
                  "commits are missing from the counts below.\n")
        gen = generator_written(base, paths)
        generated += [label(g) for g in gen]
        counted = [g for g in paths if g not in gen]
        if not counted:
            continue
        # A date alone is that day's start: git would read it as that day at the present clock time.
        log = git(base, "log", "--no-merges", f"--since={start.isoformat() if start else since}", "--format=@%h %ad %s",
                  "--date=short", "--name-only", "-z", "origin/main", "--", *counted)
        if log.returncode:
            failed.append(f"`{r}` ({words(log)})")
        for line in log.stdout.split("\0"):
            line = line.removeprefix("\n")      # git's break after a commit's line
            if line.startswith("@"):
                commits.append(line[1:] if r == me else f"{r} {line[1:]}")
            elif line and commits:
                for g in counted:
                    if watches.covers(g, line):
                        per_entry.setdefault(label(g), set()).add(commits[-1])
    if unread:
        print("Not read, as no checkout of it sits beside this one: " + ", ".join(f"`{r}`" for r in unread) + ".\n")
    if failed:
        print("Unavailable: " + ", ".join(failed) + ".\n")
    if not commits:
        print("None." if not failed else "None in the repositories that were read.")
    else:
        top = sorted(per_entry.items(), key=lambda kv: (-len(kv[1]), kv[0]))
        print(f"{len(commits)} commits. By watched path, a commit counting once for each it touched:\n")
        print(table(["path", "commits"], [[f"`{g}`", len(c)] for g, c in top[:12]]))
        if len(top) > 12:
            print(f"\n{len(top) - 12} more paths with fewer commits.")
        print("\nLatest:\n")
        print("\n".join("- " + c for c in commits[:10]))
    if generated:
        print("\nNot counted, as a generator writes each whole: " + ", ".join(f"`{g}`" for g in generated) + ".")

    print("\n## Measures\n")
    for m in prog.get("measures") or []:
        owner, _, path = m.partition(":") if ":" in m else ("", "", m)
        owner, _, ref = owner.partition("@")
        ref = ref or "main"
        raw, why = read_measure(repo, view, owner, ref, path)
        if why:
            print(f"- `{m}`: not readable, {why}\n")
            continue
        try:
            data = json.loads(raw)
        except ValueError:
            print(f"- `{m}`: present, not JSON\n")
            continue
        stamp = f"generated {data['generated']}" if data.get("generated") else (
            f"checked {data['checked_at']}" if data.get("checked_at") else "")
        print(f"### `{m}`" + (f" ({stamp})" if stamp else "") + "\n")
        s = data.get("summary") or {}
        if isinstance(s, dict) and s.get("columns") and s.get("rows"):
            print(table(s["columns"], s["rows"]) + "\n")
        elif isinstance(s, dict) and s and all(not isinstance(v, (dict, list)) for v in s.values()):
            print(table(list(s.keys()), [list(s.values())]) + "\n")
        for c in data.get("caveats") or []:
            print(f"- {c}")
        print()

    print("## Open inquiries\n")
    open_rows, missed = open_program_inquiries([view, store_repo], prog)
    print("Unavailable." if open_rows is None else table(["id", "status", "next", "title"],
          [[r["id"], r["status"], r["next"].replace("|", "/"), r["title"]] for r in open_rows]) if open_rows else "None.")
    if missed:
        print(f"\n{missed} inquiry records could not be read, so this list may not be whole.")

    print("\n## Snags on watched files\n")
    items, no_snags = [], "no snag list beside this checkout"
    if store_repo:
        try:
            text = note.main_of(store_repo, "program.py").read("lists/snag.json")
            items, no_snags = json.loads(text)["items"] if text else [], ""
        except (SystemExit, ValueError, KeyError, TypeError) as e:
            no_snags = str(e) or "the snag list does not parse"
    hits = sorted((i for i in items if any(about_program(t) for t in i.get("targets") or [])),
                  key=lambda i: -len(i.get("seen") or []))
    print("\n".join(f"- `{i['id']}` · {len(i.get('seen') or [])} dates · {i['text']}" for i in hits[:12]) if hits
          else f"Unavailable: {no_snags}." if no_snags else "None.")
    if len(hits) > 12:
        print(f"\n{len(hits) - 12} more, seen on fewer dates.")

    print("\n## Notes\n")
    if notes is None:
        print("Unavailable.")
    else:
        if len(notes) > 10:
            print(f"Last 10 of {len(notes)}:\n")
        print("\n".join(f"- {n['at'][:10]} · {n.get('author', '')} · `{n['about']}` · {n['text']}" for n in notes[-10:]) or "None.")


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list")
    r = sub.add_parser("report"); r.add_argument("name"); r.add_argument("--since")
    a = ap.parse_args(argv)
    found = find_declarations()
    if a.cmd == "list":
        for _, _, p in found:
            print(f"{p['name']}\t{p.get('label', '')}\t{p['path']}\t{p.get('status') or len(watches.entries(p))}"
                  + ("" if p.get("status") else " paths"))
        return
    repo, prog = next(((d, p) for _, d, p in found if p.get("name") == a.name), (None, None))
    if not prog:
        raise SystemExit(f"program.py: no checkout here or beside it declares a program named {a.name!r}")
    if prog.get("status") == "proposed":
        raise SystemExit(f"program.py: {a.name} is proposed; it has no charter or watched files to report on")
    report(repo, prog, a.since)


if __name__ == "__main__":
    main(sys.argv[1:])
