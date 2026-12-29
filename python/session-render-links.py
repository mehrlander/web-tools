#!/usr/bin/env python3
"""session-render-links.py - the render lines a reply carries for this session's branches.

A session works on one branch name in each repo it touches, and each checkout
sits beside the others under the project root. A branch whose pull request
merged with no commits since is left out, as is a checkout whose branch has no
commits origin/main lacks.

It prints, for a branch that changed a page (an .html file), showing.py's link
for each page, so that a reply after a page change can carry it, and a `No
render link:` line for each change no link reaches (commits not pushed to
GitHub, and whatever showing.py says no link reaches, such as a shell change to
the top-level document or a file list it could not read).
In the common case, a branch that changed no page and is fully pushed, it
prints nothing. showing.py's other links and working notes print with --each
and --notes.

    python3 python/session-render-links.py            # page links and No render link lines
    python3 python/session-render-links.py --each     # showing's links, one per line
    python3 python/session-render-links.py --notes    # plus showing's notes
    python3 python/session-render-links.py --json     # [{repo, slug, branch, merged, unpushed, lines, notes}]
    python3 python/session-render-links.py --root DIR # the folder holding the checkouts

Whether a branch's pull request merged is asked of GitHub on each run.
SESSION_RENDER_LINKS_NO_GH set to 1 skips that, every branch then counting as
unmerged (the tests).

A single checkout, a look link (--at) or an arbitrary file (--path) is
showing.py's job; run it directly for those.
"""

import json
import os
import re
import subprocess
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from web_tools_workspace_paths import discover_checkouts, estate_root, repository_name  # noqa: E402

SHOWING = Path(__file__).resolve().parent / "showing.py"
NOTE = re.compile(r"^(why: |look: |! |\()")
# What showing.py prints when no link reaches a change; these pass through.
UNREACHED = re.compile(r"^(No render link: |CANNOT TELL: )")
# The repositories whose merge state was not asked, since `gh` is not installed.
NO_GH = []
# A showing.py link line whose label is a page.
PAGE_LINK = re.compile(r"^\S+ \[[^\]]*\.html\b[^\]]*\]\(")


def git(cwd, *args):
    r = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    return r.stdout.strip() if r.returncode == 0 else None


def project_root():
    top = git(Path.cwd(), "rev-parse", "--show-toplevel")
    return estate_root(Path(top)) if top else Path.cwd()


def gits(calls):
    """git(cwd, *args) for each (cwd, args) in calls, run side by side."""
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
    {checkout, branch, head, url}, and the checkouts git gave no count for."""
    rows = []
    for d in discover_checkouts(root):
        r = refs_of(d)
        if r is None:  # detached, a symbolic oddity, or files git reads differently: ask git
            refs, url = gits([(d, ("rev-parse", "--abbrev-ref", "HEAD", "HEAD")),
                              (d, ("config", "--get", "remote.origin.url"))])
            branch, _, head = (refs or "").partition("\n")
            r = (branch, head.strip(), None, url)
        branch, head, _, url = r
        if branch and branch not in ("HEAD", "main", "master") and head:
            rows.append({"checkout": d, "branch": branch, "head": head, "url": url})
    counts = gits([(f["checkout"], ("rev-list", "--count", "origin/main..HEAD")) for f in rows])
    # No count at all (no origin/main here, or git too slow) is not a count of none.
    return ([f for f, n in zip(rows, counts) if n and n != "0"],
            [f["checkout"] for f, n in zip(rows, counts) if not n])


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
    try:
        r = subprocess.run(["gh", "api", "-X", "GET", f"repos/{slug}/pulls",
                            "-f", f"head={owner}:{branch}", "-f", "state=all", "-f", "per_page=1"],
                           capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=20)
    except (OSError, subprocess.TimeoutExpired) as e:
        if isinstance(e, FileNotFoundError):
            NO_GH.append(slug)
        return False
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


def branches(root):
    """Each active checkout as {checkout, repo, slug, branch, head}, no network,
    and the names of those that could not be compared with origin/main."""
    ahead, unknown = scan(root)
    return [{"checkout": f["checkout"], "repo": repository_name(f["checkout"]), "slug": slug_from(f["url"]),
             "branch": f["branch"], "head": f["head"]} for f in ahead], [repository_name(d) for d in unknown]


def main():
    import argparse
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--root", help="the folder holding the checkouts (default: the parent of "
                                   "the current checkout, or the current folder)")
    ap.add_argument("--each", action="store_true", help="print showing.py's links one per line, "
                                                       "as before the one link")
    ap.add_argument("--notes", action="store_true", help="also print showing.py's why:, look: and ! lines")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    root = Path(a.root).resolve() if a.root else project_root()
    ahead, unknown = branches(root)
    found = [dict(f, merged=bool(f["slug"] and merged(f["slug"], f["branch"], f["head"]))) for f in ahead]
    for f in found:
        checkout = f.pop("checkout")
        f.pop("head")
        f["unpushed"] = unpushed(checkout, f["branch"])
        plain = not (a.json or a.each)
        f["lines"], f["notes"] = ([], []) if f["merged"] and plain else showing(checkout)
        f["pages"] = bool(git(checkout, "diff", "--name-only", "-z", "--diff-filter=d", "origin/main...HEAD",
                              "--", "*.html"))

    # On stderr beside the JSON, which a program reads.
    said = sys.stderr if a.json else sys.stdout
    if unknown:
        print("CANNOT TELL: git gave no count of commits past origin/main in " + ", ".join(unknown)
              + ", as where a checkout has no origin/main.", file=said)
    if NO_GH:
        print("`gh` is not installed, so a merged branch is listed as if it were not.", file=said)
    if a.json:
        print(json.dumps(found, indent=2, ensure_ascii=False))
        return
    if not found and not unknown:
        print("No render link: no checkout under " + str(root) + " has commits origin/main lacks.")
    if not found:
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
            print(f"No render link: {f['repo']}@{f['branch']} has no GitHub origin, so no link can show it.")
            f["lines"] = [l for l in f["lines"] if UNREACHED.match(l)]
        elif f["unpushed"]:
            k = f["unpushed"]
            print(f"No render link: {tag(f)}{k} commit{'s' * (k != 1)} on {f['branch']} "
                  "not pushed, so its links show the branch without them.")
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
