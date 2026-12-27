#!/usr/bin/env python3
"""showing.py - which render link, if any, shows what this branch changed.

    python3 python/showing.py                  # against origin/main, HEAD
    python3 python/showing.py --json           # the same decision as data
    python3 python/showing.py --files a.js,b   # a stated file set, no git (tests)
    python3 python/showing.py --at 'gh=o/r&pr=1'   # the page's own address too
    python3 python/showing.py --path docs/x.md     # any file, changed or not

The rules this executes are not new. docs/showing-mechanisms.csv states them
a row at a time, in its use, reaches and misses columns, and the app's Map view
renders that table for a person who chooses to go and read it.

That is the gap this closes, and it is worth stating plainly because it is not
the gap it looks like. The knowledge was complete; what was missing was anything
that RUNS it. A session that is confident it already knows does not open the
table, so the table cannot correct it, and the failure is silent by
construction: a wrong pick yields a link that resolves, renders something
plausible, and shows last week's code. Measured 2026-08-22, when a session
changed lib/alpineComponents/estate.js and reported that no link could show it,
on the reasoning that the change was "in the app shell". It was in lib, `?use=`
reaches it, and the table says so in one row.

So the output is a line to paste, not advice to weigh, and the command takes no
arguments, because a tool consulted only when someone suspects they need it is
consulted exactly when they don't.

WHAT IT CANNOT DO, and says so rather than implying otherwise:

  * It cannot tell whether the change is VISIBLE. A pure refactor gets a
    perfectly correct link that shows nothing new.
  * It cannot see pixels, so it cannot catch the failure docs/showing.md names
    as the shape of every one recorded there: not a link that errors, but one
    that renders something plausible and wrong. The headless screenshot still
    earns its place.
  * It reports every page a shared lib file reaches and does not choose among
    them, since which one is worth looking at is about the change, not the
    graph.
  * It cannot know WHAT to show, only where. A page that routes on its own hash
    (branch.html, session.html, the app's views) needs an address of its own or
    it opens on its default, which for a form-first page is the empty form. That
    link resolves and renders, which is this script's own failure shape one
    level down, and it happened on 2026-09-05: the reader opened an empty branch
    page twice. So `--at` puts the address on the link and, absent one, a
    warning names every subject that reads its own hash. The detection is
    advisory, not exact: it greps for location.hash, so a page reading it for an
    optional deep link is named too.

ANOTHER REPO'S PAGES. Run from a checkout other than web-tools (or pass
--root) and the picker reads that repo's `.web-tools.json` instead of this
repo's page graph. A repo whose pages are framed by one app declares it:

    "showing": {"hosted": false,
                "app": "app/view/app.html",
                "app_dir": "app/",
                "views": {"submittal": "submittal/",
                          "cem": "cem/"}}

and a change under a view's prefix, or under `app_dir` (the app's own files;
the folder of `app` when omitted), resolves to
the toss of the APP carrying that view, never the framed page on its own. That
was the largest single cause in the 2026-09-05 read of the session store: of
the render-link corrections that named a cause, "wrong route" (a standalone
page where the app was wanted, `#gz=` where `#gh=` was needed) was 30 of 47,
and the rule lived in prose that three files repeated and nothing executed.
"""

import argparse
import csv
import os
import json
import posixpath
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import quote

try:
    from web_tools_workspace_paths import sibling_checkout as _workspace_sibling_checkout
except ImportError:
    # This script is also distributed alone. Keep mixed-layout lookup local.
    def _workspace_sibling_checkout(source, name):
        import stat
        def plain(path):
            try:
                return all(stat.S_ISDIR(v.st_mode) and not stat.S_ISLNK(v.st_mode)
                           and not getattr(v, 'st_file_attributes', 0) & 0x400
                           for v in (p.lstat() for p in (path, *path.parents)))
            except OSError:
                return False
        def marker(path):
            try:
                v = (path / '.git').lstat()
                return (stat.S_ISREG(v.st_mode) or stat.S_ISDIR(v.st_mode)) and not (
                    stat.S_ISLNK(v.st_mode) or getattr(v, 'st_file_attributes', 0) & 0x400)
            except OSError:
                return False
        source = Path(source).absolute()
        boundary = next((p for p in (source, *source.parents) if marker(p) and plain(p)), source)
        container = None
        if not any(marker(p) for p in boundary.parents):
            if boundary.parent.name == 'worktrees':
                container = boundary.parent.parent
            elif boundary.name == 'main':
                container = boundary.parent
        if container is not None and (not plain(container) or marker(container)):
            container = None
        root = container.parent if container else boundary.parent
        if not isinstance(name, str) or not name or name in ('.', '..') or any(c in name for c in '/\\\0:'):
            return root / '.workspace-unavailable'
        if name == (container.name if container else boundary.name):
            return boundary
        for candidate in (root / name / 'main', root / (name + '-main'), root / name):
            if (plain(candidate) and marker(candidate)
                    and not any(marker(p) for p in candidate.parents if p != root and root in p.parents)):
                return candidate
        return root / name

ROOT = Path(__file__).resolve().parents[1]

# A lib file this many pages load says little about any one of them. Borrowed
# from lib/kits/route-activity.js, which draws the same line for the same
# reason: the file is still reported everywhere it belongs, it just stops being
# a reason to link one page over another.
WIDE = 3

# The shell APIs a framed page can call correctly and invisibly, because the tab
# belongs to whatever document is on top and a frame is never that. It is the
# case that cost two rounds to find the first time (the favicon, PR #315).
# Matched against the DIFF, so an untouched call already in the file does not
# condemn a change elsewhere in it.
#
# A hit puts the toss in ?top, where the page IS the tab (as_tab below). Until
# 2026-10-17 a hit printed "no link reaches this", while the toss row of
# docs/showing-mechanisms.csv already said ?top makes the page's title, icon,
# history and reload the tab's: the script and the registry disagreed, and the
# script is the one a session consults. Found when Back in a framed preview of
# the app left the preview instead of walking its views (PR #966), and the
# script had no way to print the link that keeps them.
TOP_LEVEL = [
    (r"document\.title", "document.title"),
    (r"history\.(replace|push)State", "history.replaceState/pushState"),
    (r"rel=[\"']icon[\"']|favicon", "the favicon"),
    (r"\blocation\.(?:href\s*=(?!=)|(?:assign|replace)\()|\bwindow\.location\s*=(?!=)", "top-level navigation"),
    (r"\btop\.location", "top.location"),
]

# The FAB's own code: fab.js and the kits it loads (its FAB_KITS). A frame shows
# the renderer's FAB, so a change here puts the toss in ?top as a TOP_LEVEL hit
# does.
FAB_CODE = re.compile(r"^lib/(?:alpineComponents/fab|kits/fab-[\w-]+)\.js$")


class GitFailed(RuntimeError):
    """A git command exited non-zero, carrying stderr so a caller can name the
    remedy rather than guess at one."""

    def __init__(self, args, err):
        self.args, self.err = list(args), err
        super().__init__(" ".join(args) + ": " + (err or "exited non-zero"))


def sh(*args, cwd=None, check=False):
    """stdout, stripped. `check=True` raises instead of letting a failed command
    read as an empty result.

    THAT CONFLATION WAS THIS SCRIPT'S WORST BUG, because it fails in the
    direction of confidence. Every read here goes through one helper that
    returned `.stdout.strip()` and never looked at the exit code, so
    `git diff --name-only base...ref` dying with `fatal: no merge base` produced
    `[]`, and `pick()` walked its whole ladder to the last rung and printed "No
    render link: nothing that renders changed." over a nine-file branch. A
    session read that as a verdict and passed it to the user (2026-09-03, PR
    #574; snag `shallow-clone-has-no-merge-base`).

    So the two reads that decide the answer, `changed` and `diff_text`, ask for
    `check=True`. The incidental ones do not: `git rev-parse origin/<branch>`
    on an unpushed branch SHOULD read as empty, which is how `ref_facts` knows
    it is unpushed."""
    r = subprocess.run(args, cwd=cwd or ROOT, capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    if check and r.returncode != 0:
        raise GitFailed(args, r.stderr.strip())
    return r.stdout.strip()


def repo_slug():
    url = sh("git", "remote", "get-url", "origin")
    m = re.search(r"[:/]([^/:]+)/([^/]+?)(?:\.git)?$", url)
    return f"{m.group(1)}/{m.group(2)}" if m else "owner/repo"


def manifest_showing():
    """The `showing` block of the root's `.web-tools.json`, or {}."""
    m = manifest()[0]
    return m.get("showing") or {}


def manifest():
    """(the root's `.web-tools.json`, why it could not be read). A missing file
    declares nothing and is no fault."""
    f = ROOT / ".web-tools.json"
    if not f.exists():
        return {}, ""
    try:
        m = json.loads(f.read_text(encoding="utf-8"))
        return (m, "") if isinstance(m, dict) else ({}, "it is not an object")
    except (OSError, ValueError) as e:
        return {}, str(e)


def frame():
    """The app that frames this repo's pages, and which prefixes it frames as
    which view, from the manifest. Declared rather than derived because the
    app's own view table is JavaScript, and a view's folder is not its key
    (budget-drs: 4 of 30 folders match a key)."""
    m = manifest_showing()
    app = m.get("app")
    if not app:
        return None
    views = {}
    for key, prefixes in (m.get("views") or {}).items():
        views[key] = [prefixes] if isinstance(prefixes, str) else list(prefixes)
    app_dir = m.get("app_dir") or (app.rsplit("/", 1)[0] + "/" if "/" in app else "")
    if app_dir and not app_dir.endswith("/"):
        app_dir += "/"
    return {"app": app, "dir": app_dir, "views": views}


def hosted_ok():
    """Whether this repo serves its pages. A private repo has no Pages site, so
    every hosted form is off the table there and only the toss reaches anything.
    Declared rather than probed: the answer cannot be had offline, and a wrong
    guess produces a link that 404s for the one reader it was written for."""
    return bool(manifest_showing().get("hosted", True))


# ---- what changed --------------------------------------------------------

def changed(base, ref):
    out = sh("git", "diff", "--name-only", "-z", f"{base}...{ref}", check=True)
    return [p for p in out.split("\0") if p]


def deleted(base, ref):
    """What the branch deleted: `changed` names it, and no link can open it."""
    out = sh("git", "diff", "--name-only", "-z", "--diff-filter=D", f"{base}...{ref}", check=True)
    return {p for p in out.split("\0") if p.endswith((".html", ".htm")) or documents([p])}


def diff_remedy(exc, base, ref):
    """Why the diff could not be read, and what to run. One case is named
    because it is the one a Claude Code web session hits every time: the sandbox
    clones shallow, so `base` and `ref` share no ancestor inside the graft
    boundary and the three-dot form has no merge base to resolve.

    The two-dot form is NOT the fallback and is named here so the next reader
    does not reach for it: on a shallow clone it compares two grafted tips, which
    measured 300+ files against a nine-file branch (2026-09-03)."""
    shallow = sh("git", "rev-parse", "--is-shallow-repository") == "true"
    if shallow and "merge base" in exc.err.lower():
        return ("this clone is SHALLOW, so " + base + " and " + ref + " share no ancestor "
                "inside the graft boundary and `" + base + "..." + ref + "` has no merge base. "
                "Run `git fetch --unshallow origin` (about 20s) and re-run. Not the two-dot "
                "form: on a shallow clone it compares two grafted tips and names most of the repo.")
    return "git could not read the diff, so the file list is unknown: " + (exc.err or "non-zero exit")


def uncommitted():
    """Files changed but not committed, staged or not.

    Only ever read when the committed diff is EMPTY, and that is the whole
    reason this exists. `git diff base...ref` is a question about commits, so a
    session that stages its work and asks before committing gets a truthful
    "nothing that renders changed" about a branch that has not been written yet,
    and reads it as a verdict on the work in front of it. That is the same
    silent-and-plausible failure this script was written to end, arriving
    through the one input nobody thought to check. Measured 2026-08-22, on this
    script's own second outing: `npm run showing` ran between `git add -A` and
    `git commit`, said no link, and the session passed that on.
    """
    # --branch puts a line of its own first. sh() strips the whole output, and
    # without that line the strip takes the leading space off the first file's
    # two-character status, which moves the columns read below.
    fields = iter(sh("git", "status", "--porcelain", "-z", "--branch").split("\0")[1:])
    hits = []
    for f in fields:
        if f:
            hits.append(f[3:])
            if f[0] in "RC":
                next(fields)            # a rename's old path follows its new one
    return hits


def diff_text(base, ref, paths):
    if not paths:
        return ""
    return sh("git", "diff", f"{base}...{ref}", "--unified=0", "--", *paths, check=True)


def ref_facts(ref):
    """The SHA, and whether it is pushed. Both are mechanism, and both are where
    the other recurring mistake lives: the conventions call a hand-typed ref the
    one place being approximately right is being wrong, since a SHA assembled
    from memory is well-formed and reads as correct to every check until the
    renderer finds no such commit. Nothing here types one."""
    sha = sh("git", "rev-parse", ref)
    branch = branch_of(ref)
    # A commit or a detached HEAD names no branch, so any remote branch holding it will do.
    pushed = (sh("git", "rev-parse", f"origin/{branch}") == sha if branch
              else bool(sh("git", "branch", "-r", "--contains", sha)))
    return {"sha": sha, "branch": branch or "HEAD", "pushed": bool(sha) and pushed}


# ---- who renders what ----------------------------------------------------

def page_files():
    pages = sorted(p.relative_to(ROOT).as_posix() for p in (ROOT / "pages").rglob("*.html"))
    # A kit demo boots the loader and gh.loads its kit like any page, so a kit
    # change reaches its demo by a toss, and a demo is the page that draws it.
    pages += sorted(p.relative_to(ROOT).as_posix() for p in (ROOT / "lib/kits/demos").glob("*.html"))
    app = "app/index.html"
    if (ROOT / app).exists():
        pages.append(app)
    return pages


SCRIPT_SRC = re.compile(r"<script\b[^>]*\bsrc=['\"]([^'\"]+)['\"]", re.I)


def consumers():
    """lib path -> the pages that load it. Read from the pages themselves: a
    gh.load argument, or a file of the list a page gives lib/start.js, is a path
    under lib/, and a page on a pre-build adopts the whole of it. Derived rather
    than declared, because a declared copy is a second list to keep in step with
    the imports it describes.

    The third map is the pages that load a lib file by a relative <script src>
    (pages/doc-growth.html loads its kit that way). ?use= is a loader
    convention, so it never reaches those; only a toss at the branch does."""
    out, tagged = {}, {}
    prebuilt = []
    for page in page_files():
        try:
            src = (ROOT / page).read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        started = " ".join(re.findall(r"\bstart\(\s*\[([^\]]*)\]", src))
        for arg in re.findall(r"gh\.load\(\s*['\"]([^'\"]+)['\"]", src) + re.findall(r"['\"]([^'\"]+)['\"]", started):
            out.setdefault(f"lib/{arg}", set()).add(page)
        for ref in SCRIPT_SRC.findall(src):
            if "://" in ref or ref.startswith("/"):
                continue
            target = posixpath.normpath(posixpath.join(posixpath.dirname(page), ref.split("?")[0]))
            if target.startswith("lib/"):
                tagged.setdefault(target, set()).add(page)
        if any(f in src for f in ("lib/start.js", "dist/web-tools.js", "dist/app.js")):
            prebuilt.append(page)
    return out, prebuilt, tagged


REGISTERS = re.compile(r"Alpine\.data\(\s*['\"]([\w$]+)['\"]")


def mounted(lib_paths, pages):
    """The pages that mount, by name, a component a changed lib file registers.

    A page importing the pre-build carries every component and draws few, which
    is why those are reported as carried. One that names the component where a
    mount happens, `x-data="sessionBrief(…)"` in markup or set from its own
    script, draws it. pages/session.html is the case that prompted this
    (2026-10-12): it mounts sessionBrief from the pre-build, unframed, while the
    app mounts it framed and hides part of it, and the app was the only link
    offered (the snag showing-picks-the-framed-view)."""
    names = set()
    for p in lib_paths:
        try:
            names |= set(REGISTERS.findall((ROOT / p).read_text(encoding="utf-8", errors="ignore")))
        except OSError:
            pass
    if not names:
        return set()
    call = re.compile(r"\b(?:" + "|".join(map(re.escape, sorted(names))) + r")\(")
    out = set()
    for page in pages:
        try:
            if call.search((ROOT / page).read_text(encoding="utf-8", errors="ignore")):
                out.add(page)
        except OSError:
            pass
    return out


def routes_for(paths):
    """The app routes a changed file carries, from docs/app-routes.csv. The app
    is one page, so this does not change WHICH link to write; it says which view
    to open once there, which is the difference between a link and a link that
    lands somewhere."""
    hits = {}
    f = ROOT / "docs/app-routes.csv"
    if not f.exists():
        return hits
    for row in csv.DictReader(f.open()):
        files = [x for x in (row.get("files") or "").split(";") if x]
        for p in paths:
            if p in files and row["key"] != "shell":
                hits.setdefault(p, []).append(row["key"])
    return hits


# ---- the pick ------------------------------------------------------------

def classify(paths):
    b = {"lib": [], "shell": [], "renderer": [], "dist": [], "other": []}
    for p in paths:
        if p == "pages/toss-render.html":
            b["renderer"].append(p)
        elif p.startswith("dist/"):
            b["dist"].append(p)
        # Any HTML is a page file, wherever it sits: a kit demo under lib/, a
        # dated prototype in dump/. Pages serves every one of them from the
        # default branch, and ?use= swaps the code a page loads, never the
        # page, so each needs the toss. archive/ alone is exempt.
        elif p.endswith(".html") and not p.startswith("archive/"):
            b["shell"].append(p)
        elif p.startswith("lib/"):
            b["lib"].append(p)
        else:
            b["other"].append(p)
    return b


# THE OVERLAY (docs/loader.md, "The selection"): main at a pinned commit, with
# this branch's changed files read at the branch's commit over it, as
# refs=owner/repo@sha:path entries on the renderer.
#
# WHAT IT SHOWS, AND WHEN THAT IS A MERGE PREVIEW. An overlay replaces whole
# files. It equals what a merge would produce only when main has changed none
# of those files since the branch point (otherwise the overlay drops main's
# edits to them) and the branch deletes or renames none (an overlay cannot take
# a file away). Under those two conditions it is the merge preview, and it is
# the one worth having when the branch lags main: previewed as it stands, a
# branch 97 commits behind silently reverts every file main changed since
# (measured on the open PRs, 2026-09-29). When either condition fails, no link
# shows the merge, and this says so and links the branch as it stands, which
# is at least what it claims to be. Composing versions by hand with refs= stays
# available; only the automatic choice is held to the claim.
#
# Generated files (dist/) are left out: the page boots main's build, and each
# changed library file steps around that build's cache on its own entry, which
# is what a rebuild at merge would contain.
#
# Only when main can read it. The link goes to the DEPLOYED renderer, so this
# asks main's own renderer and build whether they understand path entries,
# rather than trusting this branch's copy of them.
OVERLAY_CAP = 20
TEST_BASE_SHA = "b" * 40

def vendored_copies():
    """The plugin's copies of the traveling docs, named by VENDORED in
    node/build/vendor-docs.mjs, which writes them whole. Not skills/default/
    entire: its SKILL.md is authored."""
    try:
        src = (ROOT / "node/build/vendor-docs.mjs").read_text(encoding="utf-8")
    except OSError:
        return ()
    m = re.search(r"export const VENDORED = \[([^\]]*)\]", src)
    return tuple(f"skills/default/{n}" for n in re.findall(r"'([^']+)'", m.group(1))) if m else ()


# Files a merge regenerates rather than takes from either side: the builds,
# the files the commit hook writes whole (node/README.md, "The refresh
# model"), the registries .gitattributes merges with the derived-csv driver,
# and the files docs/commit-rules.csv has written on main only.
# Neither side's copy is what the merge produces, so an overlay reads main's
# and says so, and they do not count against it as files main also changed.
WHOLE_GENERATED = ("dist/", "console/suite.js", "pages/README.md", "pages/index.html",
                   "docs/README.md",
                   *vendored_copies())

def derived_paths():
    """The tracked files .gitattributes gives the derived-CSV merge driver, and
    the outputs of the main-only commit rules."""
    try:
        files = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True).stdout
        out = subprocess.run(["git", "check-attr", "--stdin", "-z", "merge"], cwd=ROOT, input=files,
                             capture_output=True, check=True).stdout.decode("utf-8", "surrogateescape")
    except (OSError, subprocess.CalledProcessError):
        return set()
    parts = out.split("\0")
    found = {parts[i] for i in range(0, len(parts) - 2, 3) if parts[i + 2] == "derived-csv"}
    rules = Path(ROOT) / "docs/commit-rules.csv"
    if rules.is_file():
        with rules.open(encoding="utf-8", newline="") as f:
            found.update(o for r in csv.DictReader(f) if r.get("written") == "main" for o in r["outputs"].split(";"))
    return found

def is_derived(p, derived=None):
    return p.startswith(WHOLE_GENERATED) or p in (derived if derived is not None else derived_paths())

def overlay_ready(base, use_git, forced=None):
    if forced is not None:
        return forced
    if not use_git:
        return False
    r = sh("git", "show", f"{base}:pages/toss-render.html")
    b = sh("git", "show", f"{base}:lib/build.js")
    return bool(r and "getAll('refs')" in r and b and "__servesFromBuild" in b)

# BRANCH AND COMMIT. A link names the branch beside the commit it pins,
# owner/repo@branch@commit:path, so it says where its version came from as well
# as which version it is (lib/kits/repo-address.js, "A PINNED ADDRESS"). Every
# 🥏 link is served by web-tools main's renderer, whatever repo it shows, so
# the form is minted only once main reads it: a renderer that does not asks
# GitHub for a ref named `branch@commit` and finds nothing. Read from this
# checkout's base when it is web-tools, else from a sibling web-tools checkout;
# with neither, links name the commit alone, as they always have.
PIN_READERS = ("pages/toss-render.html", "lib/kits/repo-address.js")
PIN_BRANCH = ""   # set by main(): the branch a link names, or "" for none

def pin_ready(base, use_git, forced=None):
    if forced is not None:
        return forced
    if not use_git:
        return False
    hub, at = (ROOT, base) if (ROOT / PIN_READERS[0]).exists() else (_workspace_sibling_checkout(ROOT, 'web-tools'), "origin/main")
    own = Path(__file__).resolve().parents[1]
    if not (hub / '.git').exists() and (own / PIN_READERS[0]).is_file() and (own / '.git').exists():
        hub = own
    if not (hub / ".git").exists():
        return False
    return all("splitPin" in sh("git", "show", f"{at}:{p}", cwd=hub) for p in PIN_READERS)

def branch_of(ref):
    """The branch `ref` names: the checked-out one for HEAD, the branch itself
    for a branch name, nothing for a commit or a detached HEAD."""
    b = sh("git", "rev-parse", "--abbrev-ref", ref)
    b = b[len("origin/"):] if b.startswith("origin/") else b
    return "" if b in ("", "HEAD") or re.fullmatch(r"[0-9a-f]{7,40}", b) else b

def overlay_entries(slug, sha, paths, skip=()):
    derived = derived_paths()
    return [f"{slug}@{sha}:{p}" for p in sorted(paths)
            if not is_derived(p, derived) and p not in skip]

def overlay_plan(base, sha, paths, use_git, lag=None, removed=None, behind=None):
    """Whether an overlay of `paths` on main is the merge preview. Reads git, or,
    for tests, the --main-changed / --removed / --behind fixtures."""
    derived = derived_paths()
    own = [p for p in paths if not is_derived(p, derived)]
    if use_git:
        base_sha = sh("git", "rev-parse", base)
        mb = sh("git", "merge-base", base, sha)
        main_changed = set(sh("git", "diff", "--name-only", "-z", f"{mb}..{base}").split("\0")) if mb else set()
        # Without -M a rename reads as its old path removed and its new one added.
        gone = [p for p in sh("git", "diff", "--name-only", "--no-renames", "--diff-filter=D", "-z",
                              f"{mb}..{sha}").split("\0") if p] if mb else []
        n_behind = int(sh("git", "rev-list", "--count", f"{sha}..{base}") or 0)
        known = bool(mb)
    else:
        base_sha, main_changed, gone = TEST_BASE_SHA, set(lag or []), list(removed or [])
        n_behind, known = behind or 0, True
    overlap = sorted(p for p in own if p in main_changed)
    gone = sorted(p for p in gone if not is_derived(p, derived))
    regenerated = sorted(p for p in paths if is_derived(p, derived))
    return {"known": known, "base_sha": base_sha, "behind": n_behind, "overlap": overlap, "removed": gone,
            "regenerated": regenerated,
            "ok": known and bool(base_sha) and not overlap and not gone}

# LEVEL WITH MAIN: main has no commit the branch lacks, so a merge would
# fast-forward and the branch's own commit IS the merge. A link to that one
# commit then shows everything an overlay would, without listing main and each
# changed file as separate refs, which is what made the links handed over on
# 2026-10-02 run to several hundred characters for a branch zero commits
# behind. The overlay keeps one case: lib changed with no rebuilt bundle, where
# a path entry steps around the stale build and the plain ref would serve it.
def level_with_main(plan, b):
    return plan["known"] and not plan["behind"] and not (b["lib"] and not b["dist"])

def overlay_why(plan, n):
    short = plan["base_sha"][:7]
    gen = (f" The {len(plan['regenerated'])} generated file(s) the branch also changed ("
           + ", ".join(plan["regenerated"][:3]) + ("…" if len(plan["regenerated"]) > 3 else "")
           + ") are read at main: a merge regenerates them rather than taking either copy.") if plan.get("regenerated") else ""
    if plan["behind"]:
        return (f"Main at {short}, with this branch's {n} changed file(s) read at the branch's commit over it. "
                f"The branch is {plan['behind']} commit(s) behind main, main has changed none of those files since "
                f"the branch point, and the branch removes or renames none, so for those files this is the tree a merge would produce." + gen)
    return (f"Main at {short}, with this branch's {n} changed file(s) over it: the branch is current with main, "
            f"so for those files this is the branch itself." + gen)

def overlay_refusal(plan):
    if not plan["known"]:
        return "the branch point could not be read (a shallow clone?), so whether an overlay is the merge is unknown: this links the branch as it stands."
    if plan["removed"]:
        return ("the branch deletes or renames " + ", ".join(plan["removed"][:4]) + ("…" if len(plan["removed"]) > 4 else "")
                + ", which an overlay cannot remove from main: this links the branch as it stands, which is not the merge either if it lags main.")
    return (f"main has changed {len(plan['overlap'])} of this branch's files since it branched ("
            + ", ".join(plan["overlap"][:4]) + ("…" if len(plan["overlap"]) > 4 else "")
            + "), and an overlay replaces whole files, so it would drop main's edits to them; the branch as it stands, "
            f"{plan['behind']} commit(s) behind, lacks main's other changes. Neither link shows the merge: merge main into "
            "the branch, push, and re-run. This links the branch as it stands.")


def top_level_hits(text):
    found = []
    for line in text.splitlines():
        if not (line.startswith("+") or line.startswith("-")) or line[1:2] in "++--":
            continue
        for pat, label in TOP_LEVEL:
            if re.search(pat, line) and label not in found:
                found.append(label)
    return found


def pick(paths, base, ref, use_git=True, diff=None, at="", query="", overlay=None,
         lag=None, removed=None, behind=None):
    slug = repo_slug()
    hosted = hosted_ok()
    facts = ref_facts(ref) if use_git else {"sha": ref, "branch": "", "pushed": True}
    sha = facts["sha"]
    b = classify(paths)
    loads, prebuilt, tagged = consumers()
    warn, why, subjects = [], [], []

    if not facts["pushed"]:
        warn.append("HEAD is not pushed: every link below names a commit the renderer cannot fetch.")

    fr = frame()
    if fr:
        return pick_framed(paths, fr, base, sha, slug, hosted, warn, use_git, at, query)

    # The renderer previews by nesting, and it has to be asked first: a change
    # to toss-render.html is also a shell change, and the shell rule would send
    # the reader to the deployed renderer to look at itself.
    if b["renderer"]:
        # A REAL PAGE IN THE NEST, not a placeholder. This printed
        # `pages/<the page to render>.html` until 2026-10-21, and a space in a
        # link's destination is not markdown: pasted unchanged as the
        # conventions ask, the whole `[caption](url)` showed as raw text in the
        # Claude app, linked only up to the first space. The branch's own
        # changed page if it has one, since that is what the reader came to
        # see; else the pages index, which renders anywhere.
        inner = next((p for p in paths if p.startswith("pages/") and p.endswith(".html")
                      and p != "pages/toss-render.html"), "pages/index.html")
        why.append("pages/toss-render.html changed, so the deployed renderer cannot show it: address the branch's own renderer and hand it a page as a trailing fragment, here "
                   + inner + "; any page can take its place after the second #gh=.")
        d = decision("renderer", [("pages/toss-render.html", None)], sha, slug, hosted, why, warn, facts, at, query, inner=inner)
        # A nested renderer's drawer is its own FAB, which boots main by
        # design, so a change to the FAB's code shows in neither renderer.
        # The inner page as the tab boots its own FAB at the branch: a second
        # link, since the first still shows the renderer's change.
        fab = [p for p in b["lib"] if FAB_CODE.match(p)]
        if fab:
            head, sep, frag = address("page", inner, sha, slug, None, at, query, None, "", "").partition("#")
            d["links"].append({"page": inner, "view": None, "via": "FAB",
                               "url": (head.replace("toss-render.html?", "toss-render.html?top&", 1) if "?" in head
                                       else head + "?top") + sep + frag})
            d["why"].append("The change is also the FAB's own code (" + ", ".join(fab) + "), which the nested renderer's "
                            "drawer runs from main, so a second link opens " + inner + " as the tab, which boots its own FAB.")
            d = warn_cap(d)
        return d

    # A page's own file. ?use= cannot reach it: Pages serves the page FILE from
    # the default branch, so the old shell would wrap the new lib, silently.
    if b["shell"]:
        hits = top_level_hits(diff if diff is not None else
                              (diff_text(base, ref, b["shell"]) if use_git else ""))
        why.append("a page's own file changed, so the toss renders the branch's copy of it.")
        if hits:
            why.append("The diff touches " + ", ".join(hits) + ", which a framed page does to its own frame, out of "
                       "sight, so the toss carries ?top and the page is the tab itself.")
        d = None
        subjects = [(p, None) for p in b["shell"]]
        entries = overlay_entries(slug, sha, paths, skip=set(b["shell"]))
        plan = overlay_plan(base, sha, paths, use_git, lag, removed, behind)
        if level_with_main(plan, b):
            why.append("The branch is level with main, so a merge would fast-forward and the branch's own commit is the merge: one ref shows it.")
        elif overlay_ready(base, use_git, overlay):
            if len(entries) > OVERLAY_CAP:
                warn.append(f"{len(entries)} changed files is past the overlay's {OVERLAY_CAP}: this links the branch as it stands instead"
                            + (f", {plan['behind']} commit(s) behind main, without main's later changes." if plan["known"] and plan["behind"] else "."))
            elif not plan["ok"]:
                warn.append(overlay_refusal(plan))
            else:
                why.append(overlay_why(plan, len(entries) + len(b["shell"])) + " The page is the branch's; everything else it reads is main's unless the branch changed it.")
                d = decision("merge", subjects, sha, slug, hosted, why, warn, facts, at, query,
                             entries=[f"{slug}@{plan['base_sha']}"] + entries, page_ref=sha)
        elif plan["known"] and plan["behind"]:
            warn.append(f"the branch is {plan['behind']} commit(s) behind main, so this shows it as it stands, without main's later changes.")
        d = d or decision("page", subjects, sha, slug, hosted, why, warn, facts, at, query)
        return as_tab(d, asked=False) if hits else d

    # Lib, which is the case that gets called wrong.
    #
    # A TOSS, NOT ?use=, since 2026-10-19 (docs/showing-consolidation.md: the
    # toss supersedes ?use= as the preview interface, and ?use= links already
    # handed over keep working). Tossed at the branch, an untouched page loads
    # the branch's library, because toss-render hands the framed page its ref.
    if b["lib"] or b["dist"]:
        if b["lib"] and not b["dist"]:
            warn.append("lib/ changed but no dist/ bundle did: a page on the pre-build loads dist/app.js (the app) or dist/web-tools.js (elsewhere) at the link's commit, so run `npm run build:lib` and `npm run build:app` and commit, or the link serves the old bundle.")
        rts = routes_for(b["lib"])
        direct = set()
        for p in b["lib"]:
            direct |= loads.get(p, set())
        # THREE WAYS A PAGE REACHES A CHANGE, and they are not equally worth
        # linking. A route DECLARES the file as its own code; a page gh.loads
        # it by name; a page importing the pre-build merely carries it, because
        # the bundle holds the whole of lib whether the page renders that
        # component or not. Collapsing the three was this script's own first
        # bug: a one-component change offered seven links, six of which load
        # the code and draw none of it.
        keys = sorted({k for p in b["lib"] for k in rts.get(p, [])})
        if keys:
            subjects.append(("app/index.html", keys[0] if len(keys) == 1 else None, "declared route"))
            if len(keys) > 1:
                warn.append("the file carries " + str(len(keys)) + " routes ("
                            + ", ".join(keys[:6]) + ("…" if len(keys) > 6 else "")
                            + "), so it dates none of them on its own: open the one you changed.")
        # The renderer loads the FAB like a page, but a toss cannot render the
        # renderer (the renderer case), and any other page shows its FAB under ?top.
        direct.discard("pages/toss-render.html")
        for page in sorted(direct):
            if page != "app/index.html" or not keys:
                subjects.append((page, None, "gh.load"))
        for page in sorted(mounted(b["lib"], prebuilt) - direct - {s3[0] for s3 in subjects}):
            subjects.append((page, None, "mounts"))
        carried = sorted(set(prebuilt) - direct - {s[0] for s in subjects})
        by_tag = sorted({pg for p in b["lib"] for pg in tagged.get(p, set())})
        if not subjects and by_tag:
            why.append("only lib/ changed, and the page" + ("s" if len(by_tag) > 1 else "")
                       + " reaching it load" + ("" if len(by_tag) > 1 else "s")
                       + " it by a relative <script src>, which a toss at the branch reads at the same commit.")
            plan = overlay_plan(base, sha, paths, use_git, lag, removed, behind)
            if plan["known"] and plan["behind"]:
                warn.append(f"the branch is {plan['behind']} commit(s) behind main, so this shows it as it stands, without main's later changes.")
            return decision("page", [(p, None) for p in by_tag], sha, slug, hosted, why, warn, facts, at, query)
        if not subjects and carried:
            subjects = [(p, None, "pre-build") for p in carried]
            carried = []
        entries = overlay_entries(slug, sha, paths)
        plan = overlay_plan(base, sha, paths, use_git, lag, removed, behind)
        level = level_with_main(plan, b)
        ready = overlay_ready(base, use_git, overlay) and not level
        if ready and len(entries) <= OVERLAY_CAP and plan["ok"]:
            why.append("only lib/ or dist/ changed, so the page is main's. " + overlay_why(plan, len(entries)))
            d = decision("merge", [(p, v) for p, v, _ in subjects], sha, slug, hosted, why, warn, facts, at, query,
                         entries=[f"{slug}@{plan['base_sha']}"] + entries, page_ref=plan["base_sha"])
        else:
            if ready and len(entries) <= OVERLAY_CAP:
                warn.append(overlay_refusal(plan))
            if plan["known"] and plan["behind"]:
                why.append(f"only lib/ or dist/ changed, so the toss shows the branch's library as it stands: "
                           f"{plan['behind']} commit(s) behind main, so main's later library changes are absent from it.")
            else:
                why.append("only lib/ or dist/ changed, and a page's own file is untouched, so the page tossed at the branch boots the branch's library.")
            if len(entries) > OVERLAY_CAP and not level:
                warn.append(f"{len(entries)} changed files is past the overlay's {OVERLAY_CAP}, so this links the branch as it stands instead.")
            d = decision("page", [(p, v) for p, v, _ in subjects], sha, slug, hosted, why, warn, facts, at, query)
        for l, s3 in zip(d["links"], subjects):
            l["via"] = s3[2]
        if carried:
            d["carried"] = carried
        # A framed page shows the RENDERER's FAB, which is main's, so a change
        # to the FAB's own code is invisible in a frame; with ?top the page is
        # the tab and boots its own FAB at the branch (docs/showing-consolidation.md,
        # "Closing the gap to a direct ?use= link").
        fab = [p for p in b["lib"] if FAB_CODE.match(p)]
        if fab:
            d["why"].append("The change is the FAB's own code (" + ", ".join(fab) + "), and a framed page "
                            "shows the renderer's FAB, so the toss carries ?top and the page boots its own.")
            d = as_tab(d, asked=False)
        return d

    if use_git and not paths:
        waiting = uncommitted()
        if waiting:
            warn.append("nothing is committed against " + base + " yet, but " + str(len(waiting))
                        + " file(s) are staged or modified ("
                        + ", ".join(waiting[:4]) + ("…" if len(waiting) > 4 else "")
                        + "): this reads COMMITS, so commit and re-run, or pass --files.")
            why.append("no committed change to show yet.")
            return decision("none-yet", [], sha, slug, hosted, why, warn, facts, at, query)
    why.append("nothing that renders changed.")
    return decision("none-needed", [], sha, slug, hosted, why, warn, facts, at, query)


def pick_framed(paths, fr, base, sha, slug, hosted, warn, use_git, at="", query=""):
    """The manifest-declared case: one app frames the repo's pages.

    Three rungs, in order. A path under a declared view's prefix is that view,
    opened in the app. A path under the app's own folder is the app, bare,
    since which view it draws is not knowable from the path. Any other HTML
    file is tossed on its own and SAID to be unframed, because "not declared"
    and "not framed" are different facts and the manifest only knows the
    first."""
    why, subjects, seen, loose = [], [], set(), []
    for p in paths:
        key = next((k for k, pre in fr["views"].items() if any(p.startswith(x) for x in pre)), None)
        if key:
            sub = (fr["app"], key)
        elif fr["dir"] and p.startswith(fr["dir"]):
            sub = (fr["app"], None)
        elif p.endswith(".html"):
            loose.append(p)
            continue
        else:
            continue
        if sub not in seen:
            seen.add(sub)
            subjects.append(sub)
    if subjects:
        # A view beats the bare app when both are present: the bare row would
        # be a second link to the same page, one tap short of the change.
        keyed = [s for s in subjects if s[1]]
        subjects = keyed or subjects
        why.append(fr["app"] + " frames these pages, so the link is the app carrying the view; "
                   "the framed page on its own is the route the store recorded as wrong most often.")
    if loose and not subjects:
        why.append("an HTML file outside the app changed, so it is tossed on its own.")
    for p in loose:
        subjects.append((p, None))
        warn.append(p + " is not declared under showing.views or the app's folder, so it is "
                    "tossed on its own: if the app frames it, declare it and re-run.")
    if not subjects:
        if use_git and not paths:
            waiting = uncommitted()
            if waiting:
                warn.append("nothing is committed against " + base + " yet, but " + str(len(waiting))
                            + " file(s) are staged or modified (" + ", ".join(waiting[:4])
                            + ("…" if len(waiting) > 4 else "") + "): this reads COMMITS, so commit and re-run, or pass --files.")
                why.append("no committed change to show yet.")
                return decision("none-yet", [], sha, slug, hosted, why, warn,
                        {"branch": "", "pushed": True}, at, query)
        why.append("nothing that renders changed.")
        return decision("none-needed", [], sha, slug, hosted, why, warn,
                        {"branch": "", "pushed": True}, at, query)
    return decision("app", subjects, sha, slug, hosted, why, warn,
                        {"branch": "", "pushed": True}, at, query)


# An MCP-written PR body or comment turns a URL of this many characters or more
# into literal text (measured in docs/github/mcp.md; CONVERSATION.md, "The PR
# guide", names the check). Chat is untouched, so this is a warning about
# WHERE the link may go, not about the link.
MCP_URL_CAP = 150


# Commits are spelled at 12 characters in the URL, as git's own --short=12
# would, and stay whole in the JSON. The three hosts a link reaches answer the
# short form: the contents API, raw.githubusercontent (entry.js's blob route)
# and jsDelivr, each probed with HTTP 200 on 2026-10-02. The odds that a given
# link's 12 digits also match a second object are about one in three billion
# at 100,000 objects. The 28 characters saved recur once per ref in the link.
SHORT_SHA = 12

def short(ref):
    return ref[:SHORT_SHA] if re.fullmatch(r"[0-9a-f]{40}", ref or "") else ref

def short_entry(e):
    repo, _, rest = e.partition("@")
    ref, sep, path = rest.partition(":")
    return f"{repo}@{short(ref)}{sep}{path}"


# A --query names what the reader asked for, so a key it carries REPLACES the
# script's own pair of that name instead of riding beside it. Appended, the
# two `view=` pairs reached the page as `?view=submittal&view=benefits`, and
# the app routes on the first: the link opened the script's guess over the
# view that was asked for (home's Benefits view, 2026-10-15). Values pass
# through as typed, since `tab=a/b` must reach the page unencoded.
def join_query(own, query=""):
    extra = [p for p in query.lstrip("?&").split("&") if p]
    named = {p.split("=", 1)[0] for p in extra}
    pairs = [f"{k}={v}" for k, v in own if v and k not in named] + extra
    return "?" + "&".join(pairs) if pairs else ""


# A page that routes on its own hash opens on its EMPTY FORM without an
# address, and the link still resolves and renders, which is this script's own
# failure shape one level down. The `at` below is that address: on a toss it
# rides as a trailing #frag, which toss-render hands to the framed page as a
# real location.hash; on a deployed page it is just the fragment. The toss
# percent-decodes its whole value once on the way, so its `%` are written as
# `%25`: an intro or a look step's text naming "PR #1035" otherwise reaches the
# frame with a bare `#` and splits there (2026-10-21, Snag list
# look-intro-hash-cuts-the-walkthrough).
#
# Measured 2026-09-05, when this script emitted a branch-page toss with nothing
# on it and the reader opened an empty form twice. Which pages need one is not
# knowable from the file list, so the script warns rather than guessing: see
# routes_on_hash below.
# `query` is the addressed page's own ?query, which is a different thing from
# `at` above and is the reason a link still got hand-built on 2026-09-08 with
# the script sitting right there. The app routes on ?view=, not on a fragment,
# so --at could not express it: the script printed a link that opened the wrong
# view, and rebuilding the address by hand to add one query re-typed the SHA
# too. A flag for the part that was missing is cheaper than a rule asking for
# more care, and it keeps the whole address coming from one command.
# THE RENDERER'S HOST. A toss is drawn by toss-render.html on a deployed Pages
# site, and the only checkout that carries one is web-tools; every other repo is
# tossed by web-tools' renderer, which reads it by its #gh= address. Until
# 2026-10-21 a page in any repo got its own repo's Pages host, which for a
# private repo with no site is a 404: budget-wa's explorer.html, handed over
# from both the default pick and --path that day.
def renderer_base(slug):
    top = sh("git", "rev-parse", "--show-toplevel")
    if top and (Path(top) / PIN_READERS[0]).exists():
        return f"https://{slug.split('/')[0]}.github.io/{slug.split('/')[1]}/"
    return "https://mehrlander.github.io/web-tools/"


# A WALKTHROUGH THAT CROSSES PAGES needs addresses the look kit can tell apart
# (lib/kits/look.js, matches()), and a framed toss has none: its page is a
# blob: URL, so every step reads as this page and a step on another one lands
# as a miss. So a link whose steps name a page opens as the tab (?top), and a
# step's page written as a path in this repository becomes that file's address
# at the link's ref: a page by the toss as the tab, a document by the data
# viewer, which has a real address of its own. Measured headless on 2026-10-22:
# Next went from the Map's Set tab to Showing and back, and Back returned.
def walk_steps(at):
    ll = look_link()
    m = re.search(r"(?:^|&)steps=([^&]*)", at or "")
    if not (ll and m):
        return None
    try:
        return ll.decode(m.group(1))
    except Exception:
        return None


def crosses(at):
    ll = look_link()
    return any(ll.address(s.get("at"))[0] for s in walk_steps(at) or [])


def is_page(path):
    return bool(re.search(r"\.html?$", path))


def walk_at(at, slug, pin):
    steps = walk_steps(at)
    if not steps:
        return at
    ll = look_link()
    for s in steps:
        page, anchor = ll.address(s.get("at"))
        if not page or re.match(r"([a-z][a-z0-9+.-]*:|[/?#])|pages/(toss-render|data-view)\.html", page):
            continue
        path, query, frag = re.match(r"([^?#]*)(?:\?([^#]*))?(?:#(.*))?$", page).groups()
        path = path + "index.html" if path.endswith("/") or not path else path
        if not (ROOT / path).is_file():
            continue
        if is_page(path):
            page = f"pages/toss-render.html?top&gh={slug}@{pin}:{path}" + (f"&{query}" if query else "")
        else:
            page = f"pages/data-view.html?src={slug}@{pin}:{path}"
        s["at"] = page + (f"#{frag}" if frag else "") + "!" + anchor
    return re.sub(r"(^|&)steps=[^&]*", lambda m: m.group(1) + "steps=" + look_link().encode(steps), at, count=1)


def quoted(path):
    return quote(path, safe="/@:._-~")


def address(case, page, sha, slug, view=None, at="", query="", entries=None, page_ref="", inner=""):
    sha, page_ref = short(sha), short(page_ref)
    # The subject's ref: the commit, with its branch ahead of it once main's
    # renderer reads that (pin_ready). Not the refs= entries, whose grammar
    # takes a plain ref.
    pin = f"{PIN_BRANCH}@{sha}" if PIN_BRANCH else sha
    if case in ("page", "app", "merge", "data") and crosses(at):
        at = walk_at(at, slug, pin)
        if case == "data":
            # The data route has no top mode that keeps a document's fragment,
            # so the walkthrough starts on the data viewer's own address.
            return (f"https://mehrlander.github.io/web-tools/pages/data-view.html"
                    f"?src={slug}@{pin}:{quoted(page)}#{at.lstrip('#')}")
    entries = [short_entry(e) for e in (entries or [])]
    base = renderer_base(slug)
    pretty = page[:-len("index.html")] if page.endswith("/index.html") else page
    frag = "#" + at.lstrip("#") if at else ""
    if case in ("page", "app", "merge", "data"):
        # The separator is written `%23` and the fragment's own `&` as `%26`;
        # the toss's one decode brings both back. A second raw `#` is not a
        # legal URL character, and the Claude app on an iPhone re-encodes a link
        # holding one, `%` included, so an intro arrived one decode short and
        # its card read "Swipe%20between%20sessions" (2026-10-22; the same link
        # with `%23` read cleanly). With no raw `#` left, the shell's own look
        # gate (lib/gh-boot.js lookOnDemand) reads the whole fragment, so a
        # page key after a raw `&` would surface as the shell's.
        frag = ("%23" + frag[1:].replace("%", "%25").replace("&", "%26")) if frag else ""
    if case == "page":
        # NO ?use= ON THE SHELL, and this is not a tidiness call: that link
        # crashes Safari's web process on an iPhone, every time, which is what
        # made every render link handed over on 2026-09-07/08 unusable.
        #
        # It is redundant to begin with. The `@{sha}` in the fragment already
        # pins the SUBJECT: toss-render injects use=<ref> into the framed page,
        # so the tossed page gets the branch's lib either way. The ?use= only
        # pins the SHELL, and what it changes there is HOW that shell's lib
        # arrives: gh-api.js fetched from raw.githubusercontent and imported
        # through a blob URL, then every module read from the GitHub contents
        # API, rather than the same modules imported from jsDelivr. The module
        # SET is identical either way; only the delivery differs.
        #
        # Why that is fatal is not yet established, and an earlier version of
        # this comment claimed it was the 4.5 MB dist/web-tools.js pre-build.
        # That was wrong: toss-render loads gh-api.js, alpineComponents/fab.js
        # and alpine-bundle.js by name and never touches the pre-build. The
        # measurement below stands on its own and does not depend on knowing
        # the mechanism.
        #
        # Measured on the device by matrix: shell pinned plus a frame dies
        # whatever the frame contains, including a twenty-line page that loads
        # nothing; the same pin with no frame survives; a frame with the shell
        # unpinned survives even with the subject pinned to the branch. Only
        # the intersection fails.
        # A route key opens the app on that view, joined with --query as on
        # the app case below.
        q = join_query([("view", view)], query)
        return f"{base}pages/toss-render.html#gh={slug}@{pin}:{quoted(page)}{q}{frag}"
    if case == "app":
        # The renderer is web-tools' own, on main, so no ?use= pins it; the
        # ref belongs to the framed repo and rides in the #gh= address, where
        # the app's embeds inherit it (home CLAUDE.md, "Render path").
        # A --query JOINS the view rather than opening a second '?' span, the
        # same way it joins the view on a page above: the framed page reads one query, so
        # `?view=sessions?tab=table` reaches it as a view named
        # `sessions?tab=table` and routes nowhere.
        q = join_query([("view", view)], query)
        return (f"https://mehrlander.github.io/web-tools/pages/toss-render.html"
                f"#gh={slug}@{pin}:{quoted(page)}{q}{frag}")
    if case == "merge":
        # The renderer is main's; the selection rides on ITS query as refs=, and
        # the page is addressed at the branch only when the page itself changed.
        sel = "&".join("refs=" + e for e in (entries or []))
        at_ref = f"@{PIN_BRANCH + '@' if PIN_BRANCH else ''}{page_ref}" if page_ref else ""
        vq = join_query([("view", view)], query)
        return (f"https://mehrlander.github.io/web-tools/pages/toss-render.html" + (f"?{sel}" if sel else "")
                + f"#gh={slug}{at_ref}:{quoted(page)}{vq}{frag}")
    if case == "renderer":
        return (f"{base}pages/toss-render.html#gh={slug}@{pin}:pages/toss-render.html"
                f"#gh={slug}@{pin}:{inner or 'pages/index.html'}")
    if case == "data":
        # The renderer's data route, on web-tools main whatever repo holds the
        # file: data-view.html reads the file at the ref in the address and
        # picks a mode by its content. A trailing #frag reaches the viewer page,
        # so a look link rides here as it does on a page.
        return (f"https://mehrlander.github.io/web-tools/pages/toss-render.html"
                f"#data={slug}@{pin}:{quoted(page)}{frag}")
    return ""


# DOCUMENTS AND DATA. The toss shows a Markdown file as a preview and a CSV or
# JSON file as a table, through its data route (#data=), so a branch that
# changed only a doc still has a 🥏 link. Until 2026-10-16 this script printed
# "No render link: nothing that renders changed" for one, and sessions handed
# over GitHub blob links instead: most of home's work is Markdown, so most of
# its links lost the frisbee. Which extensions count is the FAB guide's own
# routing list (DATA_EXT in lib/kits/guide-render.js), read rather than copied
# so a guide link and a printed link cannot route one file two ways; the
# literal is the fallback for a copy of this script fetched alone.
DATA_EXT_FALLBACK = ("md", "markdown", "csv", "tsv", "json", "txt", "log", "yml", "yaml")
DOC_CAP = 6
# Tracker boards, archived since tracker tasks were retired, are never the
# document a branch is about.
BOARD_FILES = ("board.md", "board.csv", "board-tags.csv")


def doc_exts():
    try:
        src = (Path(__file__).resolve().parents[1] / "lib/kits/guide-render.js").read_text(encoding="utf-8", errors="ignore")
        m = re.search(r"const DATA_EXT = \[([^\]]*)\]", src)
        if m:
            return tuple(re.findall(r"'([^']+)'", m.group(1)))
    except OSError:
        pass
    return DATA_EXT_FALLBACK


def framed_hit(p, fr):
    """Whether pick_framed already links this path through the app."""
    return any(p.startswith(x) for pre in fr["views"].values() for x in pre) or \
        bool(fr["dir"] and p.startswith(fr["dir"]))


def documents(paths, covered=()):
    exts, derived = doc_exts(), derived_paths()
    out = []
    for p in paths:
        name = p.rsplit("/", 1)[-1]
        if ("." not in name or name.rsplit(".", 1)[-1].lower() not in exts or name in BOARD_FILES
                or is_derived(p, derived) or p in covered or p.startswith("archive/")):
            continue
        out.append(p)
    return out


def with_documents(d, paths, at="", query=""):
    """Add the changed documents to a decision. Alone, they ARE the decision;
    beside a page or lib change, they are listed after its links."""
    if d["mechanism"] in ("unknown", "none-yet"):
        return d
    fr = frame()
    docs = documents(paths, {p for p in paths if framed_hit(p, fr)} if fr else ())
    if not docs:
        return d
    shown, rest = docs[:DOC_CAP], docs[DOC_CAP:]
    warn = d.get("warnings", [])
    if rest:
        warn.append(f"{len(rest)} more changed document(s) are not linked ("
                    + ", ".join(rest[:4]) + ("…" if len(rest) > 4 else "")
                    + "): pass --path <path> to link one.")
    if d["mechanism"] == "none-needed":
        return decision("data", [(p, None) for p in shown], d["sha"], d["repo"], hosted_ok(),
                        ["only documents or data changed, and the toss shows them through its data route "
                         "(#data=): Markdown as a preview, CSV and JSON as a table."],
                        warn, {"branch": d["branch"], "pushed": d["pushed"]}, at, query)
    d["documents"] = [{"page": p, "url": address("data", p, d["sha"], d["repo"])} for p in shown]
    d["why"].append("Each changed document listed after the page links opens through the data route (#data=).")
    if any(len(l["url"]) >= MCP_URL_CAP for l in d["documents"]):
        warn.append(f"a document link runs {MCP_URL_CAP}+ characters: fine in chat, literal text in an "
                    "MCP-written PR body or comment.")
    d["warnings"] = warn
    return d


# Does this page read its own location.hash? A mechanical stand-in for "does it
# need an address", and an advisory one: a page reading the hash for an optional
# deep link trips it too. Being told to check costs a glance; a link onto an
# empty form costs a round trip. Only a page routes at all: a document opens in
# the data viewer, and a Markdown file that MENTIONS location.hash is prose.
def routes_on_hash(page):
    if not page.endswith((".html", ".htm")):
        return False
    f = ROOT / page
    try:
        return "location.hash" in f.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return False


GLYPH = {"toss": "🥏"}
# What a toss can show: the keys of the toss row's `handles` in
# docs/showing-mechanisms.csv, which showing-pick.test.mjs holds to that row.
CASES = ("page", "app", "renderer", "data", "merge")


# LOOK LINKS (lib/kits/look.js): a page that loads the kit, or boots the
# loader that brings it on demand, lands on a place when its fragment asks, so
# the moment a link to it is handed over is the moment to say so, and to check
# any anchor the link already names. The anchor
# reading lives in python/look-link.py, imported rather than repeated; where
# that file is absent (this script fetched alone into another repo) the hint
# is simply not given.
LOOK_KEYS = ("show", "tap", "walkthrough", "steps", "intro")
# The keys that name a place on the page, which are the ones an anchor check
# reads; an intro is a message with no target.
ANCHORED = ("show", "tap", "walkthrough", "steps")
_look = []


def look_link():
    if not _look:
        mod = None
        f = Path(__file__).with_name("look-link.py")
        if f.exists():
            import importlib.util
            spec = importlib.util.spec_from_file_location("look_link", f)
            mod = importlib.util.module_from_spec(spec)
            try:
                spec.loader.exec_module(mod)
            except Exception:
                mod = None
        _look.append(mod)
    return _look[0]


def look_hints(subjects, at, warn):
    ll = look_link()
    if not ll:
        return []
    from urllib.parse import parse_qsl
    asked = dict(parse_qsl(at or "", keep_blank_values=True))
    keys = [k for k in ANCHORED if k in asked]
    hints = []
    for p, _ in subjects:
        try:
            info = ll.read_source(ROOT / p)
        except OSError:
            continue
        if not info["takes"]:
            continue
        if keys:
            steps = None
            if "steps" in asked:
                try:
                    steps = ll.decode(asked["steps"])
                except Exception:
                    warn.append(f"the look link's steps= cannot be read; make it with {look_cmd()} make {p} --steps '<json>'.")
                    continue
            for miss in ll.asked(info, show=asked.get("show"), tap=asked.get("tap"),
                                 walkthrough=asked.get("walkthrough"), steps=steps):
                warn.append(f"look link on {p}: {miss}, so the reader would get a \"not on this page\" card. "
                            f"Its anchors: {look_cmd()} anchors {p}")
        elif info["names"] or info["prefixes"] or info["walkthroughs"]:
            # Only a page that declares anchors gets the hint: every page that
            # boots the loader takes look links, and a hint on all of them
            # would be noise at every handover.
            names = sorted(info["names"])
            hints.append({"page": p, "anchors": names[:6], "more": max(0, len(names) - 6),
                          "prefixes": sorted(info["prefixes"]), "walkthroughs": sorted(info["walkthroughs"])})
    return hints


def look_cmd():
    f = Path(__file__).with_name("look-link.py")
    try:
        return "python3 " + os.path.relpath(f, Path.cwd())
    except ValueError:
        return "python3 " + str(f)


def decision(case, subjects, sha, slug, hosted, why, warn, facts, at="", query="", entries=None, page_ref="", inner=""):
    # A nested toss carries its address in the inner #gh=, so the renderer's
    # own hash routing is spoken for.
    if not at and case != "renderer":
        needs = [p for p, _ in subjects if routes_on_hash(p)]
        if needs:
            warn.append("these route on their own location.hash, so a link with no address opens "
                        "whatever they default to, which for a form-first page is the empty form ("
                        + ", ".join(needs[:4]) + ("…" if len(needs) > 4 else "")
                        + "): pass --at '<fragment>' to put an address on the link, e.g. "
                        "--at 'gh=owner/repo&pr=12' or --at 'id=2bf8fcae'. A page that routes "
                        "on a ?query instead takes --query 'view=sessions'.")
    links = [{"page": p, "view": v, "url": address(case, p, sha, slug, v, at, query, entries, page_ref, inner)} for p, v in subjects]
    look = look_hints(subjects, at, warn)
    # A link names its row of docs/showing-mechanisms.csv and, for a toss, its
    # case, a key of that row's `handles`; the other outcomes name themselves.
    toss = case in CASES
    d = {"mechanism": "toss" if toss else case, "case": case if toss else None, "sha": sha, "branch": facts["branch"], "pushed": facts["pushed"],
         "repo": slug, "links": links, "why": why, "warnings": warn, "look": look}
    if crosses(at) and case in ("page", "app", "merge"):
        why.append("the walkthrough's steps name pages, which a framed toss cannot tell apart, so the toss "
                   "carries ?top and each step's page is its address at this ref.")
        d = as_tab(d, asked=False)
    return warn_cap(d)


# Counted again after every pass that lengthens a link (?top, --refs), so the
# count names the links as printed rather than as first built.
CAP_WARNING = f" link(s) run {MCP_URL_CAP}+ characters"

def warn_cap(d):
    warn = d.setdefault("warnings", [])
    warn[:] = [w for w in warn if CAP_WARNING not in w]
    over = [l for l in d.get("links", []) if len(l["url"]) >= MCP_URL_CAP]
    if over:
        warn.append(f"{len(over)}{CAP_WARNING}: fine in chat, literal text in an "
                    "MCP-written PR body or comment. There, drop the link to the chat caption "
                    "(CONVERSATION.md's shortening ladder) rather than trimming the address by hand.")
    return d


def lines(d):
    out = []
    if d["mechanism"] == "none-yet":
        # NOT "no render link", which is the answer this case is most easily
        # mistaken for and the one that travels into a reply.
        out.append("Nothing committed yet, so there is nothing to link.")
    elif d["mechanism"] == "unknown":
        # The loudest case in the file, and deliberately not phrased as an
        # answer. "No render link" is what this used to print when the diff
        # failed, and it is indistinguishable from a real verdict.
        out.append("CANNOT TELL: the file list could not be read, so this is NOT "
                   "a \"nothing changed\" answer. Fix the read below and re-run.")
    elif d["mechanism"] == "none-needed":
        out.append("No render link: " + " ".join(d["why"]))
    else:
        g = GLYPH[d["mechanism"]]
        for l in d["links"]:
            via = f"  ({l['via']})" if l.get("via") and l["via"] != "declared route" else ""
            label = l["page"] + (f" ?view={l['view']}" if d.get("case") == "app" and l.get("view") else "")
            out.append(f"{g} [{label}]({l['url']}){via}")
        for l in d.get("documents", []):
            out.append(f"🥏 [{l['page']}]({l['url']})")
        out.append("why: " + " ".join(d["why"]))
        if d.get("carried"):
            out.append(f"({len(d['carried'])} more pages import the pre-build, so they LOAD the change "
                       "without rendering it: " + ", ".join(d["carried"][:4])
                       + ("…" if len(d["carried"]) > 4 else "") + ")")
        for h in d.get("look", []):
            more = [f"+{h['more']} more"] if h["more"] else []
            named = h["anchors"] + more + [x + "*" for x in h["prefixes"]]
            walkthroughs = f"; walkthroughs: {', '.join(h['walkthroughs'])}" if h["walkthroughs"] else ""
            make = f"{look_cmd()} make {h['page']} --show <anchor> --say '<why>'"
            out.append(f"look: {h['page']} takes look links, so the link can land on the place you mean "
                       f"(anchors: {', '.join(named)}{walkthroughs}). Rerun with --at \"$({make})\".")
    gone = d.get("deleted", [])
    pages = [p for p in gone if p.endswith((".html", ".htm"))]
    for kind, some in (("No render link: the branch deletes ", pages),
                       ("! no link, the branch deletes ", [p for p in gone if p not in pages])):
        if some:
            out.append(kind + ", ".join(some[:4]) + (f" and {len(some) - 4} more" if len(some) > 4 else "") + ".")
    for w in d["warnings"]:
        out.append("! " + w)
    return out


# A cross-repo selection belongs on the RENDERER's query, before the `#`:
# toss-render stamps window.__refs from its own location.search only, so a
# refs= inside the framed page's query (--query, after `#gh=`) never reaches
# the selection and the page reads the other repo at main. Seen 2026-10-03,
# when a page said "No proposals queued" about proposals filed on a branch
# (the snag refs-in-page-query-ignored-by-toss). --refs is that half, so
# the whole link still comes from one command.
def host_refs(d, refs, query):
    warn = d.setdefault("warnings", [])
    if "refs=" in (query or ""):
        warn.append("--query carries refs=, which reaches the framed page and not the renderer, so "
                    "the selection is ignored: pass it as --refs owner/repo@ref instead.")
    if not refs:
        return d
    sel = "&".join("refs=" + r for r in refs)
    for l in d.get("links", []):
        head, sep, frag = l["url"].partition("#")
        if not head.endswith("pages/toss-render.html") and "pages/toss-render.html?" not in head:
            warn.append(f"--refs rides only on a toss link, and {l['page']} is linked by "
                        f"the toss's {d.get('case')} case, which has no renderer to carry it.")
            continue
        l["url"] = head + ("&" if "?" in head else "?") + sel + sep + frag
    return d


# ?TOP: THE PAGE AS THE TAB ITSELF. toss-render writes the page over its own
# document instead of into a frame, so the page's title, icon, history and
# reload are the tab's (pages/toss-render.html, "TOP MODE"). In a frame, a
# page's pushState throws a SecurityError that the renderer's history-safe shim
# swallows, so Back skips every view the reader opened and leaves the preview;
# with ?top it walks them, measured headless on 2026-10-17. The flag
# leads the renderer's query, the form docs/showing-mechanisms.csv gives it.
#
# Set two ways: by the diff, when a page shell touches the tab (TOP_LEVEL
# above), and by --top, for a reader who wants the tab's behaviour from a
# change that does not touch it, such as Back across the app's views.
def as_tab(d, asked=True):
    warn = d.setdefault("warnings", [])
    case = d.get("case")
    if asked and case == "renderer":
        warn.append("--top cannot apply: a nested renderer is never the tab, and toss-render cannot "
                    "render itself at the top (docs/showing.md).")
        return d
    if case not in ("page", "merge", "app"):
        return d
    for l in d["links"]:
        head, sep, frag = l["url"].partition("#")
        l["url"] = (head.replace("toss-render.html?", "toss-render.html?top&", 1) if "?" in head
                    else head + "?top") + sep + frag
    d["top"] = True
    if asked:
        d.setdefault("why", []).append("--top asked for the tab: the toss carries ?top, so the page's title, "
                                       "icon, history and reload are the tab's, and Back walks its views.")
    return d


# ANY FILE, CHANGED OR NOT. The pick answers "what did this branch change";
# --path answers "link this file", at the commit --ref names. Until 2026-10-19
# a session built that link by hand from the toss grammar, and the one hint the
# script gave pointed at --files, a test hook that writes a zero commit.
def named(paths, ref, at="", query=""):
    facts = ref_facts(ref)
    sha, slug, exts = facts["sha"], repo_slug(), doc_exts()
    warn = [] if facts["pushed"] else ["HEAD is not pushed: every link below names a commit the renderer cannot fetch."]
    pages, docs = [], []
    for p in paths:
        name = p.rsplit("/", 1)[-1]
        if not (ROOT / p).exists():
            warn.append(f"{p} is not in this checkout, so the link may name nothing.")
        if p.endswith((".html", ".htm")):
            pages.append(p)
        elif "." in name and name.rsplit(".", 1)[-1].lower() in exts:
            docs.append(p)
        else:
            warn.append(f"{p} is neither a page nor a file the data route reads, so no link names it.")
    why = [f"--path names the file, so the link is to it at {short(sha)}, changed or not."]
    if pages:
        d = decision("page", [(p, None) for p in pages], sha, slug, True, why, warn, facts, at, query)
        if docs:
            d["documents"] = [{"page": p, "url": address("data", p, sha, slug)} for p in docs]
        return d
    if docs:
        return decision("data", [(p, None) for p in docs], sha, slug, True, why, warn, facts, at, query)
    return decision("none-needed", [], sha, slug, True, ["no named file is a page or a document."], warn, facts)


# THE APP ADDRESS FOR A DECLARED PAGE (inquiries/full-app-address-q2zvuy.md,
# question 4). A page this repo's `.web-tools.json` declares as an app view
# (`appView`) or a full app (`fullApp`) opens in the Web Tools app at
# `app/?app=<repo>@<ref>:<path>`, its own query in the fragment, and that address
# stays in the address bar; the toss address is what the app frames behind it.
# The owner set the principle on 2026-12-03: "we favor the short, clean version
# where we have a way to use it". An undeclared page keeps its toss link, and so
# does any link the app address cannot carry: a ?top toss (the app frames, so
# the page is never the tab), a --refs selection (it rides the renderer's own
# query) and an --at fragment (the app reads its fragment as the page's query,
# so a look link or a page's own hash would land on the app).
def declared_pages(base=None):
    """{path: slug} for the pages this repo's manifest declares as an app view or
    a full app, slug '' where none is declared. With `base`, a slug counts only
    where the base declares it too: the app resolves a slug from main's
    manifests, so a slug new on the branch would land on the estate."""
    def read(text):
        try:
            pages = json.loads(text).get("pages") or []
        except Exception:
            return {}
        out = {}
        for pg in pages:
            if (isinstance(pg, dict) and isinstance(pg.get("path"), str) and ":" not in pg["path"]
                    and (pg.get("appView") is True or pg.get("fullApp") is True)):
                out[pg["path"]] = out.get(pg["path"]) or (pg.get("slug") or "")
        return out
    try:
        here = read((ROOT / ".web-tools.json").read_text(encoding="utf-8"))
    except Exception:
        return {}
    if base:
        there = read(sh("git", "show", f"{base}:.web-tools.json", cwd=ROOT) or "")
        here = {p: (slug if slug and there.get(p) == slug else "") for p, slug in here.items()}
    return here


def app_address(d, at="", query="", refs=(), base=None):
    if d.get("case") not in ("page", "app") or d.get("top") or at or refs:
        return d
    declared = declared_pages(base)
    toss = "https://mehrlander.github.io/web-tools/pages/toss-render.html#gh="
    moved = []
    for l in d.get("links", []):
        if l["page"] not in declared or not l["url"].startswith(toss):
            continue
        target, _, q = l["url"][len(toss):].partition("?")
        slug = declared[l["page"]]
        if slug:
            # The ref is what follows the repo's `@` up to the path's `:`.
            ref = target.partition(":")[0].partition("@")[2]
            target = slug + ("@" + ref if ref else "")
        l["url"] = "https://mehrlander.github.io/web-tools/app/?app=" + target + ("#" + q if q else "")
        moved.append(l["page"])
    if moved:
        d.setdefault("why", []).append(
            ", ".join(moved) + (" is" if len(moved) == 1 else " are") + " declared in .web-tools.json, so the "
            "link is the app address, which stays in the address bar; the app frames the same toss behind it.")
    return d


def main():
    ap = argparse.ArgumentParser(description="Which render link shows this branch's changes.")
    ap.add_argument("--base", default="origin/main")
    ap.add_argument("--ref", default="HEAD")
    ap.add_argument("--files", help="comma-separated paths instead of a git diff (for tests)")
    ap.add_argument("--diff", help="a file holding diff text to scan for top-level-document calls, "
                                   "instead of reading git (for tests)")
    ap.add_argument("--at", default="", metavar="FRAG",
                    help="the page's own address, put on the link as a trailing #fragment "
                         "(e.g. --at 'gh=owner/repo&pr=12'). A page that routes on its own "
                         "hash opens on its empty form without one.")
    ap.add_argument("--query", default="", metavar="Q",
                    help="the addressed page's own ?query, for a page that routes on one rather "
                         "than on a hash (e.g. --query 'view=sessions'). Without it a link to such "
                         "a page opens whichever view it defaults to.")
    ap.add_argument("--intro", default="", metavar="TEXT",
                    help="a message the reader meets on arrival, before any look marker: what "
                         "changed and what to look at. Rides on the link as intro=, which "
                         "lib/kits/look.js draws as a card with no target")
    ap.add_argument("--refs", action="append", default=[], metavar="OWNER/REPO@REF[:PATH]",
                    help="a cross-repo selection for the renderer's own query (repeatable), e.g. "
                         "--refs mehrlander/home@<branch>; --query carries only the page's own parameters")
    ap.add_argument("--top", action="store_true",
                    help="open the toss as the tab itself (toss-render's ?top), so the page's title, icon, "
                         "history and reload are the tab's and Back walks its views. Set without asking "
                         "when a page shell's diff touches one of those, or when the FAB's own code changed.")
    ap.add_argument("--path", action="append", default=[], metavar="FILE",
                    help="link this file whether or not the branch changed it (repeatable): a page by its "
                         "toss, a document or data file by the data route, at --ref's commit")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--pin", choices=["yes", "no"], help="(for tests) treat main's renderer as reading the branch@commit form, or not, instead of asking git")
    ap.add_argument("--branch", default="", help="(for tests, with --files) the branch a link names beside its commit")
    ap.add_argument("--overlay", choices=["yes", "no"], help="(for tests) treat main's renderer as reading refs= path entries, or not, instead of asking git")
    ap.add_argument("--main-changed", default="", help="(for tests, with --files) the files main changed since the branch point")
    ap.add_argument("--removed", default="", help="(for tests, with --files) the files the branch deletes or renames")
    ap.add_argument("--behind", type=int, default=0, help="(for tests, with --files) how many commits the branch lags main")
    ap.add_argument("--root", help="the checkout to read (default: the git toplevel of the current "
                                   "directory, else this repo); another repo's pages come from its "
                                   ".web-tools.json `showing` block")
    a = ap.parse_args()
    global ROOT, PIN_BRANCH
    if a.intro:
        # First in the fragment, ahead of a page's own address keys, so a reader
        # of the raw link meets it where the page will.
        a.at = "intro=" + quote(a.intro.strip(), safe="") + ("&" + a.at.lstrip("#") if a.at else "")
    if a.root:
        ROOT = Path(a.root).resolve()
    else:
        top = sh("git", "rev-parse", "--show-toplevel", cwd=Path.cwd())
        if top:
            ROOT = Path(top)
    diff = Path(a.diff).read_text(encoding="utf-8") if a.diff else None
    branch = a.branch if a.files is not None else branch_of(a.ref)
    if branch and pin_ready(a.base, a.files is None, None if a.pin is None else a.pin == "yes"):
        PIN_BRANCH = branch
    if a.path:
        d = named(a.path, a.ref, a.at, a.query)
    elif a.files is not None:
        # A stated file set pins the SHA too, so a test's expected output does
        # not move with the branch.
        paths = [p for p in a.files.split(",") if p]
        d = pick(paths, a.base, "0" * 40, use_git=False, diff=diff, at=a.at, query=a.query,
                 overlay=None if a.overlay is None else a.overlay == "yes",
                 lag=[x for x in a.main_changed.split(",") if x], removed=[x for x in a.removed.split(",") if x],
                 behind=a.behind)
        d = with_documents(d, paths, a.at, a.query)
    else:
        try:
            gone = deleted(a.base, a.ref)
            paths = [p for p in changed(a.base, a.ref) if p not in gone]
            if gone and not paths:
                facts = ref_facts(a.ref)
                d = decision("none-needed", [], facts["sha"], repo_slug(), hosted_ok(),
                             ["the branch deletes files and changes no other."], [], facts)
            else:
                d = pick(paths, a.base, a.ref, diff=diff, at=a.at, query=a.query,
                         overlay=None if a.overlay is None else a.overlay == "yes")
                d = with_documents(d, paths, a.at, a.query)
            if gone:
                d["deleted"] = sorted(gone)
        except GitFailed as e:
            facts = ref_facts(a.ref)
            d = decision("unknown", [], facts["sha"], repo_slug(), hosted_ok(),
                         [], [diff_remedy(e, a.base, a.ref)], facts)
    # The app routes on its own address, and a framed preview drops every
    # history entry it writes, so Back leaves the preview instead of walking
    # the app's views (PR #966). A link to the app is therefore a ?top link.
    if (not d.get("top") and repo_slug() == "mehrlander/web-tools"
            and any(l.get("page") == "app/index.html" for l in d.get("links", []))):
        d = as_tab(d, asked=False)
        if d.get("top"):
            d.setdefault("why", []).append("app/index.html routes on its address, so the toss carries ?top: "
                                           "Back walks the app's views as it does in the deployed app.")
    if a.top and not d.get("top"):
        d = as_tab(d)
    why_not = manifest()[1]
    if why_not:
        d.setdefault("warnings", []).append(".web-tools.json could not be read, so a page an app frames is linked "
                                            "on its own: " + why_not)
    d = app_address(d, a.at, a.query, a.refs, None if a.files is not None or a.path else a.base)
    d = warn_cap(host_refs(d, a.refs, a.query))
    print(json.dumps(d, indent=2) if a.json else "\n".join(lines(d)))
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    sys.exit(main())
