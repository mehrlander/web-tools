#!/usr/bin/env python3
"""held-edits.py: the held edits on a document, so that a session reading or
editing it sees the wording that waits on the owner's sign-off.

    held-edits.py [PATH ...] [--json]   the held edits on each PATH; with no PATH, on
                                        each file the current branch changes against
                                        the default branch, committed or not
    held-edits.py --hook                PreToolUse on Read (stdin payload): one line,
                                        once per document per session, when another
                                        branch holds edits to the document

A HELD EDIT is an edit to a document that sits on a branch, normally a
docs/<folder> staging branch, while an open documentation user call
asks the owner to approve its wording (skills/documentation/SKILL.md, Review). The
calls are the source: each names the document on its branch as `file`,
owner/repo@branch:path. They are read as doc-route.py beside this file reads
them, from the user-call store checkout's origin/main, with no network read. A
branch that changes a document without an open call is not listed; doc-route.py
reports those to an edit.

Held wording is a proposal, not adopted: main does not carry it, and the owner
may still revise or refuse it. It is worth reading before editing or relying on
the same document.

Exit status: 0, also when nothing is held or no store is found.
"""
import hashlib
import importlib.util
import json
import os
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


def store_slug(where):
    """owner/repo/path of the user-call store, for call page links, or None."""
    try:
        uc = load("user_call", os.path.join(os.path.dirname(HERE), "user-calls", "user-call.py"))
        old = os.getcwd()
        os.chdir(where)
        try:
            repo, path = uc.Store.find(None)
        finally:
            os.chdir(old)
    except (SystemExit, Exception):
        return None
    url = (route.git(repo, "remote", "get-url", "origin") or "").strip().replace("\\", "/")
    m = re.search(r"([\w.-]+)/([\w.-]+?)(?:\.git)?/?$", url)
    return f"{m.group(1)}/{m.group(2)}:{path}" if m else None


def held(root):
    """(co, {path: [call_or_release]}) for the checkout at `root`: open
    documentation calls and held doc-releases by target path. None when no store."""
    co = route.Checkout(root)
    calls = route.store_calls(root)
    rels = route.store_releases(root)
    if calls is None and rels is None:
        return co, None
    out = {}
    for c in calls or []:
        f = route.call_file(c)
        if c.get("status") == "open" and f and f[0] == co.repo:
            c["_branch"] = f[1]
            c["_source"] = "user-call"
            out.setdefault(f[2], []).append(c)
    for rel_obj in rels or []:
        f = route.call_file(rel_obj)
        if rel_obj.get("status") == "held" and f and f[0] == co.repo:
            rel_obj["_branch"] = f[1]
            rel_obj["_source"] = "doc-release"
            out.setdefault(f[2], []).append(rel_obj)
    return co, out


def state(c):
    if c.get("_source") == "doc-release":
        d = c.get("_decision")
        if isinstance(d, dict) and (d.get("answer") or d.get("decision")):
            ans = d.get("answer") or d.get("decision")
            return f"held, decision \"{ans}\" {str(d.get('at', ''))[:10]}".rstrip()
        return "held, undecided"
    a = c.get("_answer")
    if isinstance(a, dict) and a.get("answer"):
        return f"open, answered \"{a['answer']}\" {str(a.get('at', ''))[:10]}".rstrip()
    return "open, unanswered"


def summary(c):
    s = " ".join(str(c.get("summary") or c.get("brief") or c.get("question") or "").split())
    return s if len(s) <= 160 else s[:157].rstrip() + "..."


def links(repo, c, rel, slug):
    q = urllib.parse.quote
    if c.get("_source") == "doc-release":
        branch = (PAGES + f"branch.html#gh={repo}@{q(c['_branch'], safe='/')}&base={q(c.get('base') or 'main', safe='/')}&file={q(rel, safe='/')}") if c.get("_branch") else None
        docs = "https://mehrlander.github.io/web-tools/app/?view=docs&item=" + q(c.get("id", ""))
        return branch, docs
    branch = PAGES + f"branch.html#gh={repo}@{q(c['_branch'], safe='/')}&base={q(c.get('base') or 'main', safe='/')}&file={q(rel, safe='/')}"
    call = PAGES + f"user-call.html#src={slug}/{q(c.get('id', ''))}.json" if slug else None
    return branch, call


def report(root, rels, as_json=False):
    co, calls = held(root)
    if calls is None:
        print("No user-call store checkout was found beside this checkout, so held edits could not be read.")
        return 0
    slug = store_slug(root)
    here = co.branch()
    rows = []
    for rel in rels:
        for c in sorted(calls.get(rel, []), key=lambda c: (c["_branch"], c.get("id", ""))):
            branch_link, call_link = links(co.repo, c, rel, slug)
            row = {"path": rel, "branch": c["_branch"] or "doc-releases", "this_branch": bool(c["_branch"]) and c["_branch"] == here,
                   "call": c.get("id"), "state": state(c), "summary": summary(c),
                   "pr": c.get("pr"), "branch_page": branch_link, "source": c.get("_source", "user-call")}
            if c.get("_source") == "doc-release":
                row["docs_page"] = call_link
            else:
                row["call_page"] = call_link
            rows.append(row)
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
        if r.get("call_page"):
            print(f"    call:   {r['call_page']}")
    return 0


def changed(root):
    """Files the current branch changes against the default branch, committed or not."""
    co = route.Checkout(root)
    base = co.base
    names = set()
    if base:
        mb = (route.git(root, "merge-base", base, "HEAD") or "").strip()
        names.update((route.git(root, "diff", "--name-only", mb or base) or "").split())
    names.update((route.git(root, "diff", "--name-only", "HEAD") or "").split())
    names.update((route.git(root, "ls-files", "--others", "--exclude-standard") or "").split())
    return sorted(names)


def hook():
    """PreToolUse on Read: name the branches that hold edits to the document
    being read, once per document per session, unless the only holder is the
    session's own branch. Silent on any failure; a read is never blocked."""
    try:
        data = json.load(sys.stdin)
        path = (data.get("tool_input") or {}).get("file_path") or ""
        if not path.endswith((".md", ".json")):
            return 0
        root, rel = route.checkout_of(path)
        if not root:
            return 0
        co, calls = held(root)
        found = [c for c in (calls or {}).get(rel, []) if not c["_branch"] or c["_branch"] != co.branch()]
        if not found:
            return 0
        session = str(data.get("session_id") or "nosession").replace(os.sep, "_")
        key = hashlib.sha1(f"{root}\0{rel}".encode()).hexdigest()[:16]
        mark = os.path.join(tempfile.gettempdir(), "held-edits", f"{session}-{key}")
        if os.path.exists(mark):
            return 0
        os.makedirs(os.path.dirname(mark), exist_ok=True)
        open(mark, "w").close()
        where = ", ".join((f"doc-releases/ ({c.get('id')})" if not c["_branch"] else f"{c['_branch']} (call {c.get('id')})") for c in found)
        prefix = "in " if all(not c["_branch"] for c in found) else "on "
        msg = (f"Held edits: {rel} has wording pending the owner's sign-off {prefix}{where}; it is a proposal, not "
               f"adopted on main. Before editing or relying on this document, list them: "
               f"python3 {os.path.abspath(__file__)} {rel}")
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
