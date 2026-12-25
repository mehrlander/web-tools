#!/usr/bin/env python3
"""session-render-links.py - the render lines a reply carries for this session's branches.

A session works on one branch name in each repo it touches, and each checkout
sits beside the others under the project root. The Web Tools app's Branches
view opens as a swipe deck on exactly those branches
(?view=branches&branches=owner/repo@branch,...), each card a branch-brief with
its file-review diffs. That deck is no longer a line of this script's output:
the session detail caption carries it as its 🌿N mark
(skills/hooks/session-detail-caption.py), built by branch_mark() below, so it
rides every reply without a closing link of its own. A branch whose pull
request merged with no commits since is left out, as is a checkout whose
branch has no commits origin/main lacks.

What this prints is what the caption cannot carry: a `No render link:` line
for each change the deck cannot reach (commits not pushed to GitHub, and
whatever showing.py says no link reaches, such as a shell change to the
top-level document or a file list it could not read), and, for a branch that
changed a page (an .html file), showing.py's link for each page, so that a
reply after a page change still has the render link reply-check.py asks for.
In the common case, a branch that changed no page and is fully pushed, it
prints nothing. showing.py's other links and working notes print with --each
and --notes.

    python3 python/session-render-links.py            # page links and No render link lines
    python3 python/session-render-links.py --each     # showing's links, one per line
    python3 python/session-render-links.py --notes    # plus showing's notes
    python3 python/session-render-links.py --json     # [{repo, slug, branch, merged, unpushed, lines, notes}]
    python3 python/session-render-links.py --root DIR # the folder holding the checkouts
    python3 python/session-render-links.py --refresh-merged   # refresh the merged cache only

THE MERGED CACHE. Whether a branch's pull request merged is a GitHub question,
and the caption runs on every prompt, so it never asks: it reads the verdicts
this script keeps in a small JSON file under the temp directory, keyed by
owner/repo@branch with the head they were taken at, and starts this script
with --refresh-merged in the background when one is missing or stale. A
merged verdict for a head is final; an unmerged one is asked again after
MERGED_TTL seconds. SESSION_RENDER_LINKS_NO_GH set to 1 skips GitHub
altogether, every branch then counting as unmerged (the tests).

A single checkout, a look link (--at) or an arbitrary file (--path) is
showing.py's job; run it directly for those.
"""

import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from web_tools_workspace_paths import discover_checkouts, estate_root, repository_name  # noqa: E402

SHOWING = Path(__file__).resolve().parent / "showing.py"
APP = "https://mehrlander.github.io/web-tools/app/"
NOTE = re.compile(r"^(why: |look: |! |\()")
# What showing.py prints when no link reaches a change; these pass through.
UNREACHED = re.compile(r"^(No render link: |CANNOT TELL: )")
# A showing.py link line whose label is a page: what reply-check.py accepts.
PAGE_LINK = re.compile(r"^\S+ \[[^\]]*\.html\b[^\]]*\]\(")
MERGED_TTL = 300


def git(cwd, *args):
    r = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    return r.stdout.strip() if r.returncode == 0 else None


def project_root():
    top = git(Path.cwd(), "rev-parse", "--show-toplevel")
    return estate_root(Path(top)) if top else Path.cwd()


def gits(calls):
    """git(cwd, *args) for each (cwd, args) in calls, run side by side, since the
    caption calls this on every prompt."""
    runs = []
    for cwd, args in calls:
        try:
            runs.append(subprocess.Popen(["git", *args], cwd=cwd, stdout=subprocess.PIPE,
                                         stderr=subprocess.DEVNULL))
        except OSError:
            runs.append(None)
    out = []
    for r in runs:
        try:
            text = r.communicate(timeout=10)[0].decode("utf-8", "replace").strip() if r else None
            out.append(text if r and r.returncode == 0 else None)
        except subprocess.TimeoutExpired:
            r.kill()
            out.append(None)
    return out


def read(path):
    try:
        with open(path, encoding="utf-8") as fh:
            return fh.read()
    except OSError:
        return None


def refs_of(checkout):
    """(branch, head, origin/main, origin url) from the checkout's git files,
    with no git process, or None where the files do not say plainly."""
    git_dir = Path(checkout) / ".git"
    if git_dir.is_file():
        pointer = (read(git_dir) or "").strip()
        if not pointer.startswith("gitdir:"):
            return None
        git_dir = (Path(checkout) / pointer[7:].strip()).resolve()
    common = git_dir
    pointer = read(git_dir / "commondir")
    if pointer:
        common = (git_dir / pointer.strip()).resolve()
    head = (read(git_dir / "HEAD") or "").strip()
    if not head.startswith("ref: refs/heads/"):
        return None
    packed = {}
    for row in (read(common / "packed-refs") or "").splitlines():
        sha, _, name = row.partition(" ")
        if name and not row.startswith(("#", "^")):
            packed[name] = sha

    def resolve(ref):
        return ((read(common / ref) or "").strip() or packed.get(ref) or None)

    url, section = None, None
    for row in (read(common / "config") or "").splitlines():
        row = row.strip()
        if row.startswith("["):
            section = row
        elif section == '[remote "origin"]' and row.replace(" ", "").startswith("url="):
            url = row.split("=", 1)[1].strip()
    return head[16:], resolve(head[5:]), resolve("refs/remotes/origin/main"), url


def scan(root):
    """Each checkout under root whose branch has commits origin/main lacks, as
    {checkout, branch, head, url}. The caption calls this on every prompt, so
    branch, head and origin are read from the git files, and the ahead count is
    kept per (head, origin/main) pair in the temp folder: once a pair is
    counted, a prompt starts no git process at all."""
    dirs = discover_checkouts(root)
    memo_path = cache_path().with_name("ahead.json")
    try:
        memo = json.loads(memo_path.read_text(encoding="utf-8"))
        memo = memo if isinstance(memo, dict) else {}
    except (OSError, ValueError):
        memo = {}
    rows, ask = [], []
    for d in dirs:
        r = refs_of(d)
        if r is None:  # detached, a symbolic oddity, or files git reads differently: ask git
            refs, url = gits([(d, ("rev-parse", "--abbrev-ref", "HEAD", "HEAD")),
                              (d, ("config", "--get", "remote.origin.url"))])
            branch, _, head = (refs or "").partition("\n")
            r = (branch, head.strip(), None, url)
        branch, head, origin, url = r
        if not branch or branch in ("HEAD", "main", "master") or not head:
            continue
        key = f"{head}..{origin}" if origin else None
        rows.append((d, branch, head, url, key))
        if key not in memo:
            ask.append((d, key))
    counts = gits([(d, ("rev-list", "--count", "origin/main..HEAD")) for d, _ in ask])
    learned = {key: n for (_, key), n in zip(ask, counts) if key and n is not None}
    if learned:
        memo.update(learned)
        try:
            memo_path.parent.mkdir(parents=True, exist_ok=True)
            tmp = memo_path.with_suffix(".tmp%d" % os.getpid())
            tmp.write_text(json.dumps(dict(list(memo.items())[-500:])), encoding="utf-8")
            os.replace(tmp, memo_path)
        except OSError:
            pass
    unkeyed = {d: n for (d, key), n in zip(ask, counts) if not key}
    found = []
    for d, branch, head, url, key in rows:
        ahead = memo.get(key) if key else unkeyed.get(d)
        if ahead and ahead != "0":
            found.append({"checkout": d, "branch": branch, "head": head, "url": url})
    return found


def active(root):
    """Checkouts under root whose branch has commits origin/main lacks, by name."""
    return [(f["checkout"], f["branch"]) for f in scan(root)]


def showing(checkout):
    r = subprocess.run([sys.executable, str(SHOWING), "--root", str(checkout)],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    text = r.stdout.strip() or ("CANNOT TELL: showing.py failed here: " + r.stderr.strip()[-300:])
    rows = text.splitlines()
    return [l for l in rows if not NOTE.match(l)], [l for l in rows if NOTE.match(l)]


def slug_from(url):
    """owner/repo from an origin URL, or None."""
    m = re.search(r"([^/:]+)/([^/]+?)(?:\.git)?/?$", url or "")
    return m.group(1) + "/" + m.group(2) if m else None



def merged(slug, branch, head):
    """Whether the branch's latest pull request merged with HEAD as its head,
    so the branch holds nothing unlanded. Unknown (no gh, no network) is False:
    a branch left in is a slide too many, one left out is work unshown."""
    if os.environ.get("SESSION_RENDER_LINKS_NO_GH") == "1":
        return False
    owner = slug.split("/")[0]
    r = subprocess.run(["gh", "api", "-X", "GET", f"repos/{slug}/pulls",
                        "-f", f"head={owner}:{branch}", "-f", "state=all", "-f", "per_page=1"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    try:
        pr = (json.loads(r.stdout) or [None])[0] if r.returncode == 0 else None
    except ValueError:
        return False
    return bool(pr and pr.get("merged_at") and pr.get("head", {}).get("sha") == head)


def unpushed(checkout, branch):
    """Commits on HEAD that origin/<branch> lacks; all of them when it has none."""
    if not git(checkout, "rev-parse", "--verify", "-q", "refs/remotes/origin/" + branch):
        return int(git(checkout, "rev-list", "--count", "origin/main..HEAD") or 0)
    return int(git(checkout, "rev-list", "--count", "origin/" + branch + "..HEAD") or 0)


def cache_path():
    """The merged cache, under tempfile.gettempdir()'s answer, read from the
    environment first since importing tempfile costs the caption a few ms."""
    for name in ("TMPDIR", "TEMP", "TMP"):
        if os.path.isdir(os.environ.get(name) or ""):
            return Path(os.environ[name]) / "session-render-links" / "merged.json"
    import tempfile
    return Path(tempfile.gettempdir()) / "session-render-links" / "merged.json"


def load_cache():
    try:
        data = json.loads(cache_path().read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def save_cache(verdicts):
    """Merge {key: {head, merged, at}} into the cache file, written whole."""
    data = load_cache()
    data.update(verdicts)
    path = cache_path()
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp%d" % os.getpid())
        tmp.write_text(json.dumps(data), encoding="utf-8")
        os.replace(tmp, path)
    except OSError:
        pass


def branches(root):
    """Each active checkout as {checkout, repo, slug, branch, head}, no network."""
    return [{"checkout": f["checkout"], "repo": repository_name(f["checkout"]), "slug": slug_from(f["url"]),
             "branch": f["branch"], "head": f["head"]} for f in scan(root)]


def refresh_merged(found):
    """Ask GitHub for each branch's verdict, and keep it in the cache."""
    now = time.time()
    verdicts = {}
    for f in found:
        if f["slug"]:
            f["merged"] = merged(f["slug"], f["branch"], f["head"])
            verdicts[f["slug"] + "@" + f["branch"]] = {"head": f["head"], "merged": f["merged"], "at": now}
    if verdicts and os.environ.get("SESSION_RENDER_LINKS_NO_GH") != "1":
        save_cache(verdicts)
    return found


def deck_link(found):
    """The Branches deck as (number of branches, URL), or None when no branch is left to show."""
    shown = [f for f in found if f["slug"] and not f.get("merged")]
    if not shown:
        return None
    specs = list(dict.fromkeys(f["slug"] + "@" + f["branch"] for f in shown))
    return len(specs), f"{APP}?view=branches&branches={','.join(specs)}"


def branch_mark(root, refresh=True):
    """The caption's 🌿N mark, as `[🌿N](deck URL)`, or "" with no branch to show.
    Git only: merged verdicts come from the cache, and a missing or stale one
    starts `--refresh-merged` in the background rather than waiting on GitHub."""
    found = branches(estate_root(Path(root)))
    cache, now, stale = load_cache(), time.time(), False
    for f in found:
        hit = cache.get(f"{f['slug']}@{f['branch']}") if f["slug"] else None
        fresh = isinstance(hit, dict) and hit.get("head") == f["head"]
        f["merged"] = bool(fresh and hit.get("merged"))
        if f["slug"] and not (fresh and (hit.get("merged") or now - float(hit.get("at") or 0) < MERGED_TTL)):
            stale = True
    if stale and refresh and os.environ.get("SESSION_RENDER_LINKS_NO_GH") != "1":
        try:
            subprocess.Popen([sys.executable, str(Path(__file__).resolve()), "--refresh-merged",
                              "--root", str(root)], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                             stderr=subprocess.DEVNULL, start_new_session=True)
        except OSError:
            pass
    deck = deck_link(found)
    return f"[🌿{deck[0]}]({deck[1]})" if deck else ""


def main():
    import argparse
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--root", help="the folder holding the checkouts (default: the parent of "
                                   "the current checkout, or the current folder)")
    ap.add_argument("--each", action="store_true", help="print showing.py's links one per line, "
                                                       "as before the one link")
    ap.add_argument("--notes", action="store_true", help="also print showing.py's why:, look: and ! lines")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--refresh-merged", action="store_true",
                    help="only refresh the merged cache the caption's 🌿 mark reads, printing nothing")
    a = ap.parse_args()
    root = Path(a.root).resolve() if a.root else project_root()
    root = estate_root(root) if a.refresh_merged else root

    found = [dict(f, merged=False) for f in branches(root)]
    refresh_merged(found)
    if a.refresh_merged:
        return
    for f in found:
        checkout = f.pop("checkout")
        f.pop("head")
        f["unpushed"] = unpushed(checkout, f["branch"])
        f["lines"], f["notes"] = showing(checkout)
        f["pages"] = bool(git(checkout, "diff", "--name-only", "-z", "--diff-filter=d", "origin/main...HEAD",
                              "--", "*.html"))

    if a.json:
        print(json.dumps(found, indent=2, ensure_ascii=False))
        return
    if not found:
        print("No render link: no checkout under " + str(root) + " has commits origin/main lacks.")
        return
    many = len(found) > 1
    tag = lambda f: (f["repo"] + ": ") if many else ""
    if a.each:
        for f in found:
            for l in f["lines"]:
                if many:
                    l = re.sub(r"\[", "[" + f["repo"] + ": ", l, count=1) if "](" in l else f["repo"] + ": " + l
                print(l)
            if a.notes:
                for n in f["notes"]:
                    print(("  " if many else "") + n)
        return
    for f in found:
        if f["merged"]:
            continue
        if not f["slug"]:
            print(f"No render link: {f['repo']}@{f['branch']} has no GitHub origin, so the deck cannot read it.")
        elif f["unpushed"]:
            k = f["unpushed"]
            print(f"No render link: {tag(f)}{k} commit{'s' * (k != 1)} on {f['branch']} "
                  "not pushed, so the deck and the page links show the branch without them.")
        for l in f["lines"]:
            if UNREACHED.match(l) or (f["pages"] and PAGE_LINK.match(l)):
                print(tag(f) + l)
        if a.notes:
            for n in f["notes"]:
                print(tag(f) + n)
    if all(f["merged"] for f in found):
        print("No render link: every branch ahead of main has a merged pull request.")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    main()
