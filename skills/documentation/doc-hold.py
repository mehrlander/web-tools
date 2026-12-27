#!/usr/bin/env python3
"""doc-hold.py: doc holds, proposed documentation wording held branch-free on
web-tools-private main until the owner decides it. The format is web-tools
docs/envelopes/doc-release.md; SKILL.md beside this script says how to run it.
doc-release.py, the script's old name, forwards here.

The store is read from both doc-holds/ and doc-releases/ (doc-holds/ wins on a
shared id); new holds are written to the folder .web-tools.json declares
("doc-holds", else "doc-releases"), and a held record is updated where it lies.

A draft under review is committed too (critic-runs-fxddkn): each recorded run
names the version it read (`source`: repository, path, checkout HEAD, the
text's git blob id and whether the file differed from HEAD), and `review`
commits the draft, every run's text in it, to `doc-drafts/<id>.json` beside
the store, which `list` and the Props view do not read. A worker running the
critic for another session's draft starts from `pull <id>`; `review` refuses
to overwrite a committed draft holding runs the local one lacks. `hold`
removes the committed draft in the commit that holds the release. `--local`,
or DOC_DRAFTS_LOCAL=1 in the environment, records without committing.

    doc-hold.py draft PATH [--session S] [--slug SLUG] [--summary TEXT] [--why TEXT]
                          [--about TEXT] [--base REF] [--branch B] [--pr OWNER/REPO#N] [--new] [-o FILE]
    doc-hold.py review DRAFT FILE --spans [OUT]
    doc-hold.py review DRAFT FILE [REPORT] [--local] [--store D]
    doc-hold.py pull <id> [-o FILE] [--store D]
    doc-hold.py review DRAFT --answers [RUN.]cN T[,T] | --kept [RUN.]N WHY | --note TEXT
    doc-hold.py why DRAFT|<id> N TEXT [N TEXT ...] [--store D]
      (one line per edit, what that edit does; the reading shows it as the
      edit's tooltip, and hold refuses a draft of several edits without one)
    doc-hold.py hold [DRAFT] (--proposition ID[,ID] | --new-proposition TITLE --proposition-why WHY)
                    [--replaces ID[,ID]] [--about TEXT] [--role NAME] [--store D]
      (with --replaces, an edit overlapping a replaced hold's edit keeps
      that edit's propositions; the rest go under --proposition or --new-proposition,
      else under every proposition inherited from the replaced holds)
    doc-hold.py propositions [--all] [--json] [--store D]
    doc-hold.py list [--repo R] [--path P] [--session S] [--all] [--json] [--store D]
    doc-hold.py decisions <id> [--store D]
    doc-hold.py apply <id> [--repo-dir DIR] [--proposition M] [--owner-words TEXT --said WHERE_WHEN] [--store D]
      (acts on the owner's decision in the Props view, a decision under a
      grant, or every edit on the owner's quoted words; refuses otherwise.
      A document docs/doc-versions.csv lists gets its next version there)
    doc-hold.py close <id> <decision> [note] [--by AGENT] [--all] [--store D]
      (a decision is released, applied or approved, or discarded, withdrawn,
      replaced, closed or dropped. --all closes a release of which the owner
      left an edit undecided)
      (a released proposition's landing can change lines beside other held
      edits: those are moved onto main's new text in the same commit)
    doc-hold.py refit <id> [--store D]
      (the same for every held edit on <id>'s document, for a landing that
      reached main after its hold was closed)
    doc-hold.py grant --to AGENT --ids ID[,ID] --words TEXT --said WHERE_WHEN
                      [--allow released,discarded] [--hours N] [--store D]
    doc-hold.py grant show <grant-id> [--store D]
    doc-hold.py grant revoke <grant-id> --by AGENT [--store D]
    doc-hold.py decide <id> released|discarded --grant G --by AGENT [--note TEXT] [--store D]
    doc-hold.py closure <id_or_draft> <proposition> [--json] [--store D]
    doc-hold.py patch <id> [--store D]
    doc-hold.py stats <id_or_draft> [--doc FILE] [--json] [--store D]
    doc-hold.py check [ID ...] [--repos DIR] [--json] [--store D]
    doc-hold.py orphans [--days N] [--repos DIR] [--json] [--store D]
    doc-hold.py proposition assign HOLD (--proposition ID[,ID] | --new-proposition TITLE --proposition-why WHY) [--store D]
    doc-hold.py proposition close ID released|dropped NOTE [--store D]
    doc-hold.py proposition file --title T --why W --condition TEXT --spot PASSAGE [--spot ...]
                    --taken "PLACE: WHY" [--not-taken "PLACE: WHY" ...] [--note ID | --annotation ID]
                    [--needs ID[,ID]] [--role NAME] [--store D]
    doc-hold.py proposition frame ID --condition TEXT --spot PASSAGE --taken "PLACE: WHY" ... [--store D]
    doc-hold.py proposition frame --json FILE [--store D]
    doc-hold.py proposition needs N NEED[,NEED]|none [--store D]
      (what must land before proposition N, in place of what it named: each a
      pull request, owner/repo#n, or another proposition)
    doc-hold.py proposition title N TITLE [--store D]
    doc-hold.py proposition role N[,N] NAME|none [--store D]
      (the standing role a proposition belongs to, in place of the one it had)
    doc-hold.py proposition animals [--store D]
      (an animal for each open proposition that has none, in one commit)

Once the store holds propositions/ids.json (convert-propositions.py), a matter
and its holds are one numbered record, a proposition (propositions.py), and
every command above reads and writes those. An ID is then a proposition's
number, `<n>-<entry>` for one document of it, or an old hold or matter id;
--proposition takes a proposition, --new-proposition starts one, and an edit belongs to
one alone. `hold --replaces` rewrites a document in place, so its number stays
and the decisions on the earlier draft no longer count. `hold`,
`proposition file` and `proposition frame` take --pairs PAIR[,PAIR], what the change does.

A new proposition records the standing role it belongs to (`role`): --role
NAME, else the role of the proposition its wording moves from, else the role
the session running the command holds, by standing-sessions.py's lookup of
CLAUDE_CODE_REMOTE_SESSION_ID in the store's .web-tools.json on main. A session
that holds no role files one without. Once filed, `proposition role` alone changes it.
"""
import csv
import datetime
import difflib
import importlib.util
import io
import json
import os
import posixpath
import re
import secrets
import subprocess
import sys
import tarfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCHEMA = "doc-release/1"  # written; "doc-hold/1" is read as the same format
SCHEMAS = {SCHEMA, "doc-hold/1"}
FOLDERS = ("doc-holds", "doc-releases")  # read order: the first holding an id wins
STATUSES = {"held", "released", "closed"}
RELEASED_DECISIONS = {"released", "applied", "approved"}
CLOSED_DECISIONS = {"discarded", "withdrawn", "replaced", "closed", "dropped"}
ALLOWED_STATUS = {"held"}
APP_DOCS = "https://mehrlander.github.io/web-tools/app/?view=props&item="
GRANT_SCHEMA = "doc-hold-grant/1"
GRANT_ACTIONS = ("released", "discarded")
GRANT_HOURS = 48


def _load_uc():
    spec = importlib.util.spec_from_file_location(
        "user_call", HERE.parent / "user-calls" / "user-call.py"
    )
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


UC = _load_uc()


def _load_matters():
    spec = importlib.util.spec_from_file_location("matters", HERE / "matters.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


MT = _load_matters()


def _load_propositions():
    spec = importlib.util.spec_from_file_location("propositions", HERE / "propositions.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


PR = _load_propositions()


def _standing_sessions():
    """skills/hooks/standing-sessions.py, which reads the declared roles."""
    spec = importlib.util.spec_from_file_location("standing_sessions", HERE.parent / "hooks" / "standing-sessions.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def git(repo, *args, env=None, check=True, data=None):
    r = subprocess.run(
        ["git", "-c", "gc.auto=0", "-C", str(repo), *args],
        capture_output=True,
        input=data,
        env={**os.environ, **(env or {})},
    )
    if check and r.returncode:
        err = r.stderr.decode("utf-8", "replace").strip()
        sys.exit(f"doc-hold: git {' '.join(args[:2])} failed: {err}")
    return r


def target_key(rel):
    """Return (repo, ref, path) from `owner/repo[@ref]:path[#item]`, or None."""
    m = re.fullmatch(r"([\w.-]+/[\w.-]+)(?:@([^:\s]+))?:([^#\s]+)(?:#\S+)?", str(rel.get("file") or ""))
    return (m.group(1), m.group(2) or "", m.group(3)) if m else None


def document(rel):
    """(repo, path) of the document a record is on, whatever branch it names, or None."""
    t = target_key(rel)
    return t and (t[0], t[2])


def same_target(rel, releases, rid):
    """Ids of other active (`held`) releases targeting the same `(repo, path)`."""
    want = document(rel)
    if not want:
        return []
    out = []
    for oid, text in sorted(releases.items()):
        try:
            o = json.loads(text)
        except ValueError:
            continue
        if (o.get("id") or oid) != rid and o.get("status") == "held" and document(o) == want:
            out.append(o.get("id") or oid)
    return out


def hunks(a, b):
    """The line changes from lines `a` to lines `b`, [(first, end, new lines)]
    over `a`; first == end where lines are only added."""
    return [(i, k, b[m:n]) for op, i, k, m, n in
            difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes() if op != "equal"]


def hunk_lines(h, lines):
    """The indexes of the lines a change is about: those it replaces or
    removes, or for added lines the line they hang on, the nearest one before
    them that holds a letter or digit, else the nearest after."""
    i, k, _ = h
    if i < k:
        return set(range(i, k))
    order = [*range(i - 1, -1, -1), *range(i, len(lines))]
    return set([x for x in order if re.search(r"\w", lines[x])][:1])


def touching(r, o):
    """The edits of hold `r` that touch text hold `o` also edits, as pairs of
    edit numbers (r's, o's); [(0, 0)] where either is a new document. Two
    edits touch when they change one line, or one's line lies inside the
    other's; added lines count as a change to the line they hang on. The
    unchanged lines an edit's `from` carries do not count (refit). A line
    with no letter or digit (a rule, a fence) is no evidence. A list entry's
    edit is its entry."""
    if r.get("new") or o.get("new"):
        return [(0, 0)]
    whole = lambda h: str(h.get("file") or "").partition("#")[2]

    def lines(h, e):
        f = e.get("from")
        if not isinstance(f, str):
            return {("item", e.get("item") or whole(h))}
        f = f.splitlines()
        at = set().union(*(hunk_lines(x, f) for x in hunks(f, str(e.get("to") or "").splitlines())))
        return {" ".join(f[k].split()) for k in at if re.search(r"\w", f[k])}

    def meet(a, b):
        if a & b:
            return True
        return any(isinstance(x, str) and isinstance(y, str) and min(len(x), len(y)) >= 12 and (x in y or y in x)
                   for x in a for y in b)
    A = [lines(r, e) for e in r.get("edits") or []]
    B = [lines(o, e) for e in o.get("edits") or []]
    return [(i, j) for i, a in enumerate(A, 1) for j, b in enumerate(B, 1) if meet(a, b)]


def refit(e, old, new):
    """Edit `e`, which stands once in the text `old`, as the {from, to} that
    makes the same change in the text `new`: a merge by line, in which the
    text's own changes and the edit's must not touch. None where they do,
    where the result has no one place in `new`, or where it would remove or
    add any line the edit does not: an approval of `e` covers its refit."""
    at = spans_in_text(old, e["from"])
    if len(at) != 1:
        return None
    a, z = at[0]
    first = old.rfind("\n", 0, a) + 1
    end = old.find("\n", z)
    end = len(old) if end < 0 else end
    O, N = old.split("\n"), new.split("\n")
    was, want = old[first:end].split("\n"), (old[first:a] + e["to"] + old[z:end]).split("\n")
    lo = old.count("\n", 0, first)
    hi = lo + len(was)
    mine = [(i + lo, k + lo, t) for i, k, t in hunks(was, want)]
    about = set().union(*({x + lo for x in hunk_lines((i - lo, k - lo, t), was)} for i, k, t in mine))
    theirs = hunks(O, N)
    if any(about & hunk_lines(h, O) for h in theirs):
        return None
    # A change that crosses the edit's first or last line is taken in whole.
    for i, k, _ in theirs:
        if i < hi and k > lo and i < k:
            lo, hi = min(lo, i), max(hi, k)

    def build(hs):
        out, x = [], lo
        for i, k, t in sorted(hs, key=lambda h: h[:2]):
            out += O[x:i] + t
            x = k
        return "\n".join(out + O[x:hi])
    inside = [h for h in theirs if lo <= h[0] and h[1] <= hi and (h[0] < h[1] or lo < h[0] < hi)]
    f, t = build(inside), build(inside + mine)
    # The lines removed and the lines added, each in order. Two changes the
    # landing brought together compare as they did apart.
    said = lambda x, y: ([z for i, k, _ in hunks(x, y) for z in x[i:k]], [z for *_, n in hunks(x, y) for z in n])
    if said(f.split("\n"), t.split("\n")) != said(was, want) or len(spans_in_text(new, f)) != 1:
        return None
    return {"from": f, "to": t}


def past_texts(repo, ref, rel, limit=100):
    """The texts file `rel` has had at `ref`, newest first, each read when
    asked for; none where `repo` is no checkout."""
    r = git(repo, "log", f"-{limit}", "--format=%H", ref, "--", rel, check=False)
    for sha in r.stdout.decode().split() if r.returncode == 0 else []:
        got = git(repo, "show", f"{sha}:{rel}", check=False)
        if got.returncode == 0:
            yield got.stdout.decode("utf-8", "replace")


def refit_from(e, past, new):
    """refit() from the newest of the texts `past` that holds the edit's
    `from`; None where none does."""
    old = next((t for t in past if len(spans_in_text(t, e["from"])) == 1), None)
    return None if old is None else refit(e, old, new)


def repo_info(file_path):
    """Resolve `(repo_root, owner/repo, rel_path)` for a checkout file."""
    p = Path(file_path).resolve()
    probe = p if p.is_dir() else p.parent
    top = git(probe, "rev-parse", "--show-toplevel").stdout.decode().strip()
    url = git(top, "remote", "get-url", "origin", check=False).stdout.decode().strip().replace("\\", "/")
    m = re.search(r"([\w.-]+)/([\w.-]+?)(?:\.git)?/?$", url)
    slug = f"{m.group(1)}/{m.group(2)}" if m else ""
    rel = p.relative_to(Path(top).resolve()).as_posix()
    return top, slug, rel


def resolve_ref(top, ref):
    """Prefer `origin/<ref>` when present so base comparisons reflect main."""
    if "/" not in ref:
        r = git(top, "rev-parse", "-q", "--verify", f"refs/remotes/origin/{ref}^{{commit}}", check=False)
        if r.returncode == 0:
            return f"origin/{ref}"
    return ref


def blob_sha_at(top, ref, rel):
    resolved = resolve_ref(top, ref)
    r = git(top, "rev-parse", "-q", "--verify", f"{resolved}:{rel}", check=False)
    sha = r.stdout.decode().strip()
    return sha if r.returncode == 0 and re.fullmatch(r"[0-9a-f]{40}", sha) else ""


def fetch_main(d):
    """Bring a checkout's origin/main up to date before a document is read from
    it, or say on stderr that it is read as last fetched."""
    r = git(d, "fetch", "-q", "origin", "main", check=False)
    if r.returncode:
        why = (r.stderr.decode("utf-8", "replace").strip().splitlines() or ["no reason given"])[-1]
        print(f"note: could not fetch main in {d}, so its documents are read as last fetched: {why}", file=sys.stderr)


def text_at_base(file_path, ref):
    top, _, rel = repo_info(file_path)
    resolved = resolve_ref(top, ref)
    data = UC.read_at(top, resolved, rel, git=git)
    return (None, "new") if data is None else (data.decode("utf-8", "replace"), None)


def check(r):
    """Validate a doc hold (`doc-release/1` or `doc-hold/1`); return a list of error strings."""
    errs = []
    if r.get("schema", SCHEMA) not in SCHEMAS:
        errs.append(f"schema must be {SCHEMA}")
    if not re.fullmatch(r"[0-9a-f]{8}", str(r.get("session") or "")):
        errs.append("session must be the eight-hex short id")
    if not re.fullmatch(r"[a-z0-9-]+", str(r.get("slug") or "")):
        errs.append("slug must be a lowercase slug")
    f = str(r.get("file") or "")
    listed = UC.is_list(r)
    if not re.fullmatch(r"[^/\s]+/[^@:\s]+(@[^:\s]+)?:\S+", f):
        errs.append("file must read owner/repo[:path] or owner/repo[@ref]:path")
    elif not listed and not re.search(r"\.(md|markdown|csv)$", f.split("#", 1)[0], re.I):
        errs.append("a release edits a markdown or CSV file, or entries of a list (lists/x.json)")
    summary = str(r.get("summary") or r.get("brief") or "").strip()
    if not summary or len(summary) > 200:
        errs.append("summary is required, 200 characters at most")
    why = str(r.get("why") or "").strip()
    if len(why) > 100:
        errs.append("why is 100 characters at most")
    if "about" in r and (not isinstance(r["about"], str) or not r["about"].strip()
                         or "\n" in r["about"] or len(r["about"]) > 200):
        errs.append("about is one line, 200 characters at most")
    if "base" in r and not re.fullmatch(r"[^\s:@]+", str(r.get("base") or "")):
        errs.append("base is the ref the edits were made against, such as main")
    if r.get("base_blob_sha") is not None and not re.fullmatch(r"[0-9a-f]{40}", str(r["base_blob_sha"])):
        errs.append("base_blob_sha must be a 40-hex git blob SHA")
    if r.get("new") is not None and r.get("new") is not True:
        errs.append("new is true or absent")
    edits = r.get("edits") or []
    if listed:
        errs += UC.entry_errors(r)
        edits = []
    if r.get("new"):
        if edits:
            errs.append("a new document carries no edits: use content instead")
        if not isinstance(r.get("content"), str) or not r["content"].strip():
            errs.append("a new document requires non-empty content")
    elif not listed and not 1 <= len(edits) <= 40:
        errs.append("edits is 1 to 40 entries")
    for i, e in enumerate(edits):
        if not isinstance(e, dict) or not str(e.get("from") or "").strip() or not isinstance(e.get("to"), str):
            errs.append(f"edits[{i}] needs a non-empty from and a to")
        elif e["from"] == e["to"]:
            errs.append(f"edits[{i}] changes nothing")
        elif len(str(e.get("why") or "")) > 100:
            errs.append(f"edits[{i}].why is one clause, 100 characters at most")
        elif bool(str(e.get("background") or "").strip()) != bool(str(e.get("proposal") or "").strip()):
            errs.append(f"edits[{i}] gives a background and a proposal together, or neither")
        elif any(len(str(e.get(k) or "")) > 160 for k in ("background", "proposal")):
            errs.append(f"edits[{i}].background and .proposal are 160 characters at most")
        elif any("](" in str(e.get(k) or "") or "http" in str(e.get(k) or "") for k in ("background", "proposal")):
            errs.append(f"edits[{i}].background and .proposal carry no links")
        else:
            errs += UC.notes(e.get("notes"), f"edits[{i}]")
    n_edits = len(r.get("edits") or [])
    for i, e in enumerate(r.get("edits") or []):
        if isinstance(e, dict) and "needs" in e:
            errs += UC.needs_errors(e["needs"], f"edits[{i}]", i + 1, n_edits)
    if "matters" in r:
        errs += UC.matters_errors(r["matters"], n_edits)
    if "review" in r:
        errs += UC.review_errors(r["review"])
    return errs


def folder_files(repo, folder, ref="origin/main", suffixes=(".json",)):
    """`{name: text}` for files directly in `folder` at `ref`, `{}` when the
    folder is absent; exits when it could not be read (UC.read_at)."""
    return UC.folder_files(repo, folder, ref, suffixes, git)


def read_folders(path):
    """The folders a store at `path` is read from, first wins: doc-holds/,
    doc-releases/ beside it, and `path` itself when it is named otherwise."""
    parent = posixpath.dirname(path)
    out = [posixpath.join(parent, n) for n in FOLDERS]
    return out if path in out else [path] + out


def propositions_folder(path):
    """The proposition folder of the store at `path`: propositions/ beside it."""
    return posixpath.join(posixpath.dirname(path), "propositions")


def read_propositions(repo, folder, ref="origin/main", broken=None):
    """({n: record}, ids, {n: decision rows}) of the store's propositions, or
    None before the conversion, which is when ids.json is not there. A file
    that is not JSON exits, named; with `broken`, a dict, it is left out and
    put there with the reason, for a command that only lists."""
    files = folder_files(repo, folder, ref, (".json", ".decisions.jsonl"))
    if PR.IDS not in files:
        return None
    props, logs = {}, {}
    for name, text in files.items():
        stem = name.split(".", 1)[0]
        if not stem.isdigit():
            continue
        try:
            if name.endswith(".jsonl"):
                logs[int(stem)] = [json.loads(l) for l in text.splitlines() if l.strip()]
            else:
                props[int(stem)] = json.loads(text)
        except ValueError as e:
            if broken is None:
                sys.exit(f"doc-hold: {folder}/{name} on main is not valid JSON: {e}")
            broken[name] = str(e)
    try:
        ids = json.loads(files[PR.IDS])
    except ValueError as e:
        if broken is None:
            sys.exit(f"doc-hold: {folder}/{PR.IDS} on main is not valid JSON: {e}")
        ids, broken[PR.IDS] = {}, str(e)
    return props, ids, logs


class HoldStore(UC.Store):
    """The doc-hold store on `origin/main` in `web-tools-private`: written to
    one folder (`path`), read from `doc-holds/` and `doc-releases/`. Once it is
    converted (`converted`), it is written to propositions/ and read from there
    first, in the same shapes, and the old folders hold only closed records."""

    me = "doc-hold"
    git = staticmethod(git)

    def __init__(self, explicit=None):
        self.repo, self.path = self.find(explicit)
        self.props_path = propositions_folder(self.path)
        if self.path == self.props_path:
            self.path = posixpath.join(posixpath.dirname(self.path), FOLDERS[0])
        self._read, self.broken = {}, {}
        self.folders = read_folders(self.path)
        git(self.repo, "fetch", "-q", "origin", "main")
        # The matter store (matters.py): .web-tools.json "matters" on main,
        # else matters/ beside the hold folder.
        try:
            config = json.loads(self.file(".web-tools.json") or "{}")
        except ValueError:
            config = {}
        self.config = config if isinstance(config, dict) else {}
        declared = self.config.get("matters")
        self.matters_path = (declared.strip("/") if isinstance(declared, str) and declared.strip("/")
                             else posixpath.join(posixpath.dirname(self.path), "matters"))

    @staticmethod
    def find(explicit=None):
        if explicit:
            p = os.path.abspath(explicit)
            probe = p
            while not os.path.isdir(probe):
                probe = os.path.dirname(probe)
            top = git(probe, "rev-parse", "--show-toplevel").stdout.decode().strip()
            rel = Path(p).resolve().relative_to(Path(top).resolve()).as_posix()
            if rel in (".", ""):
                sys.exit(f"doc-hold: --store {explicit} is the checkout root; pass its doc-holds or doc-releases folder")
            return top, rel
        root = os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()

        def kids(base):
            try:
                return [os.path.join(base, d) for d in sorted(os.listdir(base))]
            except OSError:
                return []

        cands = [root] + kids(root) + kids(os.path.dirname(root))
        r = git(root, "rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir", check=False)
        dirs = r.stdout.decode().splitlines() if r.returncode == 0 else []
        if len(dirs) == 2 and dirs[0] != dirs[1] and os.path.basename(dirs[1]) == ".git":
            main = os.path.dirname(dirs[1])
            cands += [main] + kids(main) + kids(os.path.dirname(main))
        fallback = None
        for repo in cands:
            res = git(repo, "show", "origin/main:.web-tools.json", check=False)
            try:
                if res.returncode == 0:
                    cfg = json.loads(res.stdout)
                else:
                    with open(os.path.join(repo, ".web-tools.json"), encoding="utf-8") as fh:
                        cfg = json.load(fh)
            except (OSError, ValueError):
                continue
            if not isinstance(cfg, dict):
                continue
            for key in ("doc-holds", "doc-releases"):
                declared = cfg.get(key)
                if isinstance(declared, str) and declared.strip("/"):
                    return repo, declared.strip("/")
            if fallback is None and isinstance(cfg.get("user-calls"), str) and cfg["user-calls"].strip("/"):
                fallback = (repo, "doc-releases")
        if fallback:
            return fallback
        sys.exit('doc-hold: no checkout declares a store (.web-tools.json "doc-holds", "doc-releases" or "user-calls"); pass --store')

    @property
    def drafts_path(self):
        """Where drafts under review are committed: doc-drafts/ beside the store."""
        return posixpath.join(posixpath.dirname(self.path), "doc-drafts")

    def draft_at(self, rid):
        return f"{self.drafts_path}/{rid}.json"

    def draft(self, rid):
        text = self.file(self.draft_at(rid))
        return None if text is None else UC.parsed(text, self.draft_at(rid))

    # ── Propositions ────────────────────────────────────────────────────

    @property
    def state(self):
        """(props, ids, logs) at `ref`, or None before the conversion. A file
        that is not JSON is named on stderr and left out, so it hides no other;
        nothing is written until it is put right (prop_files)."""
        sha = git(self.repo, "rev-parse", self.ref).stdout.decode().strip()
        if sha not in self._read:
            self.broken = {}
            self._read = {sha: read_propositions(self.repo, self.props_path, sha, self.broken)}
            for name, why in self.broken.items():
                print(f"warning: {self.props_path}/{name} on main is not valid JSON, so it is left out: {why}", file=sys.stderr)
        return self._read[sha]

    @property
    def converted(self):
        return self.state is not None

    def named(self, ref):
        """The hold records `ref` names, any status: a proposition's documents
        by its number, its entry or an old id, else the old store's record."""
        if self.converted:
            props, ids, _ = self.state
            hits = PR.resolve(ref, props, ids)
            if hits:
                return [r for n, i in hits for k, r in enumerate(PR.holds(props[n]), 1) if i in (None, k)]
        text = self._old(f"{ref}.json")
        return [UC.parsed(text, f"{ref}.json")] if text is not None else []

    def one(self, ref):
        """The one record `ref` names, or None; exits where it names several
        held documents, listing them."""
        recs = self.named(ref)
        live = [r for r in recs if r.get("status") == "held"]
        if len(recs) > 1 and len(live) != 1:
            sys.exit(f"doc-hold: {ref} names {len(recs)} documents; name one:\n"
                     + "\n".join(f"  {r['id']} [{r.get('status')}] {r.get('file')}" for r in recs))
        return (live or recs or [None])[0]

    def matter_id(self, ref):
        """An old matter id as its proposition's number; any other as it is."""
        if self.converted:
            hits = {n for n, _ in PR.resolve(ref, *self.state[:2])}
            if len(hits) > 1:
                sys.exit(f"doc-hold: {ref} was split among propositions {', '.join(map(str, sorted(hits)))}; name one")
            if hits:
                return str(hits.pop())
        return ref

    def log_text(self, n):
        text = self.file(f"{self.props_path}/{n}.decisions.jsonl") or ""
        return text + ("" if not text or text.endswith("\n") else "\n")

    def prop_files(self, ps, ids=None):
        """{repo path: text} for propositions, and ids.json, to write; exits
        on a record that does not validate, and where one on main could not be
        read: a new number could be that one's."""
        if self.broken:
            sys.exit(f"doc-hold: nothing written: put {', '.join(f'{self.props_path}/{x}' for x in self.broken)} on main right first")
        bad = [f"proposition {p['n']}: {x}" for p in ps for x in PR.errors(p, MT.errors, check)]
        if bad:
            sys.exit("doc-hold: " + "; ".join(bad))
        shared = PR.shared_animals({**self.state[0], **{p["n"]: p for p in ps}}.values())
        if shared:
            sys.exit("doc-hold: " + "; ".join(shared))
        out = {f"{self.props_path}/{p['n']}.json": PR.dump(p) for p in ps}
        if ids is not None:
            out[f"{self.props_path}/{PR.IDS}"] = PR.dump(ids)
        return out

    def amend(self, ref, change, msg, also=None):
        """Rewrite the proposition document `ref` names: `change(p, doc, rec)`
        edits the record and its entry in place, on each attempt afresh, and
        may return a decision line to append. `also(props)`, given every
        proposition with this one changed, returns others to write with it.
        Returns (path, the record)."""
        def build():
            rec = self.one(ref)
            at = rec["proposition"]
            p = PR.copy(self.state[0][at["n"]])
            doc, before = p["documents"][at["document"] - 1], p["status"]
            row = change(p, doc, rec)
            p["updated"] = doc["updated"] = UC.stamp()
            others = also({**self.state[0], p["n"]: p}) if also else []
            files = self.prop_files([p, *others])
            if row:
                row = {**row, "document": at["document"], "draft": at["draft"]}
                files[f"{self.props_path}/{p['n']}.decisions.jsonl"] = self.log_text(p["n"]) + json.dumps(row, ensure_ascii=False) + "\n"
            return files, msg(p, rec) if callable(msg) else msg, (f"{self.props_path}/{p['n']}.json", p, p["status"] != before)
        return self.transact(build)

    # ── Records ─────────────────────────────────────────────────────────

    def _has(self, rel):
        return UC.held(self.repo, self.ref, rel, git)

    def folder_of(self, rid):
        """The folder holding `<rid>.json`, else the folder new holds go to."""
        return next((f for f in self.folders if self._has(f"{f}/{rid}.json")), self.path)

    def at(self, rid, suffix=".json"):
        """The repo path of a hold's file, beside its record wherever it lies."""
        return f"{self.folder_of(rid)}/{rid}{suffix}"

    def read(self, name):
        if self.converted and name.endswith(".json"):
            r = self.one(name[:-5])
            return None if r is None else json.dumps(r, ensure_ascii=False)
        return self._old(name)

    def _old(self, name):
        return next((x for f in self.folders if (x := self.file(f"{f}/{name}")) is not None), None)

    def release(self, rid):
        text = self.read(f"{rid}.json")
        if text is None:
            if self.converted and PR.resolve(rid, *self.state[:2]):
                sys.exit(f"doc-hold: proposition {self.matter_id(rid)} holds no wording yet")
            sys.exit(f"doc-hold: no hold {rid} on main")
        return json.loads(text)

    def decisions(self, rid):
        """The decision lines that count for `rid`: on a proposition, those on
        the draft its document now holds."""
        r = self.one(rid) if self.converted else None
        if r and "proposition" in r:
            at = r["proposition"]
            log = f"{at['n']}.decisions.jsonl"
            if log in self.broken:
                sys.exit(f"doc-hold: the decisions on {rid} could not be read: {self.props_path}/{log} on main is not valid JSON")
            return PR.lines(self.state[2].get(at["n"], []), at["document"], at["draft"])
        log = self.at(rid, ".decisions.jsonl")
        return [UC.parsed(l, log) for l in (self.file(log) or "").splitlines() if l.strip()]

    # ── Roles ───────────────────────────────────────────────────────────

    def role_named(self, name):
        """`name` as a declared role's name; exits where none is."""
        names = [x["name"] for group in ("standing", "programs") for x in self.config.get(group) or []
                 if isinstance(x, dict) and x.get("name")]
        if name not in names:
            sys.exit(f"doc-hold: no standing role is named {name!r}; the roles are {', '.join(names) or 'none declared'}")
        return name

    def role_held(self):
        """The name of the role the session running this holds, or ""."""
        ss = _standing_sessions()
        kind, row, _ = ss.role(ss.rows(self.config), os.environ.get("CLAUDE_CODE_REMOTE_SESSION_ID"))
        return row["name"] if kind == "holder" else ""

    def releases(self, prefix=""):
        out = {}
        for folder in reversed(self.folders):
            for name, text in folder_files(self.repo, folder, self.ref).items():
                if name.startswith(prefix):
                    out[name[:-5]] = text
        if self.converted:
            for p in self.state[0].values():
                out.update({r["id"]: json.dumps(r, ensure_ascii=False) for r in PR.holds(p)
                            if f"{PR.draft_id(r)}".startswith(prefix)})
        return out

    holds = releases

    def matters(self):
        """The matter store, id -> matter; a file that does not parse is skipped."""
        out = {}
        for name, text in folder_files(self.repo, self.matters_path, self.ref).items():
            try:
                out[name[:-5]] = json.loads(text)
            except ValueError:
                pass
        if self.converted:
            out.update({str(n): PR.matter(p) for n, p in self.state[0].items()})
        return out

    def matter_files(self, ms):
        """{repo path: text} for matters to write, beside a hold in write_many."""
        return {f"{self.matters_path}/{m['id']}.json": json.dumps(m, indent=2, ensure_ascii=False) + "\n" for m in ms}

    def grant_at(self, gid):
        return f"{self.props_path if self.converted else self.path}/grants/{gid}.json"

    def grant(self, gid):
        """A grant by id, or None."""
        if not re.fullmatch(r"g-\d{6}-[0-9a-f]{6}", str(gid or "")):
            return None
        text = self.file(self.grant_at(gid))
        return None if text is None else UC.parsed(text, self.grant_at(gid))

    def write(self, path, text, msg):
        return self.write_many({path: text}, msg)[0]

    def write_many(self, files, msg):
        """Commit `{repo path: text}` onto origin/main and push it."""
        was = self.converted

        def build():
            if self.converted != was:
                sys.exit("doc-hold: the store was converted to propositions while this ran; run the command again")
            return files, msg, list(files)
        return self.transact(build)


ReleaseStore = HoldStore  # the old name, for callers that load the script by it


# The verdicts that settle an edit: the rest, `open` among them, leave it held.
SETTLED = ("confirmed", "amended", "discarded", "applied")


def quote_safe(text):
    """Words for a trailer's quotation: one line, no double quotes."""
    return " ".join(str(text or "").replace('"', "'").split())


def grant_problem(g, rid, by, decision, at, draft=None):
    """Why grant `g` does not cover `by` deciding `decision` on `rid` at `at`,
    or None when it does. `draft` is the draft a proposition's document holds:
    a grant covers the wording it was given on, and none that came later."""
    if not isinstance(g, dict) or g.get("schema") != GRANT_SCHEMA:
        return "no such grant"
    if rid not in (g.get("holds") or []):
        return f"grant {g.get('id')} does not list {rid}"
    if draft is not None and (g.get("drafts") or {}).get(rid) != draft:
        return f"grant {g.get('id')} lists an earlier draft of {rid}, which now holds draft {draft}"
    if by != g.get("to"):
        return f"grant {g.get('id')} is to {g.get('to')}, not {by}"
    if decision not in (g.get("allow") or []):
        return f"grant {g.get('id')} allows {', '.join(g.get('allow') or [])}, not {decision}"
    if g.get("revoked"):
        return f"grant {g.get('id')} was revoked"
    if str(at) > str(g.get("expires") or ""):
        return f"grant {g.get('id')} expired at {g.get('expires')}"
    return None


def authorization(store, rid):
    """What `apply` acts on, read from the last decision line back: a line the
    owner wrote in the Props view (an `answer` and no `decision`; its `by` is
    the owner's GitHub login), or one a delegate wrote under a grant that covers it. Returns the per-edit
    decisions (None: every edit) and the words for the commit trailer; exits
    when neither exists. The note the owner typed beside a decision is printed
    and left out of the trailer: a commit is as public as its repository."""
    draft = (store.release(rid).get("proposition") or {}).get("draft")
    for row in reversed(store.decisions(rid)):
        if not isinstance(row, dict):
            continue
        if row.get("grant"):
            g = store.grant(row["grant"])
            bad = grant_problem(g, rid, row.get("by"), row.get("decision"), row.get("at"), draft)
            if bad:
                sys.exit(f"doc-hold: the latest grant decision on {rid} does not stand: {bad}")
            if row["decision"] != "released":
                sys.exit(f"doc-hold: {rid} was {row['decision']} under grant {g['id']}; "
                         f"close it with: doc-hold.py close {rid} {row['decision']}")
            return None, (f"'{quote_safe(g.get('words'))}' ({quote_safe(g.get('said'))}); "
                          f"grant {g['id']}, released by {row.get('by')} {row.get('at')}")
        if row.get("answer") and "decision" not in row:
            if row.get("note"):
                print(f"The owner's note, which the trailer leaves out since a commit can be public: {row['note']}")
            return row.get("decisions") or None, f"approved {rid} in the Props view {row.get('at')}"
    sys.exit(f"doc-hold: {rid} has no decision to apply. The owner decides it in the Props view ({APP_DOCS}{rid}), "
             "or a delegate decides it under a grant (doc-hold.py decide). When the owner approved it in chat, quote "
             "them: apply ID --owner-words TEXT --said WHERE_WHEN")


def spans_in_text(text, needle):
    """Exact substring spans, else whitespace-normalized spans (matching CallAnswer.spans)."""
    if not needle.strip():
        return []
    out = []
    start = text.find(needle)
    while start >= 0:
        out.append((start, start + len(needle)))
        start = text.find(needle, start + 1)
    if out:
        return out
    rx = re.compile(r"\s+".join(re.escape(tok) for tok in needle.strip().split()))
    return [(m.start(), m.end()) for m in rx.finditer(text)]


def apply_edits_to_text(base_text, edits, decisions=None, keep_indices=None, fit=None):
    """Apply selected `{from, to}` edits onto `base_text`. `fit(edit)`, where
    given, moves an edit whose `from` is gone onto `base_text`, or gives None.
    Returns `(new_text, applied_count, skipped_applied_count, error_or_None)`."""
    n = len(edits)
    wanted = set(keep_indices) if keep_indices is not None else set(range(n))
    dec_by_idx = {}
    for d in decisions or []:
        if isinstance(d, dict) and isinstance(d.get("edit"), int):
            dec_by_idx[d["edit"] - 1] = d

    replacements = []
    already_applied = 0
    for i, e in enumerate(edits):
        if i not in wanted:
            continue
        dec = dec_by_idx.get(i, {})
        verdict = dec.get("decision")
        if verdict == "discarded":
            continue
        to_text = dec.get("to") if verdict == "amended" and isinstance(dec.get("to"), str) else e["to"]
        hits = spans_in_text(base_text, e["from"])
        # Asked before "already present": where an edit only removes lines, its
        # `to` can stand in a text that still has them.
        moved = fit({"from": e["from"], "to": to_text}) if fit and not hits and verdict != "applied" else None
        if moved:
            hits, to_text = spans_in_text(base_text, moved["from"]), moved["to"]
        if len(hits) > 1:
            return base_text, 0, already_applied, f"edit {i + 1} matches {len(hits)} places in file"
        if not hits:
            if to_text and spans_in_text(base_text, to_text):
                already_applied += 1
                continue
            return base_text, 0, already_applied, f"edit {i + 1} could not be placed (old text missing)"
        replacements.append((i, hits[0][0], hits[0][1], to_text))

    replacements.sort(key=lambda x: x[1], reverse=True)
    floor = float("inf")
    out = base_text
    applied = 0
    for i, a, b, to_text in replacements:
        if b > floor:
            return base_text, 0, already_applied, f"edit {i + 1} overlaps another selected edit"
        out = out[:a] + to_text + out[b:]
        floor = a
        applied += 1
    return out, applied, already_applied, None


def base_text(file_path, ref, text):
    """(text, None) of a document at `ref`, fetched first, or (None, "new"), to
    work a draft's edits out against. Stops where `ref` changed the document
    since this branch was cut and `text` has not taken the change in: the draft
    would hold an edit that puts the older wording back."""
    top, _, rel = repo_info(file_path)
    if ref == "main":
        fetch_main(top)
    old, status = text_at_base(file_path, ref)
    if old is None:
        return old, status
    r = git(top, "merge-base", "HEAD", resolve_ref(top, ref), check=False)
    if r.returncode:
        print(f"note: no common commit with {ref} is in this checkout, so whether {rel} is behind it was not checked", file=sys.stderr)
        return old, None
    was = UC.read_at(top, r.stdout.decode().strip(), rel, git=git)
    lines = lambda x: {l.strip() for l in x.splitlines() if l.strip()}
    O, W, N = lines(old), lines((was or b"").decode("utf-8", "replace")), lines(text)
    if was is not None and ((O - W) - N or (W - O) & N):
        sys.exit(f"doc-hold: {rel} changed on {ref} since this branch was cut, and this copy does not have the change, so the "
                 f"draft would put the older wording back. Merge {ref} into the branch first")
    return old, None


def placeable(old, new, found):
    """The edits `found` between two copies of a document where they can be put
    back on `old`, else the same change as edits that can. UC.edits anchors an
    added block on its neighbour alone, which may stand twice in the document
    or anchor another edit; here each change takes in unchanged blocks until it
    has one place, and two that meet become one."""
    same = lambda es: UC.blocks(apply_edits_to_text(old, es)[0]) == UC.blocks(new)
    if same(found):
        return found
    A, B = UC.tight_blocks(old), UC.tight_blocks(new)
    parts = []
    for op, i, k, j, m in difflib.SequenceMatcher(a=[x for x, _ in A], b=[x for x, _ in B], autojunk=False).get_opcodes():
        if op == "replace" and k - i == m - j:
            parts += [[i + x, i + x + 1, j + x, j + x + 1] for x in range(k - i)]
        elif op != "equal":
            parts.append([i, k, j, m])
    n = 0
    while n < len(parts):
        i, k, j, m = parts[n]
        if n and parts[n - 1][1] >= i and (i == k or parts[n - 1][1] > i):
            parts[n - 1:n + 1] = [[parts[n - 1][0], k, parts[n - 1][2], m]]
            n -= 1
        elif i < k and j < m and len(spans_in_text(old, UC.joined(A[i:k]))) == 1:
            n += 1
        elif n and parts[n - 1][1] == i:   # it grows into the change before it
            parts[n - 1:n + 1] = [[parts[n - 1][0], k, parts[n - 1][2], m]]
            n -= 1
        elif i:
            parts[n] = [i - 1, k, j - 1, m]
        elif n + 1 < len(parts) and parts[n + 1][0] == k:
            parts[n:n + 2] = [[i, parts[n + 1][1], j, parts[n + 1][3]]]
        elif k < len(A):
            parts[n] = [i, k + 1, j, m + 1]
        else:
            break
    wider = [{"from": UC.joined(A[i:k]), "to": UC.joined(B[j:m])} for i, k, j, m in parts]
    if not same(wider):
        sys.exit("doc-hold: the changes to this document cannot be written as edits that apply would put back. Draft it in parts")
    return wider


def unheld_changes(old, new):
    """What differs between two copies of a list beside its entries' text and
    note, which are all an edit to a list holds."""
    items = lambda x: {e["id"]: e for e in json.loads(x).get("items") or [] if isinstance(e, dict) and e.get("id")}
    a, b = items(old), items(new)
    out = [f"{i} is added" for i in b if i not in a] + [f"{i} is removed" for i in a if i not in b]
    for i in a.keys() & b.keys():
        keys = sorted(k for k in {*a[i], *b[i]} - UC.ENTRY_FIELDS if a[i].get(k) != b[i].get(k))
        out += [f"{', '.join(keys)} of {i}"] if keys else []
    return sorted(out)


def cmd_draft(argv):
    argv, session = UC.flag(argv, "--session")
    argv, slug = UC.flag(argv, "--slug")
    argv, summary = UC.flag(argv, "--summary")
    argv, why = UC.flag(argv, "--why")
    argv, about = UC.flag(argv, "--about")
    argv, base = UC.flag(argv, "--base")
    argv, branch = UC.flag(argv, "--branch")
    argv, pr = UC.flag(argv, "--pr")
    argv, out_file = UC.flag(argv, "-o")
    force_new = "--new" in argv
    argv = [a for a in argv if a != "--new"]
    if len(argv) < 3:
        sys.exit("doc-hold: draft PATH [--session S] [--slug SLUG] [--summary TEXT] [--base REF] [-o FILE]")
    file_path = Path(argv[2])
    if not file_path.is_file():
        sys.exit(f"doc-hold: file not found: {file_path}")
    top, slug_repo, rel = repo_info(file_path)
    if not slug_repo:
        sys.exit(f"doc-hold: could not determine owner/repo for {top}")
    base_ref = base or "main"
    session = session or os.environ.get("CLAUDE_CODE_SESSION_ID", "")[:8]
    doc_slug = slug or re.sub(r"[^a-z0-9-]+", "-", file_path.stem.lower()).strip("-") or "doc"
    new_text = file_path.read_text(encoding="utf-8").replace("\r\n", "\n")
    old_text, _ = (None, None) if force_new else base_text(file_path, base_ref, new_text)
    is_new = old_text is None
    fref = f"{slug_repo}@{branch}:{rel}" if branch else f"{slug_repo}:{rel}"
    obj = {
        "schema": SCHEMA,
        "session": session,
        "slug": doc_slug,
        "summary": summary or (f"Add {rel}" if is_new else f"Update {rel}"),
        "file": fref,
        "base": base_ref,
    }
    bad = [x for x in check(obj) if x.startswith(("session ", "slug "))]
    if bad:
        sys.exit(f"doc-hold: {'; '.join(bad)}. Name it with --{bad[0].split()[0]}: hold takes no other form")
    if why:
        obj["why"] = why
    if about:
        obj["about"] = about.strip()
    if pr:
        obj["pr"] = pr
    if is_new:
        obj["new"] = True
        obj["content"] = new_text
    else:
        sha = blob_sha_at(top, base_ref, rel)
        if sha:
            obj["base_blob_sha"] = sha
        try:
            found = (UC.list_edits(old_text, new_text) if rel.endswith(".json") else
                     placeable(old_text, new_text, UC.edits(old_text, new_text)))
            beside = unheld_changes(old_text, new_text) if rel.endswith(".json") else []
        except ValueError as e:
            sys.exit(f"doc-hold: {e}")
        beside = f"a hold carries an entry's text and note alone, so it leaves out: {'; '.join(beside)}" if beside else ""
        if not found:
            sys.exit(f"doc-hold: no change between {rel} and {base_ref}" + (f" in an entry's text or note; {beside}" if beside else ""))
        if beside:
            print(f"note: {beside}", file=sys.stderr)
        obj["edits"] = found
    text_out = json.dumps(obj, indent=2, ensure_ascii=False) + "\n"
    if out_file:
        Path(out_file).write_text(text_out, encoding="utf-8")
        print(f"wrote {out_file}")
    else:
        sys.stdout.write(text_out)


def source_of(file_path, text):
    """The version a critic run read: the file's repository and path, the
    checkout's HEAD, the git blob id of the text read, and whether the file
    differed from HEAD. The blob id names the revision whatever is committed
    where; the committed draft holds the text under it."""
    top, slug_repo, rel = repo_info(file_path)
    head = git(top, "rev-parse", "HEAD", check=False).stdout.decode().strip()
    blob = git(top, "hash-object", "--stdin", data=text.encode("utf-8")).stdout.decode().strip()
    at_head = git(top, "rev-parse", "-q", "--verify", f"HEAD:{rel}", check=False).stdout.decode().strip()
    branch = git(top, "rev-parse", "--abbrev-ref", "HEAD", check=False).stdout.decode().strip()
    out = {"repo": slug_repo or "", "path": rel, "head": head, "blob": blob, "dirty": at_head != blob}
    if branch and branch != "HEAD":
        out["branch"] = branch
    return out


def draft_id(draft):
    session, slug = draft.get("session"), draft.get("slug")
    return f"{session}-{slug}" if session and slug else None


def said_in(d):
    """What a session wrote on a draft's critic runs: {place: words}, for each
    fault answered, change that answers one, and note."""
    out = {}
    for n, run in enumerate((d.get("review") or {}).get("runs") or [], 1):
        out[f"the note on run {n}"] = run.get("note")
        out.update({f"the answer to {n}.{j}": [x.get("answer"), x.get("why")] for j, x in enumerate(run.get("trips") or [], 1) if x.get("answer")})
        out.update({f"what {n}.c{j} answers": x.get("answers") for j, x in enumerate(run.get("changes") or [], 1)})
    return {k: v for k, v in out.items() if v}


def lacks(have, there):
    """What the draft `there` holds that `have` does not: a run, or what a
    session wrote on one."""
    runs = lambda d: (d.get("review") or {}).get("runs") or []
    mine = [x.get("report") for x in runs(have)]
    out = [f"run {n}" for n, x in enumerate(runs(there), 1) if x.get("report") not in mine]
    kept = said_in(have)
    return out or [k for k, v in said_in(there).items() if kept.get(k) != v]


def commit_draft(draft, before, store_dir, recorded=True):
    """Commit the draft to doc-drafts/<id>.json on the store's main. Refuses,
    writing nothing, when the committed draft is another document's, or holds
    what `before`, the draft as this command read it, lacks: a second session
    wrote on it since it was pulled. With `recorded` false the command only
    answered a run, and a draft that was never committed stays local."""
    rid = draft_id(draft)
    if not rid:
        print("warning: draft has no session and slug; not committed", file=sys.stderr)
        return None
    try:
        store = HoldStore(store_dir)
    except SystemExit as e:
        print(f"warning: draft not committed: {e}", file=sys.stderr)
        return None
    if not recorded and store.draft(rid) is None:
        return None
    n = len(draft["review"]["runs"])

    def build():
        there = store.draft(rid) or {}
        if there and document(there) != document(draft):
            sys.exit(f"doc-hold: the name {rid} is taken by a draft of {there.get('file')}; give this one another `slug`, "
                     "with draft --slug or in the draft file")
        runs = [len((d.get("review") or {}).get("runs") or []) for d in (there, before)]
        if runs[0] > runs[1]:
            sys.exit(f"doc-hold: {store.draft_at(rid)} holds {runs[0]} run(s) and this draft held {runs[1]}; "
                     f"run pull {rid} and record the run again")
        if lost := lacks(before, there):
            sys.exit(f"doc-hold: {store.draft_at(rid)} holds what this draft lacks ({', '.join(lost)}); pull {rid} into "
                     "another file with -o, and record this again there")
        return ({store.draft_at(rid): json.dumps(draft, indent=2, ensure_ascii=False) + "\n"},
                f"doc draft {rid}: run {n}" + ("" if recorded else " answered"), store.draft_at(rid))
    at = store.transact(build)
    print(f"committed: {at} (run {n}{'' if recorded else ', its answers'})")
    return at


def cmd_pull(argv, store_dir):
    argv, out_file = UC.flag(argv, "-o")
    if len(argv) < 3:
        sys.exit("doc-hold: pull <id> [-o FILE]")
    rid = argv[2]
    store = HoldStore(store_dir)
    d = store.draft(rid)
    if d is None:
        sys.exit(f"doc-hold: no committed draft {store.draft_at(rid)}")
    out = Path(out_file or f"{rid}.json")
    said = lambda x: [e["why"] for e in x.get("edits") or [] if e.get("why")]
    try:
        here = json.loads(out.read_text(encoding="utf-8")) if out.exists() else {}
        lost = lacks(d, here) + [f"the line {w!r}" for w in said(here) if w not in said(d)]
    except (ValueError, AttributeError):
        lost = ["a file that is no draft"]
    if lost:
        sys.exit(f"doc-hold: {out} holds what the committed draft lacks ({', '.join(lost)}), so it was not written over; "
                 "pull into another file with -o")
    out.write_text(json.dumps(d, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    runs = (d.get("review") or {}).get("runs") or []
    print(f"wrote {out} ({len(runs)} run(s), last {runs[-1].get('verdict') if runs else 'none'})")


def cmd_review(argv, store_dir=None):
    words = [a for a in UC.flag(argv, "--base")[0][2:] if a != "--local"]
    if len(words) == 2 and not words[1].startswith("--"):
        # The report comes on standard input. It is kept beside the draft until
        # it is recorded, so a refusal or a failed push does not lose it.
        kept = Path(words[0] + ".report.txt")
        kept.write_text(sys.stdin.read(), encoding="utf-8")
        try:
            cmd_review([*argv, str(kept)], store_dir)
        except SystemExit as e:
            sys.exit(f"{e}\nThe critic's report is kept in {kept}; record it with: doc-hold.py review {words[0]} {words[1]} {kept}")
        kept.unlink()
        return
    argv, base_ref = UC.flag(argv, "--base")
    local = "--local" in argv or os.environ.get("DOC_DRAFTS_LOCAL") == "1"
    argv = [a for a in argv if a != "--local"]
    out_path, want_spans = None, "--spans" in argv
    if want_spans:
        k = argv.index("--spans")
        out_path = argv[k + 1] if len(argv) > k + 1 else None
        argv = argv[:k]
    if len(argv) < 4:
        sys.exit("doc-hold: review DRAFT FILE --spans [OUT] | FILE [REPORT] | --answers ... | --kept ... | --note ...")
    draft_path = Path(argv[2])
    draft = json.loads(draft_path.read_text(encoding="utf-8")) if draft_path.exists() else {}
    runs = (draft.get("review") or {}).get("runs") or []
    recorded, before = False, PR.copy(draft)
    warn = lambda lines: [print("warning: " + x, file=sys.stderr) for x in lines]

    if argv[3] == "--kept":
        if len(argv) < 6 or not argv[5].strip():
            sys.exit("doc-hold: --kept takes the trip and why it is kept")
        try:
            UC.keep_trip(draft, argv[4], argv[5].strip())
        except ValueError as e:
            sys.exit(f"doc-hold: {e}")
        shown = [(n, r) for n, r in enumerate(runs, 1)]
    elif argv[3] == "--answers":
        if len(argv) < 6:
            sys.exit("doc-hold: --answers takes the change and trips")
        try:
            n = UC.answer_change(draft, argv[4], argv[5])
        except ValueError as e:
            sys.exit(f"doc-hold: {e}")
        shown = [(n, runs[n - 1])]
    elif argv[3] == "--note":
        if not runs or len(argv) < 5 or not argv[4].strip():
            sys.exit("doc-hold: --note takes one line on the latest run")
        runs[-1]["note"] = argv[4].strip()
        shown = [(len(runs), runs[-1])]
    elif UC.is_list(draft) or argv[3].endswith(".json"):
        raw = Path(argv[3]).read_text(encoding="utf-8").replace("\r\n", "\n")
        ref = base_ref or draft.get("base") or "main"
        old, why = base_text(argv[3], ref, raw)
        if old is None:
            sys.exit(f"doc-hold: could not read {argv[3]} at {ref}: {why}")
        top, _, rel = repo_info(argv[3])
        sha = blob_sha_at(top, ref, rel)
        if sha:
            draft["base_blob_sha"] = sha
        dropped = UC.refresh_entries(draft, UC.list_edits(old, raw))
        warn(f"edit {k} matched no edit now and was dropped" for k in dropped)
        ids = UC.entry_ids(draft)
        text, held = UC.list_reading(raw, ids)
        missing = [k for k, h in enumerate(held, 1) if not h]
        spans = [{"item": i} for i in ids]
        if want_spans:
            if not ids or missing:
                sys.exit("doc-hold: draft has missing list entries")
            draft_path.write_text(json.dumps(draft, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            block = UC.list_spans_text(argv[3], ids, text)
            if out_path:
                Path(out_path).write_text(block + "\n", encoding="utf-8")
            else:
                print(block)
            return
        report = Path(argv[4]).read_text(encoding="utf-8") if len(argv) > 4 else sys.stdin.read()
        UC.add_run(draft, text, report, spans=None if missing or not ids else spans)
        runs = draft["review"]["runs"]
        runs[-1]["source"] = source_of(argv[3], raw)
        recorded = True
        shown = [(n, r) for n, r in enumerate(runs, 1)][-2:]
    else:
        text = Path(argv[3]).read_text(encoding="utf-8").replace("\r\n", "\n")
        ref = base_ref or draft.get("base") or "main"
        top, _, rel = repo_info(argv[3])
        old = None
        if draft.get("new"):
            draft["content"] = text
        else:
            old, why = base_text(argv[3], ref, text)
            if old is None:
                sys.exit(f"doc-hold: could not read {argv[3]} at {ref}: {why}")
            sha = blob_sha_at(top, ref, rel)
            if sha:
                draft["base_blob_sha"] = sha
            try:
                dropped = UC.refresh_edits(draft, placeable(old, text, UC.edits(old, text)))
            except ValueError as e:
                sys.exit(f"doc-hold: {e}")
            warn(f"edit {k} matched no edit now and was dropped" for k in dropped)
        spans = UC.spans_of(draft, text, old if not draft.get("new") else None)
        missing = [k for k, s in enumerate(spans, 1) if s is None]
        if want_spans:
            if not spans or missing:
                sys.exit("doc-hold: draft has unplaced edits")
            draft_path.write_text(json.dumps(draft, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            if not runs:
                warn(UC.wrap_warnings(draft, text, spans))
            block = UC.spans_text(argv[3], spans)
            if out_path:
                Path(out_path).write_text(block + "\n", encoding="utf-8")
            else:
                print(block)
            return
        report = Path(argv[4]).read_text(encoding="utf-8") if len(argv) > 4 else sys.stdin.read()
        if not runs:
            warn(UC.wrap_warnings(draft, text, spans))
        UC.add_run(draft, text, report, spans=None if missing or not spans else spans)
        runs = draft["review"]["runs"]
        runs[-1]["source"] = source_of(argv[3], text)
        recorded = True
        warn(UC.tag_warnings(runs[-1], len(runs), text))
        shown = [(n, r) for n, r in enumerate(runs, 1)][-2:]

    # A run goes to main first, so a refusal leaves the draft as it was pulled;
    # an answer to one is kept here first, since nothing else holds it.
    if recorded and not local:
        commit_draft(draft, before, store_dir)
    draft_path.write_text(json.dumps(draft, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    if not recorded and not local:
        commit_draft(draft, before, store_dir, recorded=False)
    for n, r in shown:
        print("\n".join(UC.run_lines(r, n)))
        nxt = runs[n] if n < len(runs) else None
        if r.get("changes") or r.get("reflow"):
            print("\n".join(UC.change_lines(r, n, nxt)))


def about_trailer(r):
    """The commit message trailer naming what a hold is about, or ""."""
    about = str(r.get("about") or "").strip()
    return f"\n\nAbout: {about}" if about else ""


# web-tools is public, and node/test/public-github-links.test.mjs counts each
# file's links to the owner's private repositories exactly. The two lists are
# held to each other by doc-hold-script.test.mjs.
PUBLIC_REPOS = {"web-tools", "shortcut-tools", "wring", "wa-bills", "ise-tools", "alp", "uwmbsa"}
OWNER_URL = re.compile(r"(?<!blob:)https?://(?:(?:www\.)?github\.com/mehrlander/|raw\.githubusercontent\.com/mehrlander/"
                       r"|mehrlander\.github\.io/)([A-Za-z0-9._-]+)", re.I)


def private_links(text):
    """The links in `text` to a repository of the owner's that is not public."""
    name = lambda s: re.sub(r"\.git$", "", s.rstrip(".").lower())
    return [m.group(0) for m in OWNER_URL.finditer(str(text or "")) if name(m.group(1)) not in PUBLIC_REPOS]


def private_link_change(r, ks=None):
    """How many private links a hold on a web-tools document adds (negative:
    removes), over edits `ks` or all, and the numbers of the edits that add."""
    t = target_key(r)
    if not t or t[0].lower() != "mehrlander/web-tools":
        return 0, []
    if r.get("new"):
        n = len(private_links(r.get("content")))
        return n, []
    d = [(k, len(private_links(e.get("to"))) - len(private_links(e.get("from"))))
         for k, e in enumerate(r.get("edits") or [], 1) if (not ks or k in ks) and isinstance(e.get("to"), str)]
    return sum(n for _, n in d), [k for k, n in d if n > 0]


def link_note(n):
    return (f"adds {n} link(s) to a private repository, which web-tools' public-github-links test refuses" if n > 0 else
            f"removes {-n} link(s) to a private repository; in the commit that lands it, make the file's count in "
            "node/test/public-github-links.test.mjs match")


def unsaid_edits(r):
    """The numbers of the edits that carry no line of their own (`why`, a note
    or a proposal), where the hold has several: a single edit is what the
    hold's summary says."""
    es = r.get("edits") or []
    said = lambda e: any(str(x or "").strip() for x in
                         [e.get("why"), e.get("proposal"), *((n or {}).get("text") for n in e.get("notes") or [])])
    return [i for i, e in enumerate(es, 1) if not said(e)] if len(es) > 1 else []


def cmd_why(argv, store_dir):
    pairs = argv[3:]
    if len(pairs) < 2 or len(pairs) % 2:
        sys.exit("doc-hold: why DRAFT|<id> N TEXT [N TEXT ...]")
    path = Path(argv[2])
    store = None if path.is_file() else HoldStore(store_dir)
    r = json.loads(path.read_text(encoding="utf-8")) if store is None else store.release(argv[2])
    if not r:
        sys.exit(f"doc-hold: no draft or hold {argv[2]}")
    if store and r.get("status") != "held":
        sys.exit(f"doc-hold: {argv[2]} is {r.get('status')}, not held")
    said = lambda e: write_lines(argv[2], e, pairs)
    if store and "proposition" in r:
        def change(p, doc, rec):
            said(doc.get("edits") or [])
        store.amend(r["id"], change, f"doc hold {r['id']}: a line on {len(pairs) // 2} edit(s)" + about_trailer(r))
        r = store.release(r["id"])
    elif store:
        said(r.get("edits") or [])
        r["updated"] = UC.stamp()
        store.write(store.at(argv[2]), json.dumps(r, indent=2, ensure_ascii=False) + "\n",
                    f"doc hold {argv[2]}: a line on {len(pairs) // 2} edit(s)" + about_trailer(r))
    else:
        said(r.get("edits") or [])
        path.write_text(json.dumps(r, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    left = unsaid_edits(r)
    print(f"{argv[2]}: {len(pairs) // 2} line(s) written" + (f"; none yet on edit(s) {', '.join(map(str, left))}" if left else ""))


def write_lines(name, edits, pairs):
    """Set each edit's `why` from the N TEXT pairs of `why`."""
    for n, text in zip(pairs[::2], pairs[1::2]):
        if not n.isdigit() or not 1 <= int(n) <= len(edits):
            sys.exit(f"doc-hold: no edit {n}; {name} has {len(edits)}")
        text = " ".join(text.split())
        if not 0 < len(text) <= 100:
            sys.exit(f"doc-hold: edit {n}'s line is {len(text)} characters; write 1 to 100")
        edits[int(n) - 1]["why"] = text


def pairs_flag(argv):
    argv, text = UC.flag(argv, "--pairs")
    try:
        return argv, PR.pairs_of(text)
    except ValueError as e:
        sys.exit(f"doc-hold: --pairs: {e}")


def check_record(store, r):
    """Exits where the inquiry record a hold names, or a question of it, is
    not in the store."""
    if r.get("inquiry_record"):
        m = re.fullmatch(UC.INQUIRY_RECORD, str(r["inquiry_record"]))
        rec = store.record(m.group(1)) if m else None
        rerrs = UC.record_errors(r["inquiry_record"], lambda _: rec)
        if rerrs:
            sys.exit("doc-hold: " + "; ".join(rerrs))


def check_wording(r, existing, rid, replaces):
    """The refusals on a hold's own wording, before it is written: text
    another hold edits, a link to a private repository, an edit that says
    nothing of itself."""
    held = [i for i in same_target(r, existing, rid) if i not in replaces]
    # Several holds may stand on one document while their edits touch
    # different text (owner, 2026-12-23, inquiry matters-gz4meg).
    clash = {i: p for i in held if (p := touching(r, json.loads(existing[i])))}
    if clash:
        t = target_key(r)
        what = lambda p: ("" if p == [(0, 0)] else " (edit " + "; edit ".join(f"{a} here, {b} there" for a, b in p) + ")")
        sys.exit(f"doc-hold: {', '.join(i + what(p) for i, p in clash.items())} already holds {t[0]}:{t[2]} text this "
                 f"one edits; pass --replaces {','.join(clash)}, carrying its other edits, or leave that text alone")
    if held:
        print(f"note: also held on {target_key(r)[2]}, on other text: {', '.join(held)}. Check that the wording agrees",
              file=sys.stderr)

    links, adds = private_link_change(r)
    if links > 0:
        sys.exit(f"doc-hold: {'edit(s) ' + ', '.join(map(str, adds)) if adds else 'the document'}: {link_note(links)}. "
                 "Name the path in backticks, without a link")
    unsaid = unsaid_edits(r)
    if unsaid:
        sys.exit(f"doc-hold: say in one line what edit(s) {', '.join(map(str, unsaid))} each do, for the tooltip the "
                 "owner reads on them: why DRAFT N \"<line>\" [N \"<line>\" ...]")


def name_free(store, r, rid, gone):
    """The held documents already under the name `rid`, which holding `r` again
    replaces, beside those in `gone`. Exits where one is of another file: the
    session used the name before, and that document would be closed by this."""
    same = [h for h in store.named(rid) if h.get("status") == "held" and h.get("id") not in gone]
    other = next((h for h in same if document(h) != document(r)), None)
    if other:
        sys.exit(f"doc-hold: the name {rid} is taken by {other['id']}, on {other.get('file')}. Give this draft another `slug`, "
                 f"with draft --slug or in the draft file; where the document moved, pass --replaces {other['id']}")
    return same


def hold_proposition(store, r, replaces, picked, new_title, new_why, pairs, role=None):
    """`hold` on a converted store: each edit goes to one proposition. A
    document --replaces names keeps its number and its entry, with the next
    draft; the same <session>-<slug> held again replaces its own."""
    check_record(store, r)
    if role and not new_title:
        sys.exit("doc-hold: --role is a new proposition's, with --new-proposition; proposition role N NAME changes one already filed")
    filed_by = store.role_named(role) if role else store.role_held()
    rid, target = f"{r['session']}-{r['slug']}", target_key(r)

    def build():
        now = UC.stamp()
        props, ids = PR.copy({str(n): p for n, p in store.state[0].items()}), dict(store.state[1])
        ms, gone = store.matters(), []
        for x in replaces:
            hit = [h for h in store.named(x) if h.get("status") == "held"]
            if not hit:
                sys.exit(f"doc-hold: --replaces {x}: no held release with that id")
            gone += [h for h in hit if h["id"] not in {g["id"] for g in gone}]
        gone += name_free(store, r, rid, {g["id"] for g in gone})
        old = [h["id"] for h in gone if "proposition" not in h]
        if old:
            sys.exit(f"doc-hold: {', '.join(old)} is still in the old store; run convert-propositions.py again first")

        # Which proposition each edit goes to: the draft's own `matters`, then
        # the replaced edits it overlaps, then the flags for what is left.
        q = PR.copy(r)
        for e in q.get("edits") or []:
            if not e.get("why"):
                e.update({"why": o["why"] for h in gone for o in h.get("edits") or []
                          if o.get("why") and (o.get("from"), o.get("to")) == (e.get("from"), e.get("to"))})
        own = [{**m, "id": store.matter_id(str(m.get("id") or ""))} for m in q.get("matters") or []]
        flags = [store.matter_id(x) for x in picked]
        mine, inherited = MT.inherit(q, {h["id"]: h for h in gone}, ms)
        said, over = MT.covered({"matters": own}), MT.covered({"matters": mine})
        for m in mine:
            keep = [c for c in m["covers"] if c["edit"] not in said
                    and (len(over[c["edit"]]) == 1 or len(over[c["edit"]] & set(flags)) != 1 or m["id"] in flags)]
            if keep:
                own.append({**m, "covers": keep})
        if own:
            q["matters"] = own
        else:
            q.pop("matters", None)
        use = flags or ([] if new_title or new_why else inherited)
        n_edits = 0 if q.get("new") else len(q.get("edits") or [])
        loose = [k for k in range(1, n_edits + 1) if k not in MT.covered(q)]
        if len(use) + bool(new_title or new_why) > 1 and (loose or not n_edits):
            sys.exit(f"doc-hold: {'edit(s) ' + ', '.join(map(str, loose)) if loose else 'a new document'} would go under "
                     f"several propositions ({', '.join(use + ([new_title] if new_title else []))}); an edit belongs to one, "
                     "so name one with --proposition, or list each edit's in the draft's `matters`")
        try:
            q, touched = MT.assign(q, ms, use, new_title, new_why, now)
        except ValueError as e:
            sys.exit(f"doc-hold: {e}")
        cover = MT.covered(q)
        twice = [k for k, v in sorted(cover.items()) if len(v) > 1]
        if twice:
            sys.exit(f"doc-hold: edit(s) {', '.join(map(str, twice))} fall under several propositions "
                     f"({', '.join(sorted(set().union(*(cover[k] for k in twice))))}); an edit belongs to one, so name it "
                     "with --proposition, or list each edit's in the draft's `matters`")
        bad = check(q)
        if bad:
            sys.exit("doc-hold: " + "; ".join(bad))
        check_wording(q, store.releases(), rid, [h["id"] for h in gone])

        # Write each part into its proposition.
        changed, placed, outside, started = {}, {}, {}, []
        for mid, m in touched.items():
            ks = sorted(k for k, v in cover.items() if mid in v) if n_edits else None
            if mid in props:
                p = props[mid]
            elif mid in ms:
                sys.exit(f"doc-hold: proposition {mid} is still in the old store; run convert-propositions.py again first")
            else:
                n = PR.next_number({int(k): 1 for k in props}, ids)
                came = next((x["role"] for h in gone if (x := props[str(h["proposition"]["n"])]).get("role")), "")
                mine_is = role or came or filed_by
                p = props[str(n)] = PR.start(n, props.values(), now, m["title"], m["why"], **({"role": mine_is} if mine_is else {}))
                started.append(n)
            if pairs:
                p["pairs"] = pairs
            doc, out = PR.part(q, ks)
            doc = {"status": "held", "draft": 1, "created": now, "updated": now,
                   **{k: v for k, v in doc.items() if k not in ("status", "draft", "created", "updated", "closed", "was")}}
            spot = next((h["proposition"]["document"] for h in gone
                         if h["proposition"]["n"] == p["n"] and document(h) == document(q)), None)
            other = [i for i, d in enumerate(p["documents"], 1) if d["status"] == "held" and i != spot and document(d) == document(q)]
            if other:
                sys.exit(f"doc-hold: proposition {p['n']} already holds {target[0]}:{target[2]} as {p['n']}-{other[0]}; "
                         f"pass --replaces {p['n']}-{other[0]}, carrying its other edits")
            if spot:
                was = p["documents"][spot - 1]
                doc.update(draft=was["draft"] + 1, created=was["created"])
                earlier = sorted({*(was.get("was") or []), PR.draft_id(was)} - {rid})
                if earlier:
                    doc["was"] = earlier
                p["documents"][spot - 1] = doc
            else:
                p["documents"].append(doc)
                spot = len(p["documents"])
            if r["session"] not in p["sessions"]:
                p["sessions"].append(r["session"])
            p["updated"] = now
            changed[p["n"]], placed[mid], outside[mid] = p, (p["n"], spot), out
        for mid, out in outside.items():
            for k in out:
                need = {"proposition": placed[next(iter(cover[k]))][0]}
                p = changed[placed[mid][0]]
                if need not in p.setdefault("needs", []):
                    p["needs"].append(need)
        ids_here = [f"{n}-{i}" for n, i in placed.values()]
        for h in gone:
            if h["id"] in ids_here:
                continue
            p = props[str(h["proposition"]["n"])]
            p["documents"][h["proposition"]["document"] - 1].update(
                status="closed", updated=now, closed={"at": now, "decision": "Replaced", "note": f"replaced by {', '.join(ids_here)}"})
            p["updated"] = now
            changed[p["n"]] = p
        for p in changed.values():
            PR.settle(p, now, f"replaced by {', '.join(ids_here)}")
        PR.point(ids, rid, [n for n, _ in placed.values()])
        files = store.prop_files(changed.values(), ids)
        msg = "; ".join(f"proposition {n}: " + ("draft " + str(changed[n]["documents"][i - 1]["draft"]) + " of" if
                        changed[n]["documents"][i - 1]["draft"] > 1 else "held") + f" {n}-{i}" for n, i in placed.values()) + f" ({rid})"
        if document(store.draft(rid) or {}) == document(r):
            files[store.draft_at(rid)] = None
            msg += f"; draft {store.draft_at(rid)} removed"
        return files, msg + about_trailer(r), (changed, list(placed.values()), started)

    changed, placed, started = store.transact(build)
    for n, i in placed:
        print(f"{store.props_path}/{n}.json")
    for n, p in changed.items():
        print(f"Proposition {n} ({p['status']}): {p['title']}")
    for n, i in placed:
        print(f"Props view: {APP_DOCS}{n}-{i}")
    say_animals(changed[n] for n in started)
    if target and not target[1]:
        print(f"If you are on a feature branch without Doc-branch-approved, revert your working copy now: git checkout -- {target[2]}")


def say_animals(ps):
    for p in ps:
        print(f"Animal: {p['animal']} for proposition {p['n']}" if p.get("animal") else
              f"Animal: none for proposition {p['n']}, since every one is an open proposition's. Once some close: proposition animals")


def cmd_hold(argv, store_dir):
    argv, replaces = UC.flag(argv, "--replaces")
    argv, about = UC.flag(argv, "--about")
    argv, picked = UC.flag(argv, "--matter")
    argv, new_title = UC.flag(argv, "--new-matter")
    argv, new_why = UC.flag(argv, "--matter-why")
    argv, role = UC.flag(argv, "--role")
    argv, pairs = pairs_flag(argv)
    picked = [x.strip() for x in (picked or "").split(",") if x.strip()]
    replaces = [x.strip() for x in (replaces or "").split(",") if x.strip()]
    if len(argv) > 2:
        r = json.loads(Path(argv[2]).read_text(encoding="utf-8"))
    else:
        r = json.load(sys.stdin)
    if about:
        r["about"] = about.strip()
    if not (r.get("review") or {}).get("runs"):
        sys.exit("doc-hold: run peeves-critic and record review DRAFT FILE REPORT before holding")
    last = r["review"]["runs"][-1]
    if last.get("verdict") == "unknown" and not str(last.get("note") or "").strip():
        sys.exit("doc-hold: the latest peeves-critic report could not be read as a pass or a fail. Read it: where the critic "
                 "passed the text, say so with review DRAFT --note TEXT, and otherwise record another run")
    if last.get("verdict") == "fail" and not str(last.get("note") or "").strip():
        sys.exit("doc-hold: the latest peeves-critic run failed. Fix the trips and record a passing run, "
                 "or say why the release stands as it is with review DRAFT --note TEXT")
    unread = UC.unread_edits(r)
    if unread:
        sys.exit(f"doc-hold: critic last run did not read edit(s) {', '.join(map(str, unread))}")
    UC.file_edits(r)
    errs = check(r)
    if not errs and UC.is_list(r):
        repo, ref, path, _ = UC.list_target(r)
        items = UC.list_at(repo, r.get("base") or ref or "main", path)
        errs = [items] if isinstance(items, str) else UC.entry_base_errors(r, items)
    if errs:
        sys.exit("doc-hold: " + "; ".join(errs))

    rid = f"{r['session']}-{r['slug']}"
    store = HoldStore(store_dir)
    if store.converted:
        return hold_proposition(store, r, replaces, picked, new_title, new_why, pairs, role)
    if role:
        sys.exit("doc-hold: --role is a proposition's, and this store is not converted yet")
    if pairs:
        sys.exit("doc-hold: --pairs is a proposition's, and this store is not converted yet")
    existing = store.releases()
    # A replacing hold inherits the replaced holds' matters (matters.inherit):
    # each new edit goes under the matters whose old edits it overlaps, and
    # the rest under every inherited matter unless --matter or --new-matter
    # names where they go.
    if replaces:
        old = {}
        for i in replaces:
            try:
                old[i] = json.loads(existing[i])
            except (KeyError, ValueError):
                pass
        # An edit the replaced hold already made keeps the line written on it.
        for e in r.get("edits") or []:
            if not e.get("why"):
                e.update({"why": o["why"] for x in old.values() for o in x.get("edits") or []
                          if o.get("why") and (o.get("from"), o.get("to")) == (e.get("from"), e.get("to"))})
        own, inherited = MT.inherit(r, old, store.matters())
        if own:
            r = {**r, "matters": (r.get("matters") or []) + own}
        if inherited and not picked and not new_title and not new_why:
            picked = inherited
    # Every held edit belongs to a matter (matters.py): name the matters
    # before anything is written, so a refusal writes nothing.
    try:
        r, touched = MT.assign(r, store.matters(), picked, new_title, new_why, UC.stamp())
    except ValueError as e:
        sys.exit(f"doc-hold: {e}")
    errs = check(r) + [f"matter {mid}: {x}" for mid, m in touched.items() for x in MT.errors(m)]
    if errs:
        sys.exit("doc-hold: " + "; ".join(errs))
    check_record(store, r)

    closing = {}
    for old_id in replaces:
        old_obj = json.loads(existing[old_id]) if old_id in existing else None
        if old_id == rid or not old_obj or old_obj.get("status") != "held":
            sys.exit(f"doc-hold: --replaces {old_id}: no held release with that id")
        old_obj.update(status="closed", updated=UC.stamp(),
                       closed={"at": UC.stamp(), "decision": "Replaced", "note": f"replaced by {rid}"})
        closing[store.at(old_id)] = json.dumps(old_obj, indent=2, ensure_ascii=False) + "\n"

    check_wording(r, existing, rid, replaces)
    name_free(store, r, rid, replaces)

    prev = json.loads(store.read(f"{rid}.json") or "{}")
    r = {
        "schema": SCHEMA,
        "id": rid,
        "status": "held",
        "created": prev.get("created") or UC.stamp(),
        "updated": UC.stamp(),
        **{k: v for k, v in r.items() if k not in ("schema", "id", "status", "created", "updated")},
    }
    msg = f"doc hold {rid}: " + ("updated" if prev else "held")
    if closing:
        msg += ", replacing " + ", ".join(posixpath.basename(n)[:-5] for n in closing)
    # A matter left covering only closed holds by --replaces settles.
    status_of = lambda i: "held" if i == rid else (json.loads(existing[i]).get("status") if i in existing else None)
    replaced = set(replaces)
    for mid, m in store.matters().items():
        if mid not in touched and any(x.get("id") in replaced for x in m.get("releases") or []):
            st = MT.settle(m, lambda i: "closed" if i in replaced else status_of(i))
            if st != m.get("status"):
                touched[mid] = {**m, "status": st, "updated": UC.stamp()}
    msg += "; matter " + ", ".join(sorted(touched))
    drafted = {store.draft_at(rid): None} if document(store.draft(rid) or {}) == document(r) else {}
    if drafted:
        msg += f"; draft {store.draft_at(rid)} removed"
    msg += about_trailer(r)
    written = store.write_many({store.at(rid): json.dumps(r, indent=2, ensure_ascii=False) + "\n", **closing,
                                **store.matter_files(touched.values()), **drafted}, msg)[0]
    print(written)
    for mid in touched:
        print(f"Matter: {mid} ({touched[mid]['status']}): {touched[mid]['title']}")
    print(f"Props view: {APP_DOCS}{rid}")
    t = target_key(r)
    if t and not t[1]:
        print(f"If you are on a feature branch without Doc-branch-approved, revert your working copy now: git checkout -- {t[2]}")


def cmd_list(argv, store_dir):
    argv, repo_f = UC.flag(argv, "--repo")
    argv, path_f = UC.flag(argv, "--path")
    argv, sess_f = UC.flag(argv, "--session")
    show_all = "--all" in argv
    as_json = "--json" in argv
    prefix = f"{sess_f}-" if sess_f else ""
    store = HoldStore(store_dir)
    rows = []
    for rid, raw in store.releases(prefix).items():
        try:
            r = json.loads(raw)
        except ValueError:
            continue
        if not show_all and r.get("status") != "held":
            continue
        t = target_key(r)
        if repo_f and (not t or t[0] != repo_f):
            continue
        if path_f and (not t or t[2] != path_f):
            continue
        rows.append(r)
    rows.sort(key=lambda x: x.get("created", ""), reverse=True)
    if as_json:
        print(json.dumps(rows, indent=2, ensure_ascii=False))
        return
    for r in rows:
        print(f"{r.get('id')}: [{r.get('status')}] {r.get('file')} — {r.get('summary') or r.get('brief') or ''}")


def cmd_decisions(argv, store_dir):
    if len(argv) < 3:
        sys.exit("doc-hold: decisions ID")
    rid = argv[2]
    store = HoldStore(store_dir)
    rows = store.decisions(rid)
    rel = json.loads(store.read(f"{rid}.json") or "null")
    if rel is None and not (store.converted and PR.resolve(rid, *store.state[:2])):
        sys.exit(f"doc-hold: no hold {rid} on main")
    for row in rows:
        print("\n".join(UC.answer_lines(row, rel)))
    if not rows:
        print(f"doc-hold: no decisions for {rid}")
    noted = UC.note_lines(store.notes(), rid, store.path)
    if rel and "proposition" in rel:
        noted = [l for i in [PR.draft_id(rel), *(rel.get("was") or [])] for f in store.folders
                 for l in UC.note_lines(store.notes(), i, f)]
        noted += UC.note_lines(store.notes(), str(rel["proposition"]["n"]), store.props_path)
    if noted:
        print("\n".join(noted))


VERSIONS = "docs/doc-versions.csv"


def raise_version(root, rel, rid):
    """Write the version hold `rid` gives the document `rel` in the checkout's
    docs/doc-versions.csv, and return its number. None, with nothing written,
    where the checkout keeps no such file, the file has no row for `rel`, or
    the wording is HEAD's, line breaks aside. Everything applied before one
    commit is one version: a row HEAD lacks takes the id, not a second row."""
    path = root / VERSIONS
    if not path.is_file():
        return None
    head = lambda p: (UC.read_at(root, "HEAD", p, git=git) or b"").decode("utf-8", "replace")
    table = lambda text: list(csv.DictReader(io.StringIO(text)))
    rows = table(path.read_text(encoding="utf-8"))
    at = [i for i, x in enumerate(rows) if x["document"] == rel]
    if not at or head(rel).split() == (root / rel).read_text(encoding="utf-8").split():
        return None
    row = rows[at[-1]]
    if any(x["document"] == rel and x["version"] == row["version"] for x in table(head(VERSIONS))):
        row = {**row, "version": str(int(row["version"]) + 1), "propositions": ""}
        rows.insert(at[-1] + 1, row)
    ids = [x for x in row["propositions"].split(";") if x]
    if rid not in ids:
        row.update(date=f"{datetime.datetime.now(datetime.timezone.utc):%Y-%m-%d}", propositions=";".join([*ids, rid]))
        out = io.StringIO()
        w = csv.DictWriter(out, list(row), lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
        path.write_text(out.getvalue(), encoding="utf-8", newline="\n")
    return row["version"]


def landed(r, rid, words, root, path):
    version = raise_version(root, path, rid)
    if version:
        print(f"{path} is now version {version}. Commit {VERSIONS} with it.")
    print(f'Commit trailer: Doc-change-approved: "{words}" -> {path}')
    if about_trailer(r):
        print("Commit trailer: " + about_trailer(r).strip())


def in_the_way(store, r, root, dest, cur):
    """Why the file standing where the new document `r` goes, reading `cur`, is
    not to be written over: main has it, or its text is in no commit. "" where
    this branch committed it or an earlier draft of `r` put it there."""
    _, _, rel = target_key(r)
    if text_at_base(dest, r.get("base") or "main")[0] is not None:
        return "which is on main"
    saved = UC.read_at(root, "HEAD", rel, git=git)
    if saved is not None and saved.decode("utf-8", "replace").replace("\r\n", "\n") == cur:
        return ""
    at = r.get("proposition") or {}
    if at.get("draft", 1) > 1:
        for past in past_texts(store.repo, store.ref, f"{store.props_path}/{at['n']}.json", 30):
            docs = UC.parsed(past, f"an earlier {at['n']}.json").get("documents") or []
            if any(d.get("content") == cur for d in docs[at["document"] - 1:at["document"]]):
                return ""
    return "which no commit holds"


def entry_of(text, item):
    """The {text, note} of a list entry the owner reworded, which the Props view
    shows as one text (UC.entry_text); None where it is no longer in that form."""
    m = re.fullmatch(r"\*\*(.+?)\*\*(?: · `" + re.escape(item) + r"`)?(?:\n\n(.+))?\s*", str(text), re.S)
    return m and {"text": m.group(1), **({"note": m.group(2).rstrip()} if m.group(2) else {})}


def cmd_apply(argv, store_dir):
    argv, repo_dir = UC.flag(argv, "--repo-dir")
    argv, matter_id = UC.flag(argv, "--matter")
    argv, owner_words = UC.flag(argv, "--owner-words")
    argv, said = UC.flag(argv, "--said")
    argv = [a for a in argv if a != "--all-edits"]  # what --owner-words means
    if len(argv) < 3:
        sys.exit("doc-hold: apply ID [--repo-dir DIR] [--proposition M] [--owner-words TEXT --said WHERE_WHEN]")
    if owner_words is not None and not (owner_words.strip() and (said or "").strip()):
        sys.exit("doc-hold: --owner-words quotes the owner approving this hold, and --said names where and when")
    rid = argv[2]
    store = HoldStore(store_dir)
    r = store.release(rid)
    rid = r.get("id") or rid
    if r.get("status") == "closed":
        still_held(r, rid)
    if r.get("status") == "released":
        print(f"note: {rid} is already closed as released", file=sys.stderr)
    if matter_id:
        matter_id = store.matter_id(matter_id)
    t = target_key(r)
    if not t:
        sys.exit(f"doc-hold: release {rid} has invalid file {r.get('file')!r}")
    if owner_words is not None:
        decs, words = None, f"{quote_safe(owner_words)} ({quote_safe(said)})"
    else:
        decs, words = authorization(store, rid)
    root = Path(repo_dir or os.getcwd()).resolve()
    if git(root, "rev-parse", "--show-toplevel", check=False).returncode:
        sys.exit(f"doc-hold: {rid} is on {t[0]}, and {root} is no checkout; name that repository's with --repo-dir")
    top, here, _ = repo_info(root)
    if here.lower() != t[0].lower():
        sys.exit(f"doc-hold: {rid} is on {t[0]}, and {top} is a checkout of {here or 'no repository: it has no origin'}; "
                 "name the right one with --repo-dir")
    root = Path(top)
    dest = root / t[2]
    if r.get("new"):
        content = r.get("content")
        if not isinstance(content, str):
            sys.exit(f"doc-hold: release {rid} is new: true without content")
        cur = dest.read_text(encoding="utf-8") if dest.exists() else None
        if cur == content:
            print(f"{t[2]} already reads as {rid} proposes.")
        else:
            why = in_the_way(store, r, root, dest, cur) if cur is not None else ""
            if why:
                sys.exit(f"doc-hold: {t[2]} is already there with other text, {why}, and {rid} would replace it whole. "
                         "Draft the change to it as edits, or move that file away first")
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(content, encoding="utf-8", newline="\n")
            print(f"Applied new document {t[2]} from {rid}.")
        landed(r, rid, words, root, t[2])
        return
    if not dest.is_file():
        sys.exit(f"doc-hold: target file does not exist: {dest}")
    keep_idx = None
    if matter_id:
        res = UC.closure(r, matter_id, lambda oid: json.loads(store.read(f"{oid}.json") or "null"))
        # closure() returns the edits a matter needs as {call, edit, ...}; this
        # release's own are those with call None (another release's carry its id).
        keep_idx = [x["edit"] - 1 for x in res["edits"] if x["call"] is None]
    # Only what was decided lands: an edit the owner left open, or that the
    # decision does not list, stays held.
    if decs:
        said_yes = {d.get("edit") for d in decs if isinstance(d, dict) and d.get("decision") in ("confirmed", "amended", "applied")}
        said_no = {d.get("edit") for d in decs if isinstance(d, dict) and d.get("decision") == "discarded"}
        n = len(r.get("edits") or [])
        waiting = [k for k in range(1, n + 1) if k not in said_yes | said_no and (keep_idx is None or k - 1 in keep_idx)]
        if waiting:
            print(f"note: edit(s) {', '.join(map(str, waiting))} undecided and not applied", file=sys.stderr)
            keep_idx = [k for k in (keep_idx if keep_idx is not None else range(n)) if k + 1 not in waiting]
        if not said_yes:
            sys.exit(f"doc-hold: {rid} has no decided edit to apply" if waiting else
                     f"doc-hold: the owner discarded {rid}; close it with: doc-hold.py close {rid} discarded")
        if keep_idx is not None and not keep_idx:
            sys.exit(f"doc-hold: {rid} has no decided edit to apply")
    cur = dest.read_text(encoding="utf-8")
    if UC.is_list(r):
        doc = json.loads(cur)
        sets = []
        dec_map = {d.get("edit"): d for d in (decs or []) if isinstance(d, dict)}
        for i, e in enumerate(r.get("edits") or [], 1):
            if keep_idx is not None and (i - 1) not in keep_idx:
                continue
            d = dec_map.get(i, {})
            if d.get("decision") == "discarded":
                continue
            item = e.get("item") or (r["file"].split("#", 1)[1] if "#" in r["file"] else "")
            to = e.get("to")
            if d.get("decision") == "amended" and d.get("to") is not None:
                to = entry_of(d["to"], item)
                if not to:
                    sys.exit(f"doc-hold: the owner reworded entry {item} in a form this cannot take apart, so nothing was "
                             f"written. Write it by hand:\n{d['to']}")
            sets.append((item, e.get("from"), to))
        side = lambda x: {k: x[k] for k in ("text", "note") if x.get(k)}
        done = 0
        for item_id, was, vals in sets:
            hit = next((x for x in doc.get("items") or [] if isinstance(x, dict) and x.get("id") == item_id), None)
            if not hit:
                sys.exit(f"doc-hold: list entry {item_id} not found")
            if side(hit) == side(vals):
                done += 1
                continue
            if side(hit) != side(was or {}):
                sys.exit(f"doc-hold: could not apply {rid} cleanly: entry {item_id} of {t[2]} has changed since the edit was "
                         f"drafted, and nothing was written. It now reads:\n{UC.entry_text(item_id, hit)}")
            for k in ("text", "note"):
                if vals.get(k) is None:
                    hit.pop(k, None)
                else:
                    hit[k] = vals[k]
        dest.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
        print(f"Applied {len(sets) - done} list entry edit(s){f' ({done} already present)' if done else ''} to {t[2]} from {rid}.")
        landed(r, rid, words, root, t[2])
        return
    # Another hold may have landed in this one's paragraph or list.
    nxt, applied, skipped, err = apply_edits_to_text(
        cur, r.get("edits") or [], decs, keep_idx, lambda e: refit_from(e, past_texts(root, "HEAD", t[2]), cur))
    if err:
        sys.exit(f"doc-hold: could not apply {rid} cleanly: {err}")
    dest.write_text(nxt, encoding="utf-8", newline="\n")
    print(f"Applied {applied} edit(s) ({skipped} already present) to {t[2]} from {rid}.")
    if t[0].lower() == "mehrlander/web-tools":
        links = len(private_links(nxt)) - len(private_links(cur))
        if links:
            print(f"warning: {t[2]} {link_note(links)}", file=sys.stderr)
    landed(r, rid, words, root, t[2])


class Refit:
    """The held edits on hold `r`'s document that no longer stand on main,
    moved onto the text it has now (refit), so the app finds them again. The
    draft does not go up: refit changes no line the edit removes or adds, so
    a decision on the draft still covers it. Main is read once, from a local
    checkout; `run(props)` is then made on every attempt at the push, and
    `lines` says what the last one did."""

    def __init__(self, store, r):
        self.store, self.lines, self.r = store, [], r
        t = target_key(r)
        self.key = t if t and not t[1] and not UC.is_list(r) else None
        self.dir = self.key and find_checkout(t[0], [Path(store.repo).resolve().parent, Path.cwd().parent])
        if self.dir:
            fetch_main(self.dir)
            self.main = main_text_of(r, [], {t[0]: self.dir})

    def run(self, props):
        """The propositions changed, from `props` {number: record}."""
        self.lines, out = [], {}
        here = [h for p in props.values() for h in PR.holds(p)
                if h.get("status") == "held" and target_key(h) == self.key and h.get("edits")] if self.key else []
        if here and not self.dir:
            self.lines = [f"note: no checkout of {self.key[0]} here, so {', '.join(h['id'] for h in here)} on {self.key[2]} "
                          "were not checked against its new text. Beside one, run: doc-hold.py refit " + here[0]["id"]]
            return []
        for h in here:
            at = h["proposition"]
            p = PR.copy(out.get(at["n"]) or props[at["n"]])
            doc, moved, lost = p["documents"][at["document"] - 1], [], []
            # A text the owner wrote for an edit was written on the old `from`:
            # apply moves the two together.
            last = next((x for x in reversed(self.store.decisions(h["id"])) if x.get("decisions")), {})
            own = {d.get("edit") for d in last.get("decisions") or [] if d.get("decision") == "amended"}
            for k, e in enumerate(doc["edits"], 1):
                if spans_in_text(self.main, e["from"]) or k in own:
                    continue
                new = refit_from(e, past_texts(self.dir, "origin/main", self.key[2]), self.main)
                if new:
                    e.update(new)
                    moved.append(k)
                elif not spans_in_text(self.main, e["to"]):
                    lost.append(k)
            num = lambda ks: f"edit{'s' * (len(ks) > 1)} {', '.join(map(str, ks))}"
            if moved:
                p["updated"] = doc["updated"] = UC.stamp()
                out[p["n"]] = p
                self.lines.append(f"{h['id']}: {num(moved)} moved onto the text now on main, the change the same")
            if lost:
                self.lines.append(f"{h['id']}: {num(lost)} left as held: main no longer has the text, and the change could not "
                                  f"be moved onto what it has. Redraft with hold --replaces {h['id']}")
        if here and not self.lines and self.r.get("status") != "held" and not wording_on_main(self.r, self.main):
            self.lines = [f"note: main does not read as {self.r['id']} proposed. If its landing is still to reach main, run "
                          f"after it: doc-hold.py refit {here[0]['id']}"]
        return list(out.values())


def cmd_refit(argv, store_dir):
    if len(argv) < 3:
        sys.exit("doc-hold: refit ID, a hold on the document whose held edits to move onto main's text")
    store = HoldStore(store_dir)
    r = store.release(argv[2])
    if "proposition" not in r:
        sys.exit(f"doc-hold: {argv[2]} is in the old store")
    fit = Refit(store, r)
    if fit.run(store.state[0]):
        store.transact(lambda: (store.prop_files(fit.run(store.state[0])), f"held edits on {fit.key[2]}: moved onto main's text", None))
    print("\n".join(fit.lines) or f"every held edit on {r['file']} stands on main")


def still_held(rec, rid):
    """Exits where the hold `rid` was decided already, saying how."""
    if rec.get("status") != "held":
        was = rec.get("closed") or {}
        sys.exit(f"doc-hold: {rid} is {rec.get('status')}, not held: {was.get('decision', '')} {was.get('at', '')}".rstrip(" :"))


def owner_verdicts(store, rid):
    """{edit: decision} of the last Props view line that decides `rid`'s edits
    one by one; {} where none does."""
    line = next((x for x in reversed(store.decisions(rid)) if x.get("decisions") and "decision" not in x), {})
    return {d.get("edit"): d.get("decision") for d in line.get("decisions") or [] if isinstance(d, dict)}


def cmd_close(argv, store_dir):
    argv, by = UC.flag(argv, "--by")
    whole = "--all" in argv
    argv = [a for a in argv if a != "--all"]
    if len(argv) < 4:
        sys.exit("doc-hold: close ID DECISION [NOTE] [--by AGENT] [--all]")
    rid, decision = argv[2], argv[3]
    note = argv[4] if len(argv) > 4 else ""
    word = decision.strip().lower()
    if word not in RELEASED_DECISIONS | CLOSED_DECISIONS:
        sys.exit(f"doc-hold: {decision!r} is no decision a hold closes with; use released, applied or approved where the "
                 f"wording landed, else {', '.join(sorted(CLOSED_DECISIONS))}")
    store = HoldStore(store_dir)
    r = store.release(rid)
    now = UC.stamp()
    status = "released" if word in RELEASED_DECISIONS else "closed"

    def closable(rec):
        still_held(rec, rid)
        by_edit = owner_verdicts(store, rid) if status == "released" and not whole else {}
        left = [k for k in range(1, len(rec.get("edits") or []) + 1) if by_edit.get(k) not in SETTLED] if by_edit else []
        if left:
            sys.exit(f"doc-hold: the owner left edit(s) {', '.join(map(str, left))} of {rid} undecided, and closing it as "
                     f"{word} would drop them. To keep them proposed, draft them again and hold with --replaces {rid}; "
                     "where they landed or are dropped, close it with --all")
    closable(r)
    if "proposition" in r:
        def change(p, doc, rec):
            closable(rec)
            doc.update(status=status, closed={"at": now, "decision": decision, "note": note})
            PR.settle(p, now, note)
            return {"answer": decision, "decision": decision, "note": note, "at": now, "file": doc.get("file", ""),
                    **({"by": by} if by else {})}
        fit = Refit(store, {**r, "status": status}) if status == "released" else None
        path, p, moved = store.amend(r["id"], change, f"proposition {r['id']}: {status}, {decision}" + about_trailer(r),
                                     fit and fit.run)
        print(path)
        for line in fit.lines if fit else []:
            print(line)
        if moved:
            print(f"Proposition {p['n']} is now {p['status']}")
        return
    r.update(status=status, updated=now, closed={"at": now, "decision": decision, "note": note})
    log = store.at(rid, ".decisions.jsonl")
    existing = store.file(log) or ""
    entry = {"answer": decision, "decision": decision, "note": note, "at": now, "file": r.get("file", ""),
             **({"by": by} if by else {})}
    next_log = existing + ("" if not existing or existing.endswith("\n") else "\n") + json.dumps(entry, ensure_ascii=False) + "\n"
    # Each matter covering the hold settles: released or dropped once no hold
    # it covers is held.
    statuses = {i: (json.loads(t).get("status") if t else None) for i, t in store.releases().items()}
    statuses[rid] = status
    settled = []
    for m in store.matters().values():
        if any(x.get("id") == rid for x in m.get("releases") or []):
            st = MT.settle(m, statuses.get)
            if st != m.get("status"):
                settled.append({**m, "status": st, "updated": now})
    written = store.write_many(
        {store.at(rid): json.dumps(r, indent=2, ensure_ascii=False) + "\n", log: next_log, **store.matter_files(settled)},
        f"doc hold {rid}: {status}, {decision}" + about_trailer(r),
    )
    print(written[0])
    for m in settled:
        print(f"Matter: {m['id']} is now {m['status']}")


def cmd_grant(argv, store_dir):
    """Record the owner's grant letting one delegate release or discard listed
    holds until it expires; `show` prints one, `revoke` ends one."""
    now = lambda: datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0)
    text = lambda g: json.dumps(g, indent=2, ensure_ascii=False) + "\n"
    if len(argv) > 2 and argv[2] in ("show", "revoke"):
        argv, by = UC.flag(argv, "--by")
        if len(argv) < 4 or (argv[2] == "revoke" and not by):
            sys.exit("doc-hold: grant show <grant-id> | grant revoke <grant-id> --by AGENT")
        store = HoldStore(store_dir)
        g = store.grant(argv[3])
        if g is None:
            sys.exit(f"doc-hold: no grant {argv[3]} on main")
        if argv[2] == "show":
            sys.stdout.write(text(g))
            return
        g["revoked"] = {"by": by, "at": now().isoformat()}
        print(store.write(store.grant_at(g["id"]), text(g), f"doc hold grant {g['id']}: revoked by {by}"))
        print(f"Grant {g['id']} revoked; apply refuses decisions made under it.")
        return
    argv, to = UC.flag(argv, "--to")
    argv, ids = UC.flag(argv, "--ids")
    argv, words = UC.flag(argv, "--words")
    argv, said = UC.flag(argv, "--said")
    argv, allow = UC.flag(argv, "--allow")
    argv, hours = UC.flag(argv, "--hours")
    if not (to and ids and (words or "").strip() and (said or "").strip()):
        sys.exit("doc-hold: grant --to AGENT --ids ID[,ID] --words TEXT --said WHERE_WHEN "
                 "[--allow released,discarded] [--hours N]")
    acts = [a.strip() for a in (allow or ",".join(GRANT_ACTIONS)).split(",") if a.strip()]
    if not acts or set(acts) - set(GRANT_ACTIONS):
        sys.exit(f"doc-hold: --allow takes {', '.join(GRANT_ACTIONS)}")
    try:
        span = float(hours) if hours else GRANT_HOURS
    except ValueError:
        sys.exit("doc-hold: --hours takes a number")
    store = HoldStore(store_dir)
    rids = list(dict.fromkeys(i.strip() for i in ids.split(",") if i.strip()))
    drafts = {}
    if store.converted:
        # A proposition's number lists each document it holds now, by draft.
        recs = []
        for rid in rids:
            hit = [r for r in store.named(rid) if r.get("status") == "held"]
            if not hit:
                store.release(rid)
                sys.exit(f"doc-hold: {rid} is not held; a grant lists held ones only")
            recs += hit
        rids = list(dict.fromkeys(r["id"] for r in recs))
        drafts = {r["id"]: r["proposition"]["draft"] for r in recs if "proposition" in r}
    for rid in rids:
        if store.release(rid).get("status") != "held":
            sys.exit(f"doc-hold: {rid} is not held; a grant lists held ones only")
    t = now()
    g = {"schema": GRANT_SCHEMA, "id": f"g-{t:%y%m%d}-{secrets.token_hex(3)}", "to": to, "holds": rids, **({"drafts": drafts} if drafts else {}), "allow": acts,
         "words": words.strip(), "said": said.strip(),
         "granted": t.isoformat(), "expires": (t + datetime.timedelta(hours=span)).isoformat()}
    print(store.write(store.grant_at(g["id"]), text(g), f"doc hold grant {g['id']}: {len(rids)} hold(s) to {to}"))
    print(f"Grant {g['id']}: {to} may {' or '.join(acts)} {len(rids)} hold(s) until {g['expires']}.")


def cmd_decide(argv, store_dir):
    """A delegate's decision on one hold under a grant, written to the hold's
    decisions log for `apply` to act on."""
    argv, gid = UC.flag(argv, "--grant")
    argv, by = UC.flag(argv, "--by")
    argv, note = UC.flag(argv, "--note")
    if len(argv) < 4 or not gid or not by:
        sys.exit("doc-hold: decide ID released|discarded --grant G --by AGENT [--note TEXT]")
    rid, decision, note = argv[2], argv[3], (note or "").strip()
    store = HoldStore(store_dir)
    r = store.release(rid)
    still_held(r, rid)
    at, rid = UC.stamp(), r.get("id") or rid
    line = {"answer": f"{decision} under grant {gid}", "decision": decision, "by": by, "grant": gid, "note": note, "at": at,
            "file": r.get("file", "")}

    def refuse(rec):
        bad = grant_problem(store.grant(gid), rid, by, decision, at, (rec.get("proposition") or {}).get("draft"))
        if bad:
            sys.exit(f"doc-hold: {bad}")
        if decision == "discarded" and not note:
            sys.exit("doc-hold: a discard under a grant needs --note, the reason")
    refuse(r)
    if "proposition" in r:
        def change(p, doc, rec):
            still_held(rec, rid)
            refuse(rec)
            return line
        print(store.amend(rid, change, f"proposition {rid}: {decision} by {by} under grant {gid}")[0])
        return
    rows = store.decisions(rid) + [line]
    print(store.write(store.at(rid, ".decisions.jsonl"), "".join(json.dumps(x, ensure_ascii=False) + "\n" for x in rows),
                      f"doc hold {rid}: {decision} by {by} under grant {gid}"))


def release_status(store):
    """status_of(rid) over every hold in the store, None for an unknown id."""
    st = {}
    for i, t in store.releases().items():
        try:
            st[i] = json.loads(t).get("status")
        except ValueError:
            st[i] = None
    return st.get


def cmd_matters(argv, store_dir):
    """The open matters, so a session joins one rather than starting a
    duplicate: id, documents and edits covered, title, why."""
    show_all = "--all" in argv
    as_json = "--json" in argv
    store = HoldStore(store_dir)
    rows = [m for m in store.matters().values() if show_all or m.get("status") == "open"]
    rows.sort(key=lambda m: m.get("updated", ""), reverse=True)
    if as_json:
        print(json.dumps(rows, indent=2, ensure_ascii=False))
        return
    if not rows:
        print("doc-hold: no open proposition; start one with hold --new-proposition TITLE --proposition-why WHY")
    status_of = release_status(store)
    for m in rows:
        live, gone = MT.counts(m, status_of)
        mark = (" drafted" if m.get("drafted") else "") + (" filed" if not m.get("releases") else "")
        tail = f"; {gone['edits']} edit(s) in {gone['docs']} closed hold(s)" if gone["docs"] else ""
        print(f"{m['id']} [{m.get('status')}{mark}, {live['docs']} doc(s), {live['edits']} edit(s){tail}] "
              f"{m.get('title')}\n    {m.get('why')}")


def cmd_closure(argv, store_dir):
    as_json = "--json" in argv
    argv = [a for a in argv if a != "--json"]
    if len(argv) < 4:
        sys.exit("doc-hold: closure ID_OR_DRAFT MATTER")
    store = None

    def other(oid):
        nonlocal store
        try:
            store = store or HoldStore(store_dir)
            return json.loads(store.read(f"{oid}.json") or "null")
        except (SystemExit, Exception):
            return None

    p = Path(argv[2])
    c = json.loads(p.read_text(encoding="utf-8")) if p.suffix == ".json" and p.exists() else other(argv[2])
    if c is None:
        sys.exit(f"doc-hold: no release {argv[2]} in store or file")
    try:
        res = UC.closure(c, store.matter_id(argv[3]) if store else argv[3], other)
    except ValueError as e:
        sys.exit(f"doc-hold: {e}")
    print(json.dumps(res, indent=2, ensure_ascii=False) if as_json else "\n".join(UC.closure_lines(res)))


def cmd_patch(argv, store_dir):
    if len(argv) < 3:
        sys.exit("doc-hold: patch ID")
    rows = HoldStore(store_dir).decisions(argv[2])
    last = rows[-1] if rows else {}
    if not last.get("patch"):
        sys.exit(f"doc-hold: latest decision for {argv[2]} carries no patch")
    sys.stdout.write(last["patch"] if last["patch"].endswith("\n") else last["patch"] + "\n")


side_text = PR.side_text


def word_counts(old, new):
    """Words removed and added between two texts. A word is a run of
    non-space characters; a replaced word counts once on each side."""
    import difflib
    a, b = side_text(old).split(), side_text(new).split()
    removed = added = 0
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op in ("delete", "replace"):
            removed += i2 - i1
        if op in ("insert", "replace"):
            added += j2 - j1
    return removed, added


def release_stats(r, doc_text=None):
    """Words removed, added and net for each edit of a release, with the
    matters each edit serves, and the document's length before and after
    when its text at the release's base is given."""
    covers = {}
    for m in r.get("matters") or []:
        for c in m.get("covers") or []:
            covers.setdefault(c.get("edit"), []).append(m.get("id"))
    rows = []
    if r.get("new"):
        n = len(str(r.get("content") or "").split())
        rows.append({"edit": 1, "matters": covers.get(1) or [m.get("id") for m in r.get("matters") or []],
                     "removed": 0, "added": n, "net": n, "from": "", "to": r.get("content") or ""})
    for k, e in enumerate(r.get("edits") or [], 1):
        rem, add = word_counts(e.get("from"), e.get("to"))
        rows.append({"edit": k, "matters": covers.get(k, []), "removed": rem, "added": add, "net": add - rem,
                     "from": side_text(e.get("from")), "to": side_text(e.get("to"))})
    out = {"id": r.get("id"), "file": r.get("file"), "edits": rows,
           "removed": sum(x["removed"] for x in rows), "added": sum(x["added"] for x in rows)}
    out["net"] = out["added"] - out["removed"]
    if r.get("new"):
        out["before"], out["after"] = 0, out["added"]
    elif doc_text is not None:
        out["before"] = len(doc_text.split())
        out["after"] = out["before"] + out["net"]
    return out


def stats_lines(st):
    def lead(x):
        import difflib
        a, b = x["from"].split(), x["to"].split()
        for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
            if op != "equal":
                words = " ".join(b[j1:j2] or a[i1:i2])
                if not b[j1:j2]:
                    words = "cut: " + words
                break
        else:
            words = ""
        words = words.replace("|", "\\|")
        return words[:56] + ("…" if len(words) > 56 else "")
    head = f"**`{st['id']}`**: `{st['file']}`"
    if "before" in st:
        pct = f", {st['net'] / st['before'] * 100:+.1f}%" if st["before"] else ""
        head += f" grows from {st['before']:,} to {st['after']:,} words ({st['net']:+}{pct})" if st["net"] >= 0 \
            else f" shrinks from {st['before']:,} to {st['after']:,} words ({st['net']:+}{pct})"
    out = [head, "", "| Edit | Proposition | Removed | Added | Net |", "| --- | --- | ---: | ---: | ---: |"]
    for x in st["edits"]:
        out.append(f"| E{x['edit']} {lead(x)} | {', '.join(x['matters']) or '-'} "
                   f"| {x['removed']} | {x['added']} | {x['net']:+} |")
    out.append(f"| **Total** | | **{st['removed']}** | **{st['added']}** | **{st['net']:+}** |")
    by = {}
    for x in st["edits"]:
        for m in x["matters"] or ["-"]:
            t = by.setdefault(m, [0, 0])
            t[0] += x["removed"]; t[1] += x["added"]
    if len(by) > 1:
        out.append("")
        out += [f"- {m}: {a[0]} removed, {a[1]} added, net {a[1] - a[0]:+}" for m, a in by.items()]
    return out


def cmd_stats(argv, store_dir):
    """Words removed, added and net per edit of a held release, the table
    a session shows the owner with each held change."""
    as_json = "--json" in argv
    argv = [a for a in argv if a != "--json"]
    argv, doc = UC.flag(argv, "--doc")
    if len(argv) < 3:
        sys.exit("doc-hold: stats ID_OR_DRAFT [--doc FILE] [--json]")
    p = Path(argv[2])
    if p.suffix == ".json" and p.exists():
        r = json.loads(p.read_text(encoding="utf-8"))
    else:
        r = json.loads(HoldStore(store_dir).read(f"{argv[2]}.json") or "null")
    if r is None:
        sys.exit(f"doc-hold: no release {argv[2]} in store or file")
    text = Path(doc).read_text(encoding="utf-8") if doc else None
    st = release_stats(r, text)
    if as_json:
        print(json.dumps({k: v for k, v in st.items()}, indent=2, ensure_ascii=False))
        return
    print("\n".join(stats_lines(st)))


HEADING = re.compile(r"^(#{1,6} .+|\*\*[^*\n]{2,60}\.\*\*)", re.M)


def find_checkout(slug, roots):
    """A local checkout whose origin is `slug`, searched one and two levels
    under each root; None when there is none."""
    name = slug.split("/")[-1]
    for root in roots:
        for d in (Path(root) / name, Path(root) / slug.split("/")[0] / name):
            if (d / ".git").exists():
                url = git(d, "remote", "get-url", "origin", check=False).stdout.decode().strip()
                if url.rstrip("/").removesuffix(".git").lower().endswith(slug.lower()):
                    return d
    return None


def unplaced(r, main_text, checkout=None):
    """What keeps the edits of `r` from being applied to its document as main
    has it, by the rule `apply` goes by, with the same refit from the
    document's history in `checkout`; [] where nothing does."""
    edits = r.get("edits") or []
    if UC.is_list(r):
        try:
            items = {x["id"]: x for x in json.loads(main_text).get("items") or [] if isinstance(x, dict) and x.get("id")}
        except (ValueError, AttributeError):
            return ["the list is not JSON"]
        differs = lambda e, side: UC.entry_base_errors({**r, "edits": [{**e, "from": e.get(side)}]}, items)
        return [x.replace("edits[0]", f"edits[{i}]") for i, e in enumerate(edits) if differs(e, "to") for x in differs(e, "from")]
    fit = lambda e: refit_from(e, past_texts(checkout, "origin/main", target_key(r)[2]), main_text) if checkout else None
    one = lambda ks: apply_edits_to_text(main_text, edits, None, ks, fit)[3]
    bad = {k: x for k in range(1, len(edits) + 1) if (x := one([k - 1]))}
    gone = [k for k, x in bad.items() if "missing" in x]
    return ([f"edits {', '.join(map(str, gone))} no longer match the text"] if gone else []) + [
        x for k, x in bad.items() if k not in gone] + ([x] if not bad and (x := one(None)) else [])


def release_findings(r, main_text, store_cover=None, checkout=None):
    """What a reviewer should know about a held release before reading it:
    its critic verdict, matter coverage, whether it still applies to main,
    and whether it removes headings or much of the document. `main_text` is
    the document on main, None when unread, or "" when absent; `checkout`
    holds its history."""
    out = []
    runs = (r.get("review") or {}).get("runs") or []
    v = runs[-1].get("verdict") if runs else None
    if not runs:
        out.append("critic: no run recorded")
    elif v != "pass":
        out.append(f"critic: the latest of {len(runs)} runs is {v}" + (" (with a note)" if runs[-1].get("note") else ""))
    edits = r.get("edits") or []
    covered = {c.get("edit") for m in r.get("matters") or [] for c in m.get("covers") or []}
    covered |= set(store_cover or ())
    if not r.get("matters") and not store_cover:
        out.append("matter: none named")
    elif edits and covered and not all(k in covered for k in range(1, len(edits) + 1)):
        out.append("matter: edits " + ", ".join(str(k) for k in range(1, len(edits) + 1) if k not in covered) + " under none")
    links, _ = private_link_change(r)
    if links:
        out.append("links: " + link_note(links))
    if main_text is None:
        out.append("main: no local checkout to compare")
    elif r.get("new"):
        if main_text:
            out.append("main: the new document already exists there")
    elif not main_text:
        out.append("main: the document is gone")
    else:
        out += ["main: " + x for x in unplaced(r, main_text, checkout)]
        if wording_on_main(r, main_text):
            out.append("main: the wording is already there")
    lost = []
    for e in edits:
        to = side_text(e.get("to"))
        lost += [h for h in HEADING.findall(side_text(e.get("from"))) if h not in to]
    if lost:
        out.append(f"scope: changes or removes {len(lost)} heading(s): " + "; ".join(h.strip()[:40] for h in lost[:6])
                   + (" …" if len(lost) > 6 else ""))
    st = release_stats(r, main_text if main_text and not r.get("new") else None)
    if st["net"] < 0 and (st["net"] <= -100 or ("before" in st and st["before"] and -st["net"] / st["before"] >= 0.15)):
        out.append(f"scope: removes {-st['net']} words net" + (f" of {st['before']}" if st.get("before") else ""))
    return out


def cmd_check(argv, store_dir):
    """Flag held releases a reviewer should look at first: a failing critic,
    an edit under no matter, text main no longer has, removed headings, a
    large net cut. Reads each document from a local checkout's origin/main."""
    as_json = "--json" in argv
    argv = [a for a in argv if a != "--json"]
    argv, repos = UC.flag(argv, "--repos")
    store = HoldStore(store_dir)
    ids = [r.get("id") or x for x in argv[2:] for r in store.named(x) or [{}]]
    roots = [repos] if repos else [Path(store.repo).resolve().parent, Path.cwd().parent]
    cover = {}
    for m in store.matters().values():
        for rel in m.get("releases") or []:
            got = cover.setdefault(rel.get("id"), set())
            got |= set(rel["edits"]) if "edits" in rel else {0}
    rows, cache = [], {}
    for rid, raw in sorted(store.releases("").items()):
        try:
            r = json.loads(raw)
        except ValueError:
            continue
        if (ids and rid not in ids) or (not ids and r.get("status") != "held"):
            continue
        main_text = main_text_of(r, roots, cache)
        sc = cover.get(rid)
        if sc and 0 in sc:
            sc = set(range(0, len(r.get("edits") or []) + 1))
        rows.append({"id": rid, "file": r.get("file"), "findings": release_findings(r, main_text, sc, cache.get((document(r) or [""])[0]))})
    if as_json:
        print(json.dumps(rows, indent=2, ensure_ascii=False))
        return
    flagged = [x for x in rows if x["findings"]]
    for x in flagged:
        print(f"{x['id']}  ({x['file']})")
        for f in x["findings"]:
            print(f"    {f}")
    print(f"{len(flagged)} of {len(rows)} held release(s) flagged")


def main_text_of(r, roots, cache):
    """The held document's text on main from a local checkout, fetched once and
    kept in `cache` by repository: None when no checkout is found or git could
    not read it, which is said on stderr, "" when the document is absent."""
    t = target_key(r)
    if not t:
        return None
    if t[0] not in cache:
        cache[t[0]] = d = find_checkout(t[0], roots)
        if d:
            fetch_main(d)
    d = cache[t[0]]
    try:
        return d and (UC.read_at(d, resolve_ref(str(d), "main"), t[2], git=git) or b"").decode("utf-8", "replace")
    except SystemExit as e:
        print(f"note: {t[0]}:{t[2]} was not read: {e}", file=sys.stderr)
        return None


def wording_on_main(r, main_text, ks=None):
    """Whether a hold's wording (edits `ks`, numbers from 1, else all) is
    already on main: each edit's `to` is there and its `from` is gone, or a
    new document's content is there."""
    if not main_text:
        return False
    norm = MT._norm
    if r.get("new"):
        c = norm(r.get("content"))
        return bool(c) and c in norm(main_text)
    edits = r.get("edits") or []
    pick = [edits[k - 1] for k in (ks or range(1, len(edits) + 1)) if 0 < k <= len(edits)]
    if not pick:
        return False
    text = norm(main_text)
    for e in pick:
        to, fr = norm(e.get("to")), norm(e.get("from"))
        if to and to not in text:
            return False
        if fr and fr not in to and fr in text:
            return False
    return True


def parse_stamp(v):
    from datetime import datetime, timezone
    try:
        d = datetime.fromisoformat(str(v).replace("Z", "+00:00"))
    except ValueError:
        return None
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def matter_findings(m, holds, main_of, days, now):
    """Why an open proposition may be orphaned: every hold it covers is decided,
    it has had no hold for `days` days, or its held wording is already on
    main. `holds` maps id to record; `main_of(r)`
    gives a record's document on main (None unread)."""
    out = []
    rels = m.get("releases") or []
    live = [x for x in rels if (holds.get(x["id"]) or {}).get("status") == "held"]
    if not live:
        stamps = [m.get("updated"), m.get("created")] + [
            ((holds.get(x["id"]) or {}).get("closed") or {}).get("at") for x in rels]
        since = max((d for d in map(parse_stamp, stamps) if d), default=None)
        age = (now - since).days if since else None
        sts = sorted({(holds.get(x["id"]) or {}).get("status") or "missing" for x in rels})
        what = "no hold" if not rels else "its hold(s) " + ", ".join(sts)
        # A matter whose holds are all decided should have settled: flagged
        # at any age. The grace of `days` is for a matter with no hold yet.
        if rels or age is None or age >= days:
            out.append(f"no live hold for {age if age is not None else '?'} day(s) ({what})")
    for x in live:
        r = holds[x["id"]]
        if wording_on_main(r, main_of(r), x.get("edits")):
            out.append(f"wording on main: {x['id']}" + (f" edit(s) {', '.join(map(str, x['edits']))}" if "edits" in x else ""))
    return out


def cmd_orphans(argv, store_dir):
    """Open matters that may be orphaned: every covered hold decided, no
    hold at all after --days N (default 7), or held wording already on main; and
    the drafts in doc-drafts/ last reviewed that long ago, or that main has
    overtaken. Reads each document from a local checkout's origin/main, as
    check does."""
    from datetime import datetime, timezone
    as_json = "--json" in argv
    argv = [a for a in argv if a != "--json"]
    argv, repos = UC.flag(argv, "--repos")
    argv, days = UC.flag(argv, "--days")
    days = int(days) if days is not None else 7
    store = HoldStore(store_dir)
    roots = [repos] if repos else [Path(store.repo).resolve().parent, Path.cwd().parent]
    holds = {}
    for i, t in store.releases().items():
        try:
            holds[i] = json.loads(t)
        except ValueError:
            pass
    cache = {}
    now = datetime.now(timezone.utc)
    rows = []
    for mid, m in sorted(store.matters().items()):
        if m.get("status") != "open":
            continue
        f = matter_findings(m, holds, lambda r: main_text_of(r, roots, cache), days, now)
        rows.append({"id": mid, "title": m.get("title"), "findings": f})
    # A draft the critic read and nobody held: no list shows it.
    drafts = []
    for name, text in sorted(folder_files(store.repo, store.drafts_path).items()):
        d = UC.parsed(text, f"{store.drafts_path}/{name}")
        run = ((d.get("review") or {}).get("runs") or [{}])[-1]
        since = parse_stamp(run.get("at"))
        age = (now - since).days if since else None
        main_text = main_text_of(d, roots, cache)
        f = [f"not held: last run {run.get('verdict', 'none')}, {'?' if age is None else age} day(s) ago"]
        if main_text and wording_on_main(d, main_text):
            f.append("its wording is on main")
        elif main_text:
            f += ["the document is there already"] if d.get("new") else unplaced(d, main_text, cache[target_key(d)[0]])
        if age is None or age >= days or len(f) > 1:
            drafts.append({"id": name[:-5], "draft": True, "title": d.get("summary") or "", "file": d.get("file"), "findings": f})
    if as_json:
        print(json.dumps(rows + drafts, indent=2, ensure_ascii=False))
        return
    flagged = [x for x in rows if x["findings"]]
    for x in flagged + drafts:
        print(f"{x['id']}  ({x['file'] if 'draft' in x else x['title']})")
        for f in x["findings"]:
            print(f"    {f}")
    print(f"{len(flagged)} of {len(rows)} open proposition(s) flagged" + (f"; {len(drafts)} draft(s) in {store.drafts_path}/ not held" if drafts else ""))


def cmd_matter(argv, store_dir):
    """matter assign HOLD (--matter ID[,ID] | --new-matter TITLE --matter-why WHY):
    put a held hold's edits under matters, as hold does.
    matter close ID released|dropped NOTE: set an open matter's status by
    hand, with the reason in its `note`."""
    sub = argv[2] if len(argv) > 2 else ""
    if sub in ("assign", "close", "file", "frame", "needs", "title", "role", "animals"):
        store = HoldStore(store_dir)
        if store.converted:
            return cmd_proposition(argv, store, sub)
        if sub in ("needs", "title", "role", "animals"):
            sys.exit(f"doc-hold: proposition {sub} works on propositions, and this store has none")
    if sub == "assign":
        argv, picked = UC.flag(argv, "--matter")
        argv, new_title = UC.flag(argv, "--new-matter")
        argv, new_why = UC.flag(argv, "--matter-why")
        if len(argv) < 4:
            sys.exit("doc-hold: proposition assign HOLD (--proposition ID | --new-proposition TITLE --proposition-why WHY)")
        store = HoldStore(store_dir)
        r = store.release(argv[3])
        if r.get("status") != "held":
            sys.exit(f"doc-hold: {argv[3]} is {r.get('status')}, not held")
        picked = [x.strip() for x in (picked or "").split(",") if x.strip()]
        now = UC.stamp()
        # The named matters cover every edit, beside any the hold names already.
        try:
            r2, touched = MT.assign({k: v for k, v in r.items() if k != "matters"}, store.matters(),
                                    picked, new_title, new_why, now)
        except ValueError as e:
            sys.exit(f"doc-hold: {e}")
        if "matters" in r2:
            added = {e["id"] for e in r2["matters"]}
            r2["matters"] = [e for e in r.get("matters") or [] if e.get("id") not in added] + r2["matters"]
        r2["updated"] = now
        errs = check(r2) + [f"matter {mid}: {x}" for mid, m in touched.items() for x in MT.errors(m)]
        if errs:
            sys.exit("doc-hold: " + "; ".join(errs))
        rid = r2["id"]
        files = {store.at(rid): json.dumps(r2, indent=2, ensure_ascii=False) + "\n", **store.matter_files(touched.values())}
        store.write_many(files, f"doc hold {rid}: matter " + ", ".join(sorted(touched)))
        for mid, m in touched.items():
            print(f"Matter: {mid} ({m['status']}): {m['title']}")
        return
    if sub == "close":
        if len(argv) < 6:
            sys.exit("doc-hold: proposition close ID released|dropped NOTE")
        mid, status, note = argv[3], argv[4], argv[5]
        if status not in ("released", "dropped"):
            sys.exit("doc-hold: a proposition closes as released or dropped")
        store = HoldStore(store_dir)
        m = store.matters().get(mid)
        if not m:
            sys.exit(f"doc-hold: no proposition {mid} in the store")
        if m.get("status") != "open":
            sys.exit(f"doc-hold: proposition {mid} is already {m.get('status')}")
        status_of = release_status(store)
        held = [x["id"] for x in m.get("releases") or [] if status_of(x["id"]) == "held"]
        if held:
            sys.exit(f"doc-hold: proposition {mid} still covers held {', '.join(held)}; close those holds instead")
        m = {**m, "status": status, "updated": UC.stamp(), "note": note.strip()}
        errs = MT.errors(m)
        if errs:
            sys.exit("doc-hold: " + "; ".join(errs))
        store.write_many(store.matter_files([m]), f"matter {mid}: {status}\n\n{note.strip()}")
        print(f"Matter: {mid} is now {status}")
        return
    if sub in ("file", "frame"):
        return cmd_matter_frame(argv, store_dir, sub)
    sys.exit("doc-hold: proposition assign|close|file|frame|needs|title|role|animals ...")


def cmd_proposition(argv, store, sub):
    """matter assign|close|file|frame|needs|title|role|animals on a converted store."""
    split = lambda t: [x.strip() for x in (t or "").split(",") if x.strip()]

    def opened(ref):
        """A copy of the open proposition `ref` names; exits where there is none."""
        k = store.matter_id(ref)
        p = PR.copy(store.state[0].get(int(k) if k.isdigit() else 0))
        if not p:
            sys.exit(f"doc-hold: no proposition {ref} in the store")
        if p["status"] != "open":
            sys.exit(f"doc-hold: proposition {p['n']} is already {p['status']}")
        return p
    if sub == "assign":
        argv, picked = UC.flag(argv, "--matter")
        argv, title = UC.flag(argv, "--new-matter")
        argv, why = UC.flag(argv, "--matter-why")
        picked = split(picked)
        if len(argv) < 4 or len(picked) + bool(title) != 1 or bool(title) != bool(why):
            sys.exit("doc-hold: proposition assign ID (--proposition N | --new-proposition TITLE --proposition-why WHY); a document belongs to one proposition")

        def build():
            now, ids = UC.stamp(), dict(store.state[1])
            r = store.release(argv[3])
            if "proposition" not in r or r.get("status") != "held":
                sys.exit(f"doc-hold: {argv[3]} is {r.get('status')}, not held" if "proposition" in r else f"doc-hold: {argv[3]} is in the old store")
            at, props = r["proposition"], PR.copy({str(n): p for n, p in store.state[0].items()})
            src = props[str(at["n"])]
            if title:
                n = PR.next_number(store.state[0], ids)
                role = src.get("role") or store.role_held()
                dst = PR.start(n, store.state[0].values(), now, title, why, **({"role": role} if role else {}))
            else:
                dst = props.get(store.matter_id(picked[0]))
                if not dst or dst["status"] != "open" or dst is src:
                    sys.exit(f"doc-hold: {picked[0]} is not another open proposition")
            clash = [i for i, d in enumerate(dst["documents"], 1) if d["status"] == "held" and target_key(d) == target_key(r)]
            if clash:
                sys.exit(f"doc-hold: proposition {dst['n']} already holds {r['file']} as {dst['n']}-{clash[0]}")
            # The entry moves with its wording and starts again at draft 1,
            # undecided: a decision was given under the other reason.
            was = src["documents"][at["document"] - 1]
            dst["documents"].append({**PR.copy(was), "draft": 1, "updated": now})
            to = f"{dst['n']}-{len(dst['documents'])}"
            was.update(status="closed", updated=now, closed={"at": now, "decision": "Moved", "note": f"moved to {to}"})
            for p in (src, dst):
                p["updated"] = now
            if r["session"] not in dst["sessions"]:
                dst["sessions"].append(r["session"])
            PR.settle(src, now, f"its last document moved to {to}")
            for old in [PR.draft_id(was), *(was.get("was") or [])]:
                have = ids.get(old)
                PR.point(ids, old, [dst["n"], *(x for x in (have if isinstance(have, list) else [have]) if x and x != src["n"])])
            return store.prop_files([src, dst], ids), f"proposition {r['id']}: moved to {to}", [src, dst]
        done = store.transact(build)
    elif sub == "close":
        if len(argv) < 6:
            sys.exit("doc-hold: proposition close ID released|dropped NOTE")
        mid, status, note = argv[3], argv[4], argv[5].strip()
        if status not in ("released", "dropped"):
            sys.exit("doc-hold: a proposition closes as released or dropped")

        def build():
            p = opened(mid)
            held = [r["id"] for r in PR.holds(p) if r["status"] == "held"]
            if held:
                sys.exit(f"doc-hold: proposition {p['n']} still holds {', '.join(held)}; close those instead")
            now = UC.stamp()
            p.update(status=status, updated=now, note=note, closed={"at": now, "decision": status, "note": note})
            return store.prop_files([p]), f"proposition {p['n']}: {status}\n\n{note}", [p]
        done = store.transact(build)
    elif sub in ("needs", "title"):
        if len(argv) != 5 or not argv[4].strip():
            sys.exit("doc-hold: proposition needs N NEED[,NEED]|none, each owner/repo#n or a proposition" if sub == "needs"
                     else "doc-hold: proposition title N TITLE")

        def build():
            p = opened(argv[3])
            p["updated"] = UC.stamp()
            if sub == "title":
                was, p["title"] = p["title"], argv[4].strip()
                return store.prop_files([p]), f"proposition {p['n']}: titled {p['title']}\n\nIt was: {was}", [p]
            needs = []
            for x in [] if argv[4].strip() == "none" else split(argv[4]):
                k = store.matter_id(x)
                if "#" not in x and (not k.isdigit() or int(k) not in store.state[0]):
                    sys.exit(f"doc-hold: {x} is neither a pull request, owner/repo#n, nor a proposition in the store")
                need = {"pull": x} if "#" in x else {"proposition": int(k)}
                if need not in needs:
                    needs.append(need)
            p.pop("needs", None)
            if needs:
                p["needs"] = needs
            what = ", ".join(str(v) for x in needs for v in x.values()) or "nothing"
            return store.prop_files([p]), f"proposition {p['n']}: needs {what}", [p]
        done = store.transact(build)
    elif sub == "role":
        if len(argv) != 5 or not split(argv[3]) or not argv[4].strip():
            sys.exit("doc-hold: proposition role N[,N] NAME|none")
        name = argv[4].strip()
        name = "" if name == "none" else store.role_named(name)

        def build():
            now, out = UC.stamp(), []
            for ref in split(argv[3]):
                p = opened(ref)
                p.pop("role", None)
                p.update({"updated": now, **({"role": name} if name else {})})
                out.append(p)
            return store.prop_files(out), f"proposition {', '.join(str(p['n']) for p in out)}: role {name or 'none'}", out
        done = store.transact(build)
    elif sub == "animals":
        def build():
            props, given = dict(store.state[0]), []
            for n, p in sorted(props.items()):
                if p["status"] == "open" and not p.get("animal"):
                    animal = PR.free_animal(props.values())
                    if not animal:
                        break
                    # After the number, where start() puts it.
                    props[n] = {"schema": p["schema"], "n": n, "animal": animal, **{k: v for k, v in p.items() if k not in ("schema", "n")}}
                    given.append(props[n])
            if not given:
                left = sum(p["status"] == "open" and not p.get("animal") for p in props.values())
                sys.exit(f"doc-hold: every animal is taken, and {left} open proposition(s) wait for one" if left else
                         "doc-hold: every open proposition has an animal")
            return store.prop_files(given), f"propositions: an animal for {len(given)} open one(s)", given
        done = store.transact(build)
        say_animals(done)
        return
    else:
        argv, jfile = UC.flag(argv, "--json")
        argv, title = UC.flag(argv, "--title")
        argv, why = UC.flag(argv, "--why")
        argv, note = UC.flag(argv, "--note")
        argv, ann = UC.flag(argv, "--annotation")
        argv, needs = UC.flag(argv, "--needs")
        argv, role = UC.flag(argv, "--role")
        argv, pairs = pairs_flag(argv)
        argv, fr = frame_flags(argv)
        if sub == "file":
            if not (title and why):
                sys.exit("doc-hold: proposition file --title TITLE --why WHY --condition TEXT --spot PASSAGE "
                         '--taken "PLACE: WHY" [--not-taken "PLACE: WHY"] [--note ID | --annotation ID]')
            if not MT.filed(fr):
                sys.exit("doc-hold: a filed proposition needs --condition, at least one --spot and at least one --taken or --not-taken")
            if note and not any(x.get("id") == note for x in store.notes()):
                sys.exit(f"doc-hold: no note {note} in the notes store")
            links = {k: v for k, v in (("note", note), ("annotation", ann)) if v}
            role = store.role_named(role) if role else store.role_held()

            def build():
                now, need = UC.stamp(), [store.matter_id(x) for x in split(needs)]
                missing = [x for x in need if not x.isdigit() or int(x) not in store.state[0]]
                if missing:
                    sys.exit(f"doc-hold: --needs names no proposition {', '.join(missing)}")
                n = PR.next_number(*store.state[:2])
                p = PR.start(n, store.state[0].values(), now, title, why, pairs=pairs, drafted=True, **fr, **({"role": role} if role else {}),
                             **({"links": links} if links else {}), **({"needs": [{"proposition": int(x)} for x in need]} if need else {}))
                return store.prop_files([p]), f"proposition {n}: filed", [p]
        else:
            if role:
                sys.exit("doc-hold: proposition frame takes no --role; proposition role N NAME sets it")
            if jfile:
                want = json.loads(Path(jfile).read_text(encoding="utf-8"))
            elif len(argv) > 3 and (fr or pairs):
                want = {argv[3]: {**fr, **({"pairs": pairs} if pairs else {})}}
            else:
                sys.exit('doc-hold: proposition frame ID --condition TEXT --spot PASSAGE --taken "PLACE: WHY" | proposition frame --json FILE')
            for mid, f in want.items():
                extra = set(f) - {"condition", "spot", "placements", "pairs"}
                if extra:
                    sys.exit(f"doc-hold: {mid}: frame sets condition, spot, placements and pairs only, not {', '.join(sorted(extra))}")

            def build():
                now, out = UC.stamp(), []
                for mid, f in want.items():
                    k = store.matter_id(mid)
                    if not k.isdigit() or int(k) not in store.state[0]:
                        sys.exit(f"doc-hold: no proposition {mid} in the store")
                    out.append({**PR.copy(store.state[0][int(k)]), **f, "updated": now})
                return store.prop_files(out), "propositions framed: " + ", ".join(str(p["n"]) for p in out), out
        done = store.transact(build)
    for p in done:
        print(f"Proposition {p['n']} ({p['status']}): {p['title']}")
    if sub == "file" or sub == "assign" and title:
        say_animals(done[-1:])


def frame_flags(argv):
    """The framing flags of proposition file and proposition frame: --condition TEXT,
    --spot PASSAGE (repeated), --taken "PLACE: WHY" and --not-taken
    "PLACE: WHY" (repeated, in the order considered). Returns (argv left,
    {field: value} for the flags given)."""
    out, rest, i = {}, [], 0
    while i < len(argv):
        a = argv[i]
        if a in ("--condition", "--spot", "--taken", "--not-taken") and i + 1 < len(argv):
            v = argv[i + 1].strip()
            if a == "--condition":
                out["condition"] = v
            elif a == "--spot":
                out.setdefault("spot", []).append(v)
            else:
                place, sep, why = v.partition(": ")
                if not sep:
                    sys.exit(f'doc-hold: {a} takes "PLACE: WHY", got {v!r}')
                out.setdefault("placements", []).append(
                    {"place": place.strip(), "taken": a == "--taken", "why": why.strip()})
            i += 2
            continue
        rest.append(a)
        i += 1
    return rest, out


def cmd_matter_frame(argv, store_dir, sub):
    """matter file --title T --why W FRAMING [--note ID | --annotation ID]
    [--needs ID[,ID]]: file a matter before any wording exists, with its
    condition, spot and placements, linked to the note or annotate/1 note
    it came from.
    matter frame ID FRAMING | matter frame --json FILE: add or replace the
    framing of existing matters; FILE maps matter id to {condition, spot,
    placements}, all written in one commit."""
    argv, jfile = UC.flag(argv, "--json")
    argv, title = UC.flag(argv, "--title")
    argv, why = UC.flag(argv, "--why")
    argv, note = UC.flag(argv, "--note")
    argv, ann = UC.flag(argv, "--annotation")
    argv, needs = UC.flag(argv, "--needs")
    argv, fr = frame_flags(argv)
    store = HoldStore(store_dir)
    ms = store.matters()
    now = UC.stamp()
    if sub == "file":
        if not (title and why):
            sys.exit("doc-hold: proposition file --title TITLE --why WHY --condition TEXT --spot PASSAGE "
                     '--taken "PLACE: WHY" [--not-taken "PLACE: WHY"] [--note ID | --annotation ID]')
        links = {}
        if note:
            if not any(n.get("id") == note for n in store.notes()):
                sys.exit(f"doc-hold: no note {note} in the notes store")
            links["note"] = note
        if ann:
            links["annotation"] = ann
        m = {"schema": MT.SCHEMA, "id": MT.mint(title), "title": title.strip(), "why": why.strip(), "status": "open",
             "created": now, "updated": now, "drafted": True, "releases": [], "sessions": [], **fr}
        if links:
            m["links"] = links
        if needs:
            m["needs"] = [x.strip() for x in needs.split(",") if x.strip()]
            missing = [x for x in m["needs"] if x not in ms]
            if missing:
                sys.exit(f"doc-hold: --needs names no proposition {', '.join(missing)}")
        if not MT.filed(m):
            sys.exit("doc-hold: a filed proposition needs --condition, at least one --spot and at least one --taken or --not-taken")
        changed = [m]
        msg = f"matter {m['id']}: filed"
    else:
        if jfile:
            want = json.loads(Path(jfile).read_text(encoding="utf-8"))
        elif len(argv) > 3 and fr:
            want = {argv[3]: fr}
        else:
            sys.exit('doc-hold: proposition frame ID --condition TEXT --spot PASSAGE --taken "PLACE: WHY" | proposition frame --json FILE')
        changed = []
        for mid, f in want.items():
            if mid not in ms:
                sys.exit(f"doc-hold: no proposition {mid} in the store")
            extra = set(f) - {"condition", "spot", "placements"}
            if extra:
                sys.exit(f"doc-hold: {mid}: frame sets condition, spot and placements only, not {', '.join(sorted(extra))}")
            changed.append({**ms[mid], **f, "updated": now})
        msg = f"propositions framed: {len(changed)}" if len(changed) > 1 else f"matter {changed[0]['id']}: framed"
    errs = [f"matter {m['id']}: {x}" for m in changed for x in MT.errors(m)]
    if errs:
        sys.exit("doc-hold: " + "; ".join(errs))
    store.write_many(store.matter_files(changed), msg)
    for m in changed:
        print(f"Matter: {m['id']} ({m['status']}): {m['title']}")


# The commands and flags by the record's present name, and the names the code
# keeps from before 2026-12-24, when a proposition was called a matter. Both work.
COMMAND_NAMES = {"proposition": "matter", "propositions": "matters"}
FLAG_NAMES = {"--proposition": "--matter", "--new-proposition": "--new-matter", "--proposition-why": "--matter-why"}


def current_names(argv):
    return [COMMAND_NAMES.get(a, a) if i == 1 else FLAG_NAMES.get(a, a) for i, a in enumerate(argv)]


# Each command with its flags, by their present names.
COMMANDS = {
    "draft": "--session --slug --summary --why --about --base --branch --pr --new", "pull": "", "why": "",
    "review": "--spans --local --answers --kept --note --base",
    "hold": "--proposition --new-proposition --proposition-why --replaces --about --role --pairs",
    "propositions": "--all --json", "list": "--repo --path --session --all --json", "decisions": "",
    "apply": "--repo-dir --proposition --owner-words --said --all-edits", "close": "--by --all", "refit": "",
    "grant": "--to --ids --words --said --allow --hours --by", "decide": "--grant --by --note", "closure": "--json",
    "patch": "", "stats": "--doc --json", "check": "--repos --json", "orphans": "--days --repos --json",
    "proposition": "--proposition --new-proposition --proposition-why --condition --spot --taken --not-taken --note "
                   "--annotation --needs --role --pairs --json --title --why",
}


def main(argv):
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", newline="\n")
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8")
    argv, store_dir = UC.flag(argv, "--store")
    old = {v: k for k, v in {**COMMAND_NAMES, **FLAG_NAMES}.items()}
    now = [old.get(a, a) for a in argv[:2]] + [old.get(a, a) if a.startswith("--") else a for a in argv[2:]]
    if len(now) < 2 or now[1] not in COMMANDS:
        sys.exit(__doc__)
    UC.known_words(now, "", COMMANDS[now[1]], "doc-hold")
    argv = current_names(argv)
    cmd = argv[1]
    if cmd == "draft":
        return cmd_draft(argv)
    if cmd == "review":
        return cmd_review(argv, store_dir)
    if cmd == "pull":
        return cmd_pull(argv, store_dir)
    if cmd == "grant":
        return cmd_grant(argv, store_dir)
    if cmd == "decide":
        return cmd_decide(argv, store_dir)
    if cmd == "why":
        return cmd_why(argv, store_dir)
    if cmd == "hold":
        return cmd_hold(argv, store_dir)
    if cmd == "list":
        return cmd_list(argv, store_dir)
    if cmd == "decisions":
        return cmd_decisions(argv, store_dir)
    if cmd == "apply":
        return cmd_apply(argv, store_dir)
    if cmd == "close":
        return cmd_close(argv, store_dir)
    if cmd == "refit":
        return cmd_refit(argv, store_dir)
    if cmd == "closure":
        return cmd_closure(argv, store_dir)
    if cmd == "patch":
        return cmd_patch(argv, store_dir)
    if cmd == "matters":
        return cmd_matters(argv, store_dir)
    if cmd == "stats":
        return cmd_stats(argv, store_dir)
    if cmd == "check":
        return cmd_check(argv, store_dir)
    if cmd == "orphans":
        return cmd_orphans(argv, store_dir)
    if cmd == "matter":
        return cmd_matter(argv, store_dir)


if __name__ == "__main__":
    main(sys.argv)
