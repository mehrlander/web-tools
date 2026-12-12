#!/usr/bin/env python3
"""doc-route.py: where and how to edit one documentation file, asked before
the edit and again at every gate, so that each gate gives the same answer.

    doc-route.py PATH [--branch B] [--json]   the route for PATH; exit 0 when the
                                               current branch (or B) is right, 1 when not
    doc-route.py --hook                        PreToolUse on Edit|Write|MultiEdit (stdin payload)
    doc-route.py --ci BASE HEAD --branch B     each documentation file BASE...HEAD changes,
                                               for a pull request whose head is B
    doc-route.py --pushed BEFORE AFTER         a push to the default branch: documents changed
                                               outside a pull request without approval (report only)
    doc-route.py --fetch                       fetch staging refs and the user-call store
                                               in the background (the one networked mode)

WHAT IT PRINTS for PATH, inside the checkout that holds it:
  - whether PATH is documentation, by governing-docs.py beside this file (the
    one test; this script adds none of its own);
  - the program whose `watches` list in a .web-tools.json (this checkout's or
    one beside it, skills/programs/watches.py) names it, with that program's
    reviewers;
  - the branch to edit it on: the staging branch that already holds it, else its
    folder's branch, FOLDER_PREFIX plus the folder with "/" written as ".";
  - the steps in force, each linking the rule that owns it (STEPS).

WHERE "HOLDS" COMES FROM. A branch holds PATH when an open documentation user
call names PATH on it (the call's `file`, owner/repo@branch:path), or when a
staging ref, refs/remotes/origin/docs/*, changes PATH against the default
branch and that branch has an open pull request. Both are read from local git
objects: the store from its checkout's origin/main, the refs from their merge
base. A missing store, a missing ref, or a ref with no merge base (a shallow
clone) is skipped, never guessed, and the verdict line then says that holders
may be unseen, so a check that passes without them says it passed blind. The
pull request state is the one network read, `gh api` once per staging branch
per run (GH_TOKEN in CI); when it cannot be read, the branch still holds PATH
and the output says so, so a failed read never widens what can be edited.

VERDICTS, and the exit status each gives:
  not-doc    0  not documentation
  ok         0  the branch holds PATH, or is PATH's folder branch
  new        1  PATH is not on the default branch and no other branch holds it; add
                it on its folder branch
  unstaged   1  no branch holds PATH; stage it on its folder branch
  main       1  the branch is the default branch, or HEAD is detached
  elsewhere  1  another branch holds PATH
  double     1  more than one other branch holds PATH, or this branch and another

A branch name that a folder branch would collide with as a ref (a folder
`programs` beside an existing docs/programs/...) is why the folder is
flattened rather than nested.
"""
import hashlib
import importlib.util
import io
import json
import os
import re
import shutil
import subprocess
import urllib.parse
import sys
import tarfile
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import pr_cache  # noqa: E402
FOLDER_PREFIX = "docs/"
STAGING_PREFIXES = (FOLDER_PREFIX,)
STAGING_REFS = tuple("refs/remotes/origin/" + p for p in STAGING_PREFIXES)
ESCAPE = "Doc-branch-approved"
FETCH_EVERY = 6 * 3600
RULES = "https://github.com/mehrlander/web-tools/blob/main/"
REVIEW = RULES + "skills/documentation/SKILL.md#review"

# The steps in force. Each line names the rule that owns it; this script states
# no rule of its own beyond where to edit. {craft} is the documentation skill,
# plus skill-prefs for a SKILL.md.
STEPS = [
    ("Edit it only with the owner's specific permission for this file; adjacent work does not imply it. "
     "If nobody asked for this edit, say so and offer to revert.", "skills/peeves/peeves.csv (P30)"),
    ("Follow {craft} for the wording.", "skills/documentation/SKILL.md"),
    ("Before offering it, run portable:peeves-critic to PASS and hold it in doc-releases/ with doc-release.py.",
     "skills/documentation/SKILL.md#review"),
    ("Merge only after the owner approves the wording; a commit on the default branch needs "
     "Approved: <id> or Doc-change-approved: \"<their words>\" -> <path>.", "skills/hooks/commit-consent.py"),
]


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def git(root, *args):
    r = subprocess.run(["git", "-C", root, *args], capture_output=True, text=True)
    return r.stdout if r.returncode == 0 else None


def folder_branch(rel):
    folder = os.path.dirname(rel)
    flat = ".".join(part.lstrip(".") for part in folder.split("/")) if folder else "root"
    return FOLDER_PREFIX + flat


def call_file(c):
    """(repo, branch, path) from a call's or release's `file`, owner/repo[@branch]:path, or None."""
    f = re.match(r"([\w.-]+/[\w.-]+)(?:@([^:]+))?:([^#]+)", str(c.get("file", "")))
    return (f.group(1), f.group(2) or "", f.group(3)) if f else None


def store_releases(where):
    """Every doc-release/1 record in web-tools-private doc-releases/, read from
    origin/main without touching the working tree. None if no store checkout found."""
    try:
        dr = load("doc_release", os.path.join(os.path.dirname(HERE), "documentation", "doc-release.py"))
        old = os.getcwd()
        os.chdir(where)
        try:
            repo, path = dr.ReleaseStore.find(None)
        finally:
            os.chdir(old)
        r = subprocess.run(["git", "-c", "gc.auto=0", "-C", repo, "archive", "--format=tar", "origin/main", path + "/"],
                           capture_output=True)
        if r.returncode:
            # Store checkout exists even before its first doc-releases/ commit.
            if git(repo, "rev-parse", "-q", "--verify", "origin/main^{commit}"):
                return []
            raise OSError("no origin/main in the store checkout")
    except (SystemExit, Exception):
        return None
    rels, decs = {}, {}
    with tarfile.open(fileobj=io.BytesIO(r.stdout)) as tf:
        for m in tf.getmembers():
            if not (m.isfile() and m.name.count("/") == path.count("/") + 1):
                continue
            name = os.path.basename(m.name)
            try:
                body = tf.extractfile(m).read().decode("utf-8", "replace")
                if name.endswith(".decisions.jsonl"):
                    lines = [json.loads(l) for l in body.splitlines() if l.strip()]
                    if lines:
                        decs[name[:-len(".decisions.jsonl")]] = lines[-1]
                elif name.endswith(".json"):
                    obj = json.loads(body)
                    if isinstance(obj, dict):
                        rels[obj.get("id") or name[:-5]] = obj
            except ValueError:
                continue
    for rid, d in decs.items():
        if rid in rels and isinstance(d, dict):
            rels[rid]["_decision"] = d
    return list(rels.values())


def store_calls(where):
    """Every documentation call in the user-call store, read from its checkout's
    origin/main, the store found as user-call.py finds it from the checkout at
    `where`; each call carries "_answer", its latest answer line, when it has
    one. None when no store checkout is found."""
    try:
        uc = load("user_call", os.path.join(os.path.dirname(HERE), "user-calls", "user-call.py"))
        old = os.getcwd()
        os.chdir(where)
        try:
            repo, path = uc.Store.find(None)    # find, not Store(): its __init__ fetches
        finally:
            os.chdir(old)
        r = subprocess.run(["git", "-c", "gc.auto=0", "-C", repo, "archive", "--format=tar", "origin/main", path + "/"],
                           capture_output=True)
        if r.returncode:
            raise OSError("no origin/main in the store checkout")
    except (SystemExit, Exception):
        return None
    calls, answers = {}, {}
    with tarfile.open(fileobj=io.BytesIO(r.stdout)) as tf:
        for m in tf.getmembers():
            if not (m.isfile() and m.name.count("/") == path.count("/") + 1):
                continue
            name = os.path.basename(m.name)
            try:
                body = tf.extractfile(m).read().decode("utf-8", "replace")
                if name.endswith(".answers.jsonl"):
                    lines = [json.loads(l) for l in body.splitlines() if l.strip()]
                    if lines:
                        answers[name[:-len(".answers.jsonl")]] = lines[-1]
                elif name.endswith(".json"):
                    c = json.loads(body)
                    if isinstance(c, dict) and c.get("kind") == "documentation":
                        calls[c.get("id") or name[:-5]] = c
            except ValueError:
                continue
    for cid, a in answers.items():
        if cid in calls and isinstance(a, dict):
            calls[cid]["_answer"] = a
    return list(calls.values())


class Checkout:
    """What one checkout says about every path, read once."""

    def __init__(self, root):
        self.root = root
        self.notes = []
        self.blind = []     # what was not read, so holders may be unseen
        self.in_ci = False  # CI never reads the private store, by design
        url = (git(root, "remote", "get-url", "origin") or "").strip().replace("\\", "/")
        m = re.search(r"([\w.-]+)/([\w.-]+?)(?:\.git)?/?$", url)
        self.repo = f"{m.group(1)}/{m.group(2)}" if m else ""
        self.default = next((b for b in ("main", "master") if git(root, "rev-parse", "-q", "--verify",
                                                                     f"refs/remotes/origin/{b}")), None)
        self.base = f"origin/{self.default}" if self.default else next(
            (b for b in ("main", "master") if git(root, "rev-parse", "-q", "--verify", f"refs/heads/{b}")), None)
        self._calls = self._releases = self._refs = self._manifest = None
        self._prs, self._unread_prs = {}, {}
        self.cache = {}

    def branch(self):
        return (git(self.root, "symbolic-ref", "--short", "-q", "HEAD") or "").strip() or None

    def on_default(self, rel):
        return bool(self.base) and git(self.root, "cat-file", "-e", f"{self.base}:{rel}") is not None

    def manifest(self):
        if self._manifest is None:
            try:
                with open(os.path.join(self.root, ".web-tools.json"), encoding="utf-8") as fh:
                    self._manifest = json.load(fh)
            except (OSError, ValueError):
                self._manifest = {}
            if not isinstance(self._manifest, dict):
                self._manifest = {}
        return self._manifest

    def calls(self):
        """{path: {branch: [call ids]}} for this repo's open branch-based calls and releases."""
        if self._calls is not None:
            return self._calls
        self._calls = {}
        if not self.repo:
            return self._calls
        found_calls = store_calls(self.root)
        found_rels = store_releases(self.root)
        self._releases = {}
        if found_calls is None and found_rels is None:
            if self.in_ci:
                self.blind.append("open user calls are not read in CI")
            else:
                self.notes.append("No user-call store checkout was found, so open calls were not read.")
                self.blind.append("open user calls were not read")
            return self._calls
        for c in found_calls or []:
            if c.get("status") != "open":
                continue
            f = call_file(c)
            if f and f[0] == self.repo and f[1]:
                self._calls.setdefault(f[2], {}).setdefault(f[1], []).append(c.get("id", "?"))
        for rel_obj in found_rels or []:
            if rel_obj.get("status") != "held":
                continue
            f = call_file(rel_obj)
            if f and f[0] == self.repo:
                if f[1]:
                    self._calls.setdefault(f[2], {}).setdefault(f[1], []).append(f"doc release {rel_obj.get('id', '?')}")
                else:
                    self._releases.setdefault(f[2], []).append(rel_obj)
        return self._calls

    def held_releases(self, rel):
        """Branch-free doc-release/1 entries holding `rel`."""
        self.calls()
        return list((self._releases or {}).get(rel, []))

    def refs(self):
        """{path: [staging branch]} from each staging ref's diff against its merge base."""
        if self._refs is not None:
            return self._refs
        self._refs, unread = {}, []
        names = (git(self.root, "for-each-ref", "--format=%(refname)",
                     *(r + g for r in STAGING_REFS for g in ("*", "/**"))) or "").split()
        try:
            with open(os.path.join(self.root, (git(self.root, "rev-parse", "--git-path", "shallow") or "").strip())) as fh:
                grafts = set(fh.read().split())
        except OSError:
            grafts = set()
        for ref in dict.fromkeys(names):
            base = (git(self.root, "merge-base", self.base, ref) or "").strip() if self.base else ""
            # A merge base at a shallow clone's graft point stands in for an
            # older one, so its diff would carry the default branch's changes.
            out = git(self.root, "diff", "--name-only", base, ref) if base and base not in grafts else None
            if out is None:
                unread.append(ref)
                continue
            for p in out.split():
                self._refs.setdefault(p, []).append(ref[len("refs/remotes/origin/"):])
        if unread:
            self.blind.append(f"{len(unread)} staging ref(s) have no merge base here")
            self.notes.append(f"{len(unread)} staging ref(s) have no merge base here (a shallow clone), so only "
                              "user calls show what they hold; doc-route.py --fetch deepens the clone.")
        return self._refs

    def open_pr(self, branch):
        """True when `branch` has an open pull request in this repo, False when
        it has none (closed, merged or never opened), None when `gh api` cannot
        say. Asked once per branch per run."""
        if branch in self._prs:
            return self._prs[branch]
        cached = pr_cache.get(self.repo, branch) if self.repo else None
        if cached is not None:
            self._prs[branch] = cached["open"]
            return cached["open"]
        owner = self.repo.split("/")[0]
        q = (f"repos/{self.repo}/pulls?state=open&per_page=1&head="
             + urllib.parse.quote(f"{owner}:{branch}", safe=""))
        state, why = None, None
        gh_bin = shutil.which("gh")
        if not self.repo:
            why = "no GitHub origin"
        elif not gh_bin:
            why = "no gh"
        else:
            try:
                r = subprocess.run([gh_bin, "api", q], capture_output=True, text=True, timeout=15)
                found = json.loads(r.stdout) if r.returncode == 0 else None
                if isinstance(found, list):
                    state = bool(found)
                    num = found[0].get("number") if found and isinstance(found[0], dict) else None
                    pr_cache.put(self.repo, branch, is_open=state, number=num)
                else:
                    why = (r.stderr.strip().splitlines() or ["gh api failed"])[-1]
            except (OSError, ValueError, subprocess.TimeoutExpired) as e:
                why = type(e).__name__
        self._prs[branch] = state
        if state is None:
            self._unread_prs[branch] = why
            self.notes.append(f"The pull request state of {branch} could not be read ({why}), "
                              "so it still counts as holding what its staging ref changes.")
        return state

    def inherited(self, rel, b, head):
        """True when staging branch `b` carries `rel` as it stood at its merge
        base with `head`: a branch stacked on the one being checked holds that
        branch's own edits, not edits of its own."""
        if not head:
            return False
        ref = f"refs/remotes/origin/{b}"
        mb = (git(self.root, "merge-base", head, ref) or "").strip()
        if not mb:
            return False
        at = lambda r: (git(self.root, "rev-parse", "-q", "--verify", f"{r}:{rel}") or "").strip()
        return at(mb) == at(ref) != ""

    def holders(self, rel, head=None, branch=None):
        out = {b: [f"user call {i}" for i in ids] for b, ids in self.calls().get(rel, {}).items()}
        for b in self.refs().get(rel, []):
            if b != branch and self.inherited(rel, b, head):
                continue
            state = self.open_pr(b)
            if state is not False:
                out.setdefault(b, []).append("staging ref, open pull request" if state
                                             else "staging ref, pull request state unread")
        return out

    def program(self, rel):
        """The program whose `watches` list covers `rel` most closely, among the
        declarations in this checkout and the checkouts beside it
        (skills/programs/watches.py), or None."""
        w = self.cache.get("watches")
        if w is None:
            mod = load("watches", os.path.join(HERE, "..", "programs", "watches.py"))
            me = mod.slug(self.root)
            w = self.cache["watches"] = (mod, me, [(p, mod.watched(p, s)) for s, _, p in mod.declarations(self.root)
                                                   if p.get("status") != "proposed"])
        mod, me, decls = w
        best = None
        for p, pairs in decls:
            hit = mod.match(pairs, me, rel)
            if hit is not None and (best is None or len(hit) > len(best[0])):
                best = (hit, p)
        return best[1] if best else None


def route(co, rel, branch=None, staged=False):
    """The route for `rel` in Checkout `co`, on `branch` (default: the checkout's)."""
    rel = rel.replace("\\", "/")
    gd = co.cache.setdefault("engine", None) or load("governing_docs", os.path.join(HERE, "governing-docs.py"))
    co.cache["engine"] = gd
    basis = gd.documentation(co.root, rel, co.cache.setdefault("gd", {}), staged=staged)
    r = {"path": rel, "documentation": basis, "notes": []}
    if not basis:
        r.update(verdict="not-doc", exit=0)
        return r
    branch = branch or co.branch()
    head = getattr(co, "head", None) or ("HEAD" if branch and branch == co.branch() else None)
    holders = co.holders(rel, head, branch=branch)
    held_rels = co.held_releases(rel)
    here = folder_branch(rel)
    others = sorted(b for b in holders if b != branch)
    r.update(branch=branch, holders=holders, held_releases=held_rels, folder_branch=here, program=co.program(rel),
             notes=list(co.notes), blind=list(co.blind))
    if branch is None or branch == co.default or branch in ("main", "master"):
        verdict, target = "main", (others[0] if len(others) == 1 else "doc-releases")
    elif len(others) > 1 or (others and branch in holders):
        verdict, target = "double", None
    elif others:
        verdict, target = "elsewhere", others[0]
    elif branch in holders:
        verdict, target = "ok", branch
    else:
        verdict, target = "hold-in-store", "doc-releases"
    r.update(verdict=verdict, target=target, exit=1 if verdict in ("main", "elsewhere", "double", "hold-in-store") else 0)
    return r


def where_line(r):
    v, t, b = r["verdict"], r.get("target"), r.get("branch") or "a detached HEAD"
    held = ", ".join(sorted(r["holders"]))
    return {
        "ok": f"Edit it here, on {b}." + (" (Note: docs/ holding branches are retired; prefer doc-releases/ for new edits.)" if str(b).startswith(FOLDER_PREFIX) else ""),
        "hold-in-store": f"Hold documentation changes in doc-releases/ with skills/documentation/doc-release.py instead of staging on {b}; revert the branch copy after holding (or cite Doc-branch-approved if coupled to code).",
        "main": f"Do not edit it unapproved on {b}. Hold changes in doc-releases/ (doc-release.py) or cite Doc-change-approved once approved.",
        "elsewhere": f"{t} already holds it. Edit it there, not on {b}; edits accumulate on that branch until it merges.",
        "double": f"More than one branch holds it ({held}). Add no edit until the owner names the one to keep.",
    }[v] + (f" ({REVIEW})" if v in ("hold-in-store", "main", "elsewhere", "double") else "") + (
        f" Holders may be unseen ({'; '.join(r['blind'])}), so this verdict was reached blind."
        if r.get("blind") else "")


def text(r, me=None):
    rel = r["path"]
    if r["verdict"] == "not-doc":
        return f"{rel} is not documentation (governing-docs.py)."
    lines = [f"{rel} is documentation ({r['documentation']})."]
    p = r.get("program")
    if p:
        who = ", ".join(p.get("reviewers") or []) or "none declared"
        lines.append(f"Watched by the {p.get('label') or p.get('name')} program; reviewers: {who}.")
    else:
        lines.append("No program watches it.")
    lines.append(where_line(r))
    for b, why in sorted(r["holders"].items()):
        lines.append(f"  held on {b}: {', '.join(why)}")
    for hr in r.get("held_releases") or []:
        lines.append(f"  held in doc-releases/{hr.get('id', '?')}: {hr.get('summary') or hr.get('brief') or ''} (use --replaces {hr.get('id', '?')})")
    craft = "documentation and skill-prefs" if os.path.basename(rel) == "SKILL.md" else "documentation"
    for i, (step, owner) in enumerate(STEPS, 1):
        lines.append(f"{i}. {step.format(craft=craft)} [{RULES}{owner.split(' ')[0]}]"
                     + (f" {owner.split(' ', 1)[1]}" if " " in owner else ""))
    if r["exit"]:
        lines.append(f"A commit of it here needs {ESCAPE}: \"<the owner's words>\" -> {rel}.")
    lines += r["notes"]
    if me:
        lines.append(f"Re-run: python3 {me} {rel}")
    return "\n".join(lines)


def checkout_of(path):
    d = path if os.path.isdir(path) else os.path.dirname(os.path.abspath(path)) or "."
    while not os.path.isdir(d):
        d = os.path.dirname(d)
    root = (git(d, "rev-parse", "--show-toplevel") or "").strip()
    return root, (os.path.relpath(os.path.abspath(path), root).replace("\\", "/") if root else path.replace("\\", "/"))


def hook():
    """PreToolUse: the first edit of a document in a session is held back once,
    with the route as the reason, so the guidance arrives before the edit lands
    (PreToolUse context otherwise arrives with the tool's result). Later edits
    pass, with the route again when the branch is wrong. The mark that says a
    document was seen lives in the temp folder, so a cloud session resumed on a
    new container is held back once more per document. An edit made through
    Bash (sed, a heredoc) never reaches this hook; the commit gate, which asks
    the same route, is the backstop for those."""
    try:
        data = json.load(sys.stdin)
        path = (data.get("tool_input") or {}).get("file_path") or ""
        if not path.endswith((".md", ".json")):
            return 0
        root, rel = checkout_of(path)
        if not root:
            return 0
        r = route(Checkout(root), rel)
    except Exception:
        return 0     # the router failing must never block an edit
    if r["verdict"] == "not-doc":
        return 0
    session = str(data.get("session_id") or "nosession").replace(os.sep, "_")
    key = hashlib.sha1(f"{root}\0{rel}".encode()).hexdigest()[:16]
    mark = os.path.join(tempfile.gettempdir(), "doc-route", f"{session}-{key}")
    msg = text(r, me=os.path.abspath(__file__))
    if not os.path.exists(mark):
        os.makedirs(os.path.dirname(mark), exist_ok=True)
        open(mark, "w").close()
        out = {"permissionDecision": "deny",
               "permissionDecisionReason": "Not a refusal: doc-route held this edit once to show its route. "
                                           "Read the route, then retry the edit unchanged; the retry passes.\n" + msg}
    elif r["exit"]:
        out = {"additionalContext": msg}
    else:
        return 0
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", **out}}))
    return 0


def trailers(msgs, key):
    return [m.group(1).strip() for m in re.finditer(rf"^{key}:\s*(.+)$", msgs, re.M)]


def ci(base, head, branch):
    """Each documentation file the pull request changes: fail on a wrong branch
    without the escape trailer; report a modified document with no approval
    trailer, which may still be approved by a user call CI cannot read."""
    co = Checkout(".")
    co.root = (git(".", "rev-parse", "--show-toplevel") or ".").strip()
    co.in_ci = True
    co.head = head
    rows = [l.split("\t") for l in (git(co.root, "diff", "--name-status", "--find-renames", f"{base}...{head}")
                                    or "").splitlines()]
    msgs = git(co.root, "log", "--format=%B", f"{base}..{head}") or ""
    escaped = {p.strip() for t in trailers(msgs, ESCAPE) if "->" in t
               for p in re.split(r"[;,]", t.rsplit("->", 1)[1]) if p.strip()}
    approved = {p.strip() for t in trailers(msgs, "Doc-change-approved") if "->" in t
                for p in re.split(r"[;,]", t.rsplit("->", 1)[1]) if p.strip()}
    cited = bool(trailers(msgs, "Approved"))
    failed = 0
    for row in rows:
        if len(row) < 2 or row[0].startswith("D"):
            continue
        rel = row[-1]
        r = route(co, rel, branch=branch)
        if r["verdict"] == "not-doc":
            continue
        print(text(r) + "\n")
        ok_release = r["verdict"] == "hold-in-store" and (rel in approved or cited)
        if r["exit"] and rel not in escaped and not ok_release:
            print(f"::error file={rel}::{where_line(r)}")
            failed = 1
        if row[0].startswith("M") and rel not in approved and not cited:
            print(f"::notice file={rel}::No approval trailer in this pull request's commits. An answered user call "
                  f"or doc-release decision may approve it, which CI cannot read; the merge waits on the owner's sign-off ({REVIEW}).")
    for n in co.notes:
        print(f"::notice::{n}")
    return failed


def pushed(before, after):
    """A push to the default branch: each non-merge commit that modifies a
    document without an approval trailer, reported and never failed. A pull
    request's merge commit is skipped, since the pull request was checked."""
    root = (git(".", "rev-parse", "--show-toplevel") or ".").strip()
    co = Checkout(root)
    span = after if set(before) == {"0"} else f"{before}..{after}"
    for sha in (git(root, "rev-list", "--first-parent", "--no-merges", span) or "").split():
        msg = git(root, "log", "-1", "--format=%B", sha) or ""
        if trailers(msg, "Approved") or re.match(r"^(Revert|fixup!|squash!)", msg):
            continue
        ok = {t.rsplit("->", 1)[-1].strip() for t in trailers(msg, "Doc-change-approved") if "->" in t}
        rows = git(root, "diff-tree", "--no-commit-id", "--name-status", "-r", sha) or ""
        for st, rel in (l.split("\t")[0::len(l.split("\t")) - 1] for l in rows.splitlines() if "\t" in l):
            gd = co.cache.get("engine") or load("governing_docs", os.path.join(HERE, "governing-docs.py"))
            co.cache["engine"] = gd
            if st == "M" and rel not in ok and gd.documentation(root, rel, co.cache.setdefault("gd", {})):
                print(f"::warning file={rel}::{sha[:9]} changed this document on the default branch with no "
                      f"approval trailer and no pull request.")
    return 0


def fetch():
    """Detached, so a session start does not wait on it, and at most once per
    FETCH_EVERY seconds, since a cloud session resumes on every wake. It can
    collide with the session's own fetch on the shallow file or a ref lock; that
    fetch then fails once, and the next one succeeds."""
    try:
        root = (git(".", "rev-parse", "--show-toplevel") or "").strip()
        if not root:
            return 0
        stamp = os.path.join(root, (git(root, "rev-parse", "--git-path", "doc-route-fetch") or "").strip())
        if os.path.exists(stamp) and time.time() - os.path.getmtime(stamp) < FETCH_EVERY:
            return 0
        open(stamp, "w").close()
        # A shallow clone gets 30 days of history, which gives most staging refs
        # a merge base; a full clone is not made shallow.
        shallow = (git(root, "rev-parse", "--is-shallow-repository") or "").strip() == "true"
        subprocess.Popen(["git", "-C", root, "fetch", "-q", *(["--shallow-since=30.days.ago"] if shallow else []),
                          "origin", "main", *(f"+refs/heads/{p}*:refs/remotes/origin/{p}*" for p in STAGING_PREFIXES)],
                         start_new_session=True, stdin=subprocess.DEVNULL,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except Exception:
        pass     # a session start never fails on this
    return 0


def main(argv):
    if "--hook" in argv:
        return hook()
    if "--fetch" in argv:
        return fetch()
    branch = argv[argv.index("--branch") + 1] if "--branch" in argv else None
    if "--pushed" in argv:
        i = argv.index("--pushed")
        return pushed(argv[i + 1], argv[i + 2])
    if "--ci" in argv:
        i = argv.index("--ci")
        return ci(argv[i + 1], argv[i + 2], branch)
    paths = [a for a in argv[1:] if not a.startswith("--") and a != branch]
    if len(paths) != 1:
        print(__doc__.split("\n\n")[1], file=sys.stderr)
        return 2
    root, rel = checkout_of(paths[0])
    if not root:
        print(f"{paths[0]} is not inside a git checkout.", file=sys.stderr)
        return 2
    r = route(Checkout(root), rel, branch=branch)
    print(json.dumps(r, default=str, indent=1) if "--json" in argv else text(r))
    return r["exit"]


if __name__ == "__main__":
    sys.exit(main(sys.argv))
