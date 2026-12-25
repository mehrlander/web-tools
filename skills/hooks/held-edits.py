#!/usr/bin/env python3
"""held-edits.py: the held edits on a document, so that a session reading or
editing it sees the wording that waits on the owner's sign-off.

    held-edits.py [PATH ...] [--json]   the held edits on each PATH; with no PATH, on
                                        each file the current branch changes against
                                        the default branch, committed or not
    held-edits.py --hook                PreToolUse on Read (stdin payload): a note,
                                        once per document per session, when another
                                        branch or doc-holds/ holds edits to the
                                        document or to the source of a plugin copy
                                        of it, with the held change inline when short

A HELD EDIT is a documentation proposal stored as a `doc-release/1` record in
`doc-holds/`, or until the move `doc-releases/` (skills/documentation/SKILL.md, Review), branch-free or naming
`owner/repo@branch:path`. Records are read as doc-route.py beside this file
reads them, from the store checkout's origin/main, with no network read. A
branch that changes a document without a held release is not listed;
doc-route.py reports those to an edit.

Held wording is a proposal, not adopted: main does not carry it, and the owner
may still revise or refuse it. It is worth reading before editing or relying on
the same document.

Exit status: 0, also when nothing is held or no store is found.
"""
import csv
import difflib
import hashlib
import importlib.util
import json
import os
import posixpath
import re
import subprocess
import sys
import tempfile
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
PAGES = "https://mehrlander.github.io/web-tools/pages/"


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


route = load("doc_route", os.path.join(HERE, "doc-route.py"))


def held(root):
    """(co, {path: [release]}) for the checkout at `root`: held doc-releases
    by target path. None when no store."""
    co = route.Checkout(root)
    rels = route.store_releases(root)
    if rels is None:
        return co, None
    out = {}
    for rel_obj in rels:
        f = route.call_file(rel_obj)
        if rel_obj.get("status") == "held" and f and f[0] == co.repo:
            rel_obj["_branch"] = f[1]
            rel_obj["_source"] = "doc-release"
            out.setdefault(f[2], []).append(rel_obj)
    return co, out


def state(c):
    d = c.get("_decision")
    if isinstance(d, dict) and (d.get("answer") or d.get("decision")):
        ans = d.get("answer") or d.get("decision")
        return f"held, decision \"{ans}\" {str(d.get('at', ''))[:10]}".rstrip()
    return "held, undecided"


def summary(c):
    s = " ".join(str(c.get("summary") or c.get("brief") or c.get("question") or "").split())
    return s if len(s) <= 160 else s[:157].rstrip() + "..."


def links(repo, c, rel):
    q = urllib.parse.quote
    branch = (PAGES + f"branch.html#gh={repo}@{q(c['_branch'], safe='/')}&base={q(c.get('base') or 'main', safe='/')}&file={q(rel, safe='/')}") if c.get("_branch") else None
    docs = "https://mehrlander.github.io/web-tools/app/?view=props&item=" + q(c.get("id", ""))
    return branch, docs


def report(root, rels, as_json=False):
    co, calls = held(root)
    if calls is None:
        print("No doc-release store checkout was found beside this checkout, so held edits could not be read.")
        return 0
    here = co.branch()
    rows = []
    for rel in rels:
        for c in sorted(calls.get(rel, []), key=lambda c: (c["_branch"], c.get("id", ""))):
            branch_link, docs_link = links(co.repo, c, rel)
            rows.append({"path": rel, "branch": c["_branch"] or c.get("_dir") or "doc-releases", "this_branch": bool(c["_branch"]) and c["_branch"] == here,
                         "call": c.get("id"), "state": state(c), "summary": summary(c),
                         "pr": c.get("pr"), "branch_page": branch_link, "source": "doc-release", "docs_page": docs_link})
    if as_json:
        print(json.dumps(rows, indent=1))
        return 0
    if not rows:
        print(f"No held edits on {', '.join(rels) if rels else 'the files this branch changes'}.")
        return 0
    print("Held edits wait on the owner's sign-off: proposals, not adopted on main.")
    last = None
    for r in rows:
        if r["path"] != last:
            print(f"\n{r['path']}")
            last = r["path"]
        print(f"  {r['branch']}{' (this branch)' if r['this_branch'] else ''}  {r['call']} ({r['state']})")
        print(f"    {r['summary']}")
        if r.get("docs_page"):
            print(f"    docs:   {r['docs_page']}")
        if r.get("branch_page"):
            print(f"    branch: {r['branch_page']}")
    return 0


def changed(root):
    """Files the current branch changes against the default branch, committed or not."""
    co = route.Checkout(root)
    base = co.base
    names = set()
    if base:
        mb = (route.git(root, "merge-base", base, "HEAD") or "").strip()
        names.update((route.git(root, "diff", "--name-only", "-z", mb or base) or "").split("\0"))
    names.update((route.git(root, "diff", "--name-only", "-z", "HEAD") or "").split("\0"))
    names.update((route.git(root, "ls-files", "-z", "--others", "--exclude-standard") or "").split("\0"))
    return sorted(filter(None, names))


def plugin_source(path):
    """(checkout, rel) of the web-tools file an installed plugin's copy at
    `path` came from, or None when `path` is no plugin copy. A copy in the
    plugin cache, <plugins>/cache/<marketplace>/<plugin>/<version>/<sub>, maps
    to <sub> under the plugin's `source` in the marketplace clone's
    .claude-plugin/marketplace.json; the clone is the marketplace's
    installLocation in <plugins>/known_marketplaces.json, else
    <plugins>/marketplaces/<marketplace>. A path inside the clone itself is an
    ordinary checkout path and needs no mapping here."""
    m = re.match(r"(.*/plugins)/cache/([^/]+)/([^/]+)/[^/]+/(.+)$", os.path.abspath(path).replace("\\", "/"))
    if not m:
        return None
    plugins, market, plugin, sub = m.groups()
    clone = os.path.join(plugins, "marketplaces", market)
    try:
        with open(os.path.join(plugins, "known_marketplaces.json"), encoding="utf-8") as fh:
            clone = json.load(fh)[market]["installLocation"] or clone
    except (OSError, ValueError, KeyError, TypeError):
        pass
    try:
        with open(os.path.join(clone, ".claude-plugin", "marketplace.json"), encoding="utf-8") as fh:
            entry = next(p for p in json.load(fh)["plugins"] if p.get("name") == plugin)
    except (OSError, ValueError, KeyError, StopIteration):
        return None
    src = entry.get("source")
    if not isinstance(src, str):
        return None
    rel = posixpath.normpath(posixpath.join(src, sub)).lstrip("./") if src.strip("./") else sub
    return clone, rel


def vendored_source(root, rel):
    """The source a plugin copy inside the checkout at `root` is copied from, or
    `rel` unchanged. A copy is an output of a docs/commit-rules.csv rule that
    lies under a plugin's `source` in .claude-plugin/marketplace.json and shares
    its file name with exactly one of the rule's sources (skills/default/
    CONVERSATION.md from docs/CONVERSATION.md)."""
    try:
        with open(os.path.join(root, ".claude-plugin", "marketplace.json"), encoding="utf-8") as fh:
            dirs = [p["source"].strip("./").rstrip("/") + "/" for p in json.load(fh)["plugins"]
                    if isinstance(p.get("source"), str) and p["source"].strip("./")]
        with open(os.path.join(root, "docs", "commit-rules.csv"), encoding="utf-8", newline="") as fh:
            rows = list(csv.DictReader(fh))
    except (OSError, ValueError, KeyError, TypeError):
        return rel
    if not any(rel.startswith(d) for d in dirs):
        return rel
    for row in rows:
        if rel not in (row.get("outputs") or "").split(";"):
            continue
        same = [s for s in (row.get("sources") or "").split(";") if s and posixpath.basename(s) == posixpath.basename(rel)]
        if len(same) == 1:
            return same[0]
    return rel


def workspace_checkout(repo, fallback):
    """A checkout of `repo` in the session's workspace (CLAUDE_PROJECT_DIR or the
    working directory, its children, and its parent's children), so the
    session's own branch is the one compared; `fallback` when none is found."""
    base = os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
    kids = lambda d: [os.path.join(d, k) for k in sorted(os.listdir(d))] if os.path.isdir(d) else []
    for d in [base] + kids(base) + kids(os.path.dirname(base)):
        if os.path.isdir(os.path.join(d, ".git")) and os.path.realpath(d) != os.path.realpath(fallback) \
                and route.Checkout(d).repo == repo:
            return d
    return fallback


INLINE_CAP = 1200   # characters of inline change per note; over it, the command alone
CONTEXT = 6         # unchanged words kept on each side of a change


def word_diff(old, new):
    """`old` to `new` in git word-diff notation, [-removed-]{+added+}, with
    unchanged runs longer than 2 * CONTEXT words elided to an ellipsis."""
    a, b = re.split(r"(\s+)", old), re.split(r"(\s+)", new)
    out = []
    ops = difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes()
    for i, (tag, i1, i2, j1, j2) in enumerate(ops):
        if tag == "equal":
            run = a[i1:i2]
            keep = 2 * CONTEXT   # tokens alternate word and space
            head = run[:keep] if i > 0 else []
            tail = run[-keep:] if i < len(ops) - 1 else []
            out.append("".join(run) if len(run) <= len(head) + len(tail) + 2
                       else ("".join(head).rstrip() + " … " + "".join(tail).lstrip()).strip(" ") if head and tail
                       else "".join(head).rstrip() + " …" if head else "… " + "".join(tail).lstrip())
            continue
        if i2 > i1:
            out.append("[-" + "".join(a[i1:i2]) + "-]")
        if j2 > j1:
            out.append("{+" + "".join(b[j1:j2]) + "+}")
    return "".join(out).strip()


def inline_change(found):
    """The held change of each release in `found`, as word diffs of its edits
    (or a new document's content), or None when the total exceeds INLINE_CAP."""
    parts = []
    for c in found:
        edits = [e for e in c.get("edits") or [] if isinstance(e, dict)]
        if edits:
            body = "\n".join(word_diff(str(e.get("from") or ""), str(e.get("to") or "")) for e in edits)
        elif isinstance(c.get("content"), str):
            body = "{+" + c["content"].strip() + "+}"
        else:
            return None
        parts.append(f"{c.get('id')}:\n{body}")
    text = "\n\n".join(parts)
    return text if text and len(text) <= INLINE_CAP else None


def hook():
    """PreToolUse on Read: name the branches that hold edits to the document
    being read, once per document per session, unless the only holder is the
    session's own branch. A plugin copy of a document (plugin cache, the
    marketplace clone, or a vendored copy under skills/) counts as the document
    it was copied from. Silent on any failure; a read is never blocked."""
    try:
        data = json.load(sys.stdin)
        path = (data.get("tool_input") or {}).get("file_path") or ""
        if not path.endswith((".md", ".json")):
            return 0
        mapped = plugin_source(path)
        root, rel = mapped or route.checkout_of(path)
        if not root:
            return 0
        source = vendored_source(root, rel)
        copy = bool(mapped) or source != rel
        rel = source
        if copy:
            root = workspace_checkout(route.Checkout(root).repo, root)
        co, calls = held(root)
        found = [c for c in (calls or {}).get(rel, []) if not c["_branch"] or c["_branch"] != co.branch()]
        if not found:
            return 0
        session = str(data.get("session_id") or "nosession").replace(os.sep, "_")
        key = hashlib.sha1(f"{co.repo or root}\0{rel}".encode()).hexdigest()[:16]
        mark = os.path.join(tempfile.gettempdir(), "held-edits", f"{session}-{key}")
        if os.path.exists(mark):
            return 0
        os.makedirs(os.path.dirname(mark), exist_ok=True)
        open(mark, "w").close()
        place = lambda c: (f"Proposition {c['proposition']['n']}, {c['proposition']['title']} ({c.get('id')})" if c.get("proposition")
                           else f"{c.get('_dir') or 'doc-releases'}/ ({c.get('id')})")
        where = ", ".join((place(c) if not c["_branch"] else f"{c['_branch']} (release {c.get('id')})") for c in found)
        prefix = "in " if all(not c["_branch"] for c in found) else "on "
        command = f"python3 {os.path.abspath(__file__)} {os.path.join(root, rel)}"
        msg = (f"Held edits: {rel} has wording pending the owner's sign-off {prefix}{where}; it is a proposal, not "
               f"adopted on main.")
        if copy:
            msg += f" The file read is a plugin copy of {co.repo or root} {rel}."
        diff = inline_change(found)
        if diff:
            msg += (f" The held change, in word-diff notation ([-removed-]{{+added+}}, … for unchanged text):\n{diff}\n"
                    f"Full listing: {command}")
        else:
            msg += f" Before editing or relying on this document, list them: {command}"
    except Exception:
        return 0
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "additionalContext": msg}}))
    return 0


def main(argv):
    if "--hook" in argv:
        return hook()
    paths = [a for a in argv[1:] if not a.startswith("--")]
    root = None
    rels = []
    for p in paths:
        r, rel = route.checkout_of(p)
        if not r:
            print(f"{p} is not inside a git checkout.", file=sys.stderr)
            return 2
        if root and r != root:
            print("Give paths from one checkout per run.", file=sys.stderr)
            return 2
        root = r
        rels.append(rel)
    if not paths:
        root = (route.git(".", "rev-parse", "--show-toplevel") or "").strip()
        if not root:
            print("Not inside a git checkout.", file=sys.stderr)
            return 2
        rels = changed(root)
    return report(root, rels, "--json" in argv)


if __name__ == "__main__":
    sys.exit(main(sys.argv))
