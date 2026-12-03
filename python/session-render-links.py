#!/usr/bin/env python3
"""session-render-links.py - the render link a reply closes with, for every branch this session has.

A session works on one branch name in each repo it touches, and each checkout
sits beside the others under the project root. This prints ONE link: the Web
Tools app's Branches view opened as a swipe deck on exactly those branches
(?view=branches&branches=owner/repo@branch,...), each card a branch-brief with
its file-review diffs. Nothing per file is written or stored, and swiping
reloads nothing. A branch whose pull request merged with no commits since is
left out, as is a checkout whose branch has no commits origin/main lacks.

Under the link, a `No render link:` line for each change the deck cannot reach:
commits not pushed to GitHub, and whatever showing.py says no link reaches
(a shell change to the top-level document, a file list it could not read).
showing.py's per-file links and working notes print with --each and --notes.

    python3 python/session-render-links.py            # the one link
    python3 python/session-render-links.py --each     # showing's links, one per line
    python3 python/session-render-links.py --notes    # plus showing's notes
    python3 python/session-render-links.py --json     # [{repo, slug, branch, merged, unpushed, lines, notes}]
    python3 python/session-render-links.py --root DIR # the folder holding the checkouts

A single checkout, a look link (--at) or an arbitrary file (--path) is
showing.py's job; run it directly for those.
"""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path
from web_tools_workspace_paths import discover_checkouts, estate_root, repository_name

SHOWING = Path(__file__).resolve().parent / "showing.py"
APP = "https://mehrlander.github.io/web-tools/app/"
NOTE = re.compile(r"^(why: |look: |! |\()")
# What showing.py prints when no link reaches a change; these pass through.
UNREACHED = re.compile(r"^(No render link: |CANNOT TELL: )")


def git(cwd, *args):
    r = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    return r.stdout.strip() if r.returncode == 0 else None


def project_root():
    top = git(Path.cwd(), "rev-parse", "--show-toplevel")
    return estate_root(Path(top)) if top else Path.cwd()


def active(root):
    """Checkouts under root whose branch has commits origin/main lacks, by name."""
    out = []
    for d in discover_checkouts(root):
        branch = git(d, "branch", "--show-current")
        if not branch or branch in ("main", "master"):
            continue
        ahead = git(d, "rev-list", "--count", "origin/main..HEAD")
        if ahead and ahead != "0":
            out.append((d, branch))
    return out


def showing(checkout):
    r = subprocess.run([sys.executable, str(SHOWING), "--root", str(checkout)],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    text = r.stdout.strip() or ("CANNOT TELL: showing.py failed here: " + r.stderr.strip()[-300:])
    rows = text.splitlines()
    return [l for l in rows if not NOTE.match(l)], [l for l in rows if NOTE.match(l)]


def slug_of(checkout):
    """owner/repo from the checkout's origin URL, or None."""
    url = git(checkout, "remote", "get-url", "origin") or ""
    m = re.search(r"([^/:]+)/([^/]+?)(?:\.git)?/?$", url)
    return m.group(1) + "/" + m.group(2) if m else None


def merged(slug, branch, head):
    """Whether the branch's latest pull request merged with HEAD as its head,
    so the branch holds nothing unlanded. Unknown (no gh, no network) is False:
    a branch left in is a slide too many, one left out is work unshown."""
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


def deck_link(found):
    """The one link and its caption, or None when no branch is left to show."""
    shown = [f for f in found if f["slug"] and not f["merged"]]
    if not shown:
        return None
    specs = ",".join(f["slug"] + "@" + f["branch"] for f in shown)
    n = len(shown)
    what = "this session's branch" if n == 1 else f"this session's {n} branches"
    return (f"🔷 [Open {what} in Web Tools]({APP}?view=branches&branches={specs}): "
            + ("one card" if n == 1 else "a swipe deck, one card per branch,")
            + " showing each changed file rendered or as a diff")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--root", help="the folder holding the checkouts (default: the parent of "
                                   "the current checkout, or the current folder)")
    ap.add_argument("--each", action="store_true", help="print showing.py's links one per line, "
                                                       "as before the one link")
    ap.add_argument("--notes", action="store_true", help="also print showing.py's why:, look: and ! lines")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    root = Path(a.root).resolve() if a.root else project_root()

    found = []
    for checkout, branch in active(root):
        lines, notes = showing(checkout)
        slug = slug_of(checkout)
        head = git(checkout, "rev-parse", "HEAD") or ""
        found.append({"repo": repository_name(checkout), "slug": slug, "branch": branch,
                      "merged": bool(slug) and merged(slug, branch, head),
                      "unpushed": unpushed(checkout, branch), "lines": lines, "notes": notes})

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
    line = deck_link(found)
    if line:
        print(line)
    for f in found:
        if f["merged"]:
            continue
        if not f["slug"]:
            print(f"No render link: {f['repo']}@{f['branch']} has no GitHub origin, so the deck cannot read it.")
        elif f["unpushed"]:
            k = f["unpushed"]
            print(f"No render link: {tag(f)}{k} commit{'s' * (k != 1)} on {f['branch']} "
                  "not pushed, so the deck shows the branch without them.")
        for l in f["lines"]:
            if UNREACHED.match(l):
                print(tag(f) + l)
        if a.notes:
            for n in f["notes"]:
                print(tag(f) + n)
    if not line and all(f["merged"] for f in found):
        print("No render link: every branch ahead of main has a merged pull request.")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    main()
