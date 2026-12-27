#!/usr/bin/env python3
"""commit-msg gate: a commit that rewrites a governing document has to say
what it rests on.

WHAT THIS IS FOR. Twice a session did something it had permission-shaped
reasons to believe it was allowed to do, and was wrong about the permission
rather than about the change. No hook can settle that from the repository,
because "did the user ask for this" is a fact about a conversation. So this
does not try to settle it. It stops the commit, states the concern in three
lines, and requires one named field to be filled. A session that already knows
the rule fills the field in its first message and never sees the prompt, which
is the property that keeps it from becoming the thing everyone dismisses.

THE TWO TRIGGERS, both narrow on purpose.

  a MODIFIED documentation file, on main -> Doc-change-approved, or Approved
  a document off its holding branch  -> Doc-branch-approved

Unapproved documentation edits are held in doc-holds/ on web-tools-private
main via doc-hold.py rather than committed on feature branches or main. If
a commit touches a document on a branch not holding it (including main or an
unapproved feature branch), it is refused unless the commit quotes owner
approval (`Doc-change-approved:` on main, `Doc-branch-approved:` on a feature
branch). Legacy `docs/` holding branches with an active open pull request or open
documentation user call continue passing until closed or migrated. A detached
HEAD counts as main, since it can be pushed straight there.

A commit that returns a document to the default branch's copy (its staged
content equals origin/main's, or it deletes a file origin/main does not have)
edits nothing, so it passes every documentation trigger with a one-line note.
That is how a losing branch gives up a document when duplicate holders are
consolidated.

Modified, not added: a new document retracts nothing and overrides nothing, so
there is no prior claim for a general go-ahead to have been stretched over. The
first draft of this gate fired on a new envelope contract written to spec by the
session that had just been asked to build it, which is the false positive that
sinks a gate before anyone has read its message twice.

A third trigger, a new file under tracker/tasks/, asked for Task-named-by-user.
It went when tracker tasks were retired in favor of inquiry records
(2026-12-09); a task file committed now is not gated here.

THE TWO WAYS THE FIELD IS FILLED, and they differ in what can be checked.

  Approved: <id>            cites a verdict at <id>.verdict.json, written by
                            the reviewer's own browser through their token
                            (docs/envelopes/approval.md). Resolvable: this
                            checks the file exists, that its decision is an
                            approval, and that the paths it names cover what
                            this commit touches.

  Doc-change-approved: "…"  quotes the words approval arrived in. Not
                            resolvable against anything, and not pretending to
                            be: it is a receipt, permanent and greppable, so a
                            thin one is legible later rather than invisible.

WHAT THE FIELD IS FOR. Both forms record that the prose in this commit was seen
before it was approved. A citation carries the prose itself, so the verdict
names what it saw. A quotation does not, so quote the words that answered the
prose, not the words that authorized the work. If you have not shown the prose,
show it before you commit.

Usage, from a repo's .githooks/commit-msg:
    python3 <this> "$1"           # $1 is the message file git passes
Exit 0 to allow, 1 to reject with the prompt on stderr.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys

# What counts as documentation is governing-docs.py beside this file, the one
# test the edit-time warning and the session caption also ask, read here from
# the index rather than the working tree. It already leaves out what has no
# wording to approve: chron/, the dump trays, tracker/tasks/, declared
# research, and a generated file, which this gate first stopped on its own
# commit when docs/README.md had just been rewritten from
# docs/docs.csv. A gate that stops a generator is the fastest way to teach a
# session that the answer is --no-verify.
def engine():
    import importlib.util
    spec = importlib.util.spec_from_file_location(
        "governing_docs", os.path.join(os.path.dirname(os.path.abspath(__file__)), "governing-docs.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def router():
    """doc-route.py beside this file: where a document is edited, and the steps
    in force, the same answer the edit-time hook and CI give."""
    import importlib.util
    spec = importlib.util.spec_from_file_location(
        "doc_route", os.path.join(os.path.dirname(os.path.abspath(__file__)), "doc-route.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def git(root, *args):
    return subprocess.run(["git", "-C", root, *args], capture_output=True, text=True).stdout


def is_copy(root, rel):
    """A vendored copy is not authored language either, and nothing in the file
    says so. A generated artifact usually announces itself in a banner, which
    is what is_generated reads; a copy announces nothing, because being
    byte-identical to its source is the whole point and a banner would break the
    check that holds it there.

    Found by this gate stopping its own repo's CI. web-tools ships three docs
    inside a plugin skill by copying them from docs/, main revised one of them,
    and the commit that re-ran the copier was refused: the language had been
    approved where it was written, and the commit propagating it had nothing to
    ask about. That is the third false positive of one family, after a new file
    written to spec and a regenerated index, and the comment above engine()
    already says why they matter more than they look: a gate that stops a
    generator teaches a session that the answer is --no-verify.

    Same basename and identical bytes, against the index rather than the working
    tree, so the twin is a file this commit is being measured against. Narrow on
    purpose: two unrelated documents that happen to share a name will not be
    identical, and a copy that has drifted from its source is authored again and
    is caught again."""
    name = os.path.basename(rel)
    listed = git(root, "ls-files", "-z", "--full-name", "*/" + name, name).split("\0")
    twins = [t for t in listed if t and t != rel]
    if not twins:
        return False
    blob = git(root, "show", f":{rel}")
    return any(blob and git(root, "show", f"HEAD:{t}") == blob for t in twins)


# The branches a document commit must already carry approval on.
PROTECTED = ("main", "master")


def on_branch(root):
    """True on a named branch other than main, where the merge is the gate."""
    name = git(root, "symbolic-ref", "--short", "-q", "HEAD").strip()
    return bool(name) and name not in PROTECTED


def staged(root):
    """(status, path) for what this commit carries. A rename reports its new
    path, which is the one a reader will look for, and reads M where its words
    changed with the move: R100 is a move alone. NUL-separated: otherwise git
    quotes a path that is not plain ASCII, and `"docs/M\\303\\270de.md"` matches no
    document pattern, so the gate let its change through."""
    parts = iter(git(root, "diff", "--cached", "--name-status", "--find-renames", "-z").split("\0"))
    rows = []
    for status in parts:
        if not status:
            continue
        path = next(parts, "")
        if status[0] in "RC":
            path = next(parts, "")
        rows.append(("M" if status[0] == "R" and status != "R100" else status[0], path))
    return rows


def default_ref(root):
    """origin/main (or origin/master), else a local main or master; None when none exists."""
    for ref in ("origin/main", "origin/master", "main", "master"):
        if git(root, "rev-parse", "-q", "--verify", f"{ref}^{{commit}}").strip():
            return ref
    return None


def returns_to_default(root, base, status, path):
    """True when staging `path` leaves it as `base` has it: the same content,
    or deleted where `base` has no such file."""
    if not base:
        return False
    there = git(root, "rev-parse", "-q", "--verify", f"{base}:{path}").strip()
    if status == "D":
        return not there
    return bool(there) and git(root, "rev-parse", "-q", "--verify", f":{path}").strip() == there


def trailers(msg, key):
    return [m.group(1).strip() for m in re.finditer(rf"^{key}:\s*(.+)$", msg, re.M)]


def verdict_for(root, ident):
    """The approval record a citation resolves to, or None. Searched rather than
    computed from one path, since reply_to's directory is the envelope's choice
    and a gate that hardcoded it would break the first time it moved."""
    hits = [p for p in git(root, "ls-files", "-z").split("\0")
            if os.path.basename(p) == f"{ident}.verdict.json"]
    for p in hits:
        try:
            with open(os.path.join(root, p)) as fh:
                return json.load(fh)
        except (OSError, ValueError):
            return None
    return None


def check_citation(root, ident, paths):
    v = verdict_for(root, ident)
    if v is None:
        return f'no approval record named "{ident}" is committed here'
    if v.get("decision") not in ("approved", "approved-with-edits"):
        return f'approval "{ident}" reads {v.get("decision", "no decision")}'
    covered = set(v.get("paths") or [])
    missing = [p for p in paths if p not in covered]
    if missing:
        return f'approval "{ident}" does not cover {", ".join(sorted(missing)[:4])}'
    return None


DOC_PROMPT = """Commit rejected: {what}.

{route}

Ask plainly and quote whatever they answer; never tell them what words to use."""

# What the refusal says on main when doc-route.py cannot load.
NO_ROUTE = """On main, a documentation change needs the trailer  Doc-change-approved  (or
Approved), one per documentation file it changes:

  Doc-change-approved: "<their words>" -> <path>"""


def routes(root, paths):
    """doc-route.py's text for each path, and (path, reason) pairs it says are
    on the wrong branch. A router that cannot load or fails says nothing and
    blocks nothing."""
    try:
        dr = router()
        co = dr.Checkout(root)
        found = [dr.route(co, p, staged=True) for p in paths]
    except Exception:
        return "", []
    text = "\n\n".join(dr.text(r) for r in found if r["verdict"] != "not-doc")
    return text, [(r["path"], r["verdict"]) for r in found if r["verdict"] in ("elsewhere", "double", "hold-in-store", "unstaged", "new")]


def main(argv):
    if len(argv) < 2:
        return 0
    root = git(".", "rev-parse", "--show-toplevel").strip() or "."
    try:
        with open(argv[1], encoding="utf-8") as fh:
            msg = fh.read()
    except OSError:
        return 0
    # A merge or a revert is not an authored change, and neither is a fixup.
    if re.match(r"^(Merge|Revert|fixup!|squash!)\b", msg.strip()):
        return 0

    rows = staged(root)
    try:
        test, cache = engine().documentation, {}
    except (OSError, ImportError, SyntaxError):
        test = None   # an engine that cannot load must never block a commit
    def doc(p):
        return bool(test and test(root, p, cache, staged=True)) and not is_copy(root, p)
    base = default_ref(root)
    restored = [p for st, p in rows if (st == "D" and test and test(root, p, cache))
                or (st in "MA" and doc(p)) if returns_to_default(root, base, st, p)]
    for p in restored:
        print(f"Note: returns {p} to {base}'s copy; this branch stops holding it.", file=sys.stderr)
    docs = [p for st, p in rows if st == "M" and doc(p) and p not in restored]
    new_docs = [p for st, p in rows if st == "A" and doc(p) and p not in restored]
    if not docs and not new_docs:
        return 0

    cited = trailers(msg, "Approved")
    problems = []
    for ident in cited:
        bad = check_citation(root, ident, docs)
        if bad:
            problems.append(bad)
    approved = bool(cited) and not problems

    route, misplaced = routes(root, docs + new_docs)
    escaped = {p.strip() for t in trailers(msg, "Doc-branch-approved") if "->" in t
               for p in re.split(r"[;,]", t.rsplit("->", 1)[1]) if p.strip()}
    doc_approved = {p.strip() for t in trailers(msg, "Doc-change-approved") if "->" in t
                    for p in re.split(r"[;,]", t.rsplit("->", 1)[1]) if p.strip()}
    misplaced = [(p, v) for p, v in misplaced
                 if p not in escaped and not (v == "hold-in-store" and (approved or p in doc_approved))]
    if misplaced:
        held = [p for p, v in misplaced if v not in ("hold-in-store", "unstaged", "new")]
        if held:
            what = "another branch holds " + ", ".join(held[:3])
        else:
            what = "hold documentation changes in doc-holds/ (doc-hold.py) instead of committing on this branch for " + ", ".join(p for p, _ in misplaced[:3])
        print(DOC_PROMPT.format(what=what, route=route), file=sys.stderr)
        return 1

    if (docs or new_docs) and on_branch(root) and not approved and not trailers(msg, "Doc-change-approved"):
        what = "documentation changed: " + ", ".join((docs + new_docs)[:3])
        print(f"Note: {what}. Offer this commit's edits to the owner now.\n\n{route}", file=sys.stderr)
        return 0

    if docs and not approved and not trailers(msg, "Doc-change-approved"):
        what = "documentation changed: " + ", ".join(docs[:3])
        print(DOC_PROMPT.format(what=what, route=route or NO_ROUTE), file=sys.stderr)
        for p in problems:
            print(f"\n  The Approved trailer did not settle it: {p}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
