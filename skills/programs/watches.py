"""What a declared program watches, as (repository, path) pairs: the Python reader.

A program's declaration (`programs[]` in a repository's .web-tools.json) lists
the files it watches under `watches`. An entry is a path relative to the
declaring repository's root, or `owner/repo:path` for a path in another
repository; an entry ending in / covers everything under it. A declaration's
optional `repo` (owner/repo) is where an unqualified entry points instead of
the declaring repository, so a declaration kept in one repository about files
in another need not prefix every entry. `governs`, the
field's earlier name, is read as a deprecated alias when `watches` is absent.
lib/kits/repo-address.js (RepoAddress.watches) is the JavaScript reader of the
same declaration.

Declarations are read across checkouts: the one a path sits in and the
checkouts beside it, so a program declared in one repository can watch files in
another. Each checkout is known by its origin's owner/repo, or by its folder's
name when it has no origin; where two checkouts beside each other have one
origin (a worktree beside its main checkout), the one asked about wins, then
the one whose folder is the repository's name.

Imported by skills/hooks/program-files.sh, skills/hooks/doc-route.py and
skills/programs/program.py from this folder (the plugin carries skills/ as its
root, so hooks/ and programs/ sit side by side there too), and by
python/doc-catalog.py and python/progress-digest.py through ../skills/programs.
"""
import json
import os
import re
import subprocess

# owner/repo[@ref]:path, as python/repo_address.py and lib/kits/repo-address.js
# read it. A ':' cannot appear in a git ref, so the split is unambiguous; a ref
# is accepted and ignored, since a watched path is watched on the default branch.
ADDR_RE = re.compile(r"^([\w.-]+/[\w.-]+?)(?:@([^:]+))?:(.+)$", re.ASCII)


def entries(prog):
    """The declaration's raw entries: `watches`, else the deprecated `governs`."""
    if not isinstance(prog, dict):
        return []
    raw = prog.get("watches") if "watches" in prog else prog.get("governs")
    return [e for e in raw or [] if isinstance(e, str) and e] if isinstance(raw, list) else []


def resolve(entry, repo):
    """One entry -> (repo slug, path); an unqualified entry is in `repo`."""
    m = ADDR_RE.match(entry.strip())
    return (m.group(1), m.group(3)) if m else (repo, entry)


REPO_RE = re.compile(r"^[\w.-]+/[\w.-]+$", re.ASCII)


def home(prog, repo):
    """Where an unqualified entry points: the declaration's `repo`, else `repo`."""
    r = prog.get("repo") if isinstance(prog, dict) else None
    return r if isinstance(r, str) and REPO_RE.match(r) else repo


def watched(prog, repo):
    """The declaration's entries as (repo slug, path) pairs, `repo` declaring it."""
    base = home(prog, repo)
    return [resolve(e, base) for e in entries(prog)]


def covers(entry_path, rel):
    """Whether a watched path covers `rel`: the same path, or a folder holding it."""
    return rel == entry_path.rstrip("/") or (entry_path.endswith("/") and rel.startswith(entry_path))


def match(pairs, repo, rel):
    """The watched path in `pairs` that covers (repo, rel) most closely, or None."""
    hits = [p for r, p in pairs if r == repo and covers(p, rel)]
    return max(hits, key=len) if hits else None


# The repository a declaring repository's programs were declared in before.
# PR #1874 moved the program folders and their declarations from web-tools to
# web-tools-private; the notes store is append-only, so a note addressed to a
# charter's old public address still belongs to that charter.
# lib/alpineComponents/program.js (CHARTER_MOVED_FROM) holds the same alias.
CHARTER_MOVED_FROM = {"mehrlander/web-tools-private": "mehrlander/web-tools"}


def charters(prog, repo):
    """Every address a note on the program's charter may carry, the current one
    first: README.md of its folder (`path`) and of each folder `formerly` names,
    in the declaring repository `repo` and in the one CHARTER_MOVED_FROM gives."""
    if not isinstance(prog, dict):
        return []
    folders = [prog.get("path"), *(prog.get("formerly") or [])]
    folders = [f.strip("/") for f in folders if isinstance(f, str) and f.strip("/")]
    repos = [repo, *([CHARTER_MOVED_FROM[repo]] if repo in CHARTER_MOVED_FROM else [])]
    return [f"{r}:{f}/README.md" for r in repos for f in folders]


def slug(root):
    """A checkout's owner/repo from its origin, else its folder's name."""
    try:
        url = subprocess.run(["git", "-C", root, "remote", "get-url", "origin"],
                             capture_output=True, text=True).stdout.strip()
    except OSError:
        url = ""
    m = re.search(r"([\w.-]+)/([\w.-]+?)(?:\.git)?/?$", url)
    return f"{m.group(1)}/{m.group(2)}" if m else os.path.basename(os.path.normpath(root))


def programs_of(root):
    """The `programs` list a checkout's .web-tools.json declares, or []."""
    try:
        with open(os.path.join(root, ".web-tools.json"), encoding="utf-8") as fh:
            progs = json.load(fh).get("programs")
    except (OSError, ValueError, AttributeError):
        return []
    return [p for p in progs if isinstance(p, dict)] if isinstance(progs, list) else []


def _sibling_roots(root):
    """Candidate parent directories that hold sibling checkouts (flat or canonical `<repo>/main`)."""
    parent = os.path.dirname(root)
    parents = [parent]
    base = os.path.basename(root)
    pbase = os.path.basename(parent)
    if base == "main":
        estate = os.path.dirname(parent)
        if estate and estate != parent:
            parents.append(estate)
    elif pbase == "worktrees":
        estate = os.path.dirname(os.path.dirname(parent))
        if estate and estate != parent:
            parents.append(estate)
    seen = set()
    candidates = []
    for base_dir in parents:
        try:
            names = sorted(os.listdir(base_dir))
        except OSError:
            continue
        for name in names:
            for d in (os.path.join(base_dir, name), os.path.join(base_dir, name, "main")):
                if d not in seen and os.path.isdir(d):
                    seen.add(d)
                    candidates.append((name, d))
    return candidates


def checkouts(root):
    """{slug: path} for `root` and each checkout beside it that declares
    programs; `root` wins its own slug."""
    root = os.path.abspath(root)
    found = {slug(root): root}
    for name, d in _sibling_roots(root):
        if d == root or not os.path.exists(os.path.join(d, ".git")) or not programs_of(d):
            continue
        s = slug(d)
        if s not in found or (found[s] != root and name == s.split("/")[-1]):
            found[s] = d
    return found


def sibling(root, repo):
    """The checkout of `repo` (owner/repo) at or beside `root`, or None."""
    root = os.path.abspath(root)
    if slug(root) == repo:
        return root
    short = repo.split("/")[-1]
    parent = os.path.dirname(root)
    for d in (
        os.path.join(parent, short),
        os.path.join(parent, short, "main"),
        os.path.join(os.path.dirname(parent), short, "main"),
        os.path.join(os.path.dirname(os.path.dirname(parent)), short, "main"),
    ):
        if os.path.isdir(d) and slug(d) == repo:
            return d
    return checkouts(root).get(repo)


def declarations(root):
    """[(slug, checkout, program)] for every program declared at or beside `root`,
    `root`'s first."""
    return [(s, d, p) for s, d in checkouts(root).items() for p in programs_of(d)]


def watcher(root, repo, rel):
    """The (slug, checkout, program) whose watched path covers (repo, rel) most
    closely, among the declarations at or beside `root`, or None."""
    best = None
    for s, d, p in declarations(root):
        if p.get("status") == "proposed" or not p.get("name"):
            continue
        hit = match(watched(p, s), repo, rel)
        if hit is not None and (best is None or len(hit) > len(best[0])):
            best = (hit, (s, d, p))
    return best[1] if best else None
