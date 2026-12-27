#!/usr/bin/env python3
"""merge-gate.py: a PreToolUse hook that refuses a pull request's merge while a
documentation file it modifies has no cited owner approval.

    merge-gate.py --hook    PreToolUse on mcp__.*__merge_pull_request and Bash (stdin payload)

WHAT IT GATES. documentation's Review puts the owner's approval of a document's
wording before its merge, and since folder staging the edits wait on branches,
where commit-consent.py lets them through. This hook checks that merge:

  - an MCP call to merge_pull_request (owner, repo, pullNumber);
  - a Bash command whose text names repos/<owner>/<repo>/pulls/<n>/merge or
    .../pulls/<n>/ccr/auto_merge with a writing method (gh api or curl with -X
    or --request PUT, or gh api with fields and no method);
  - gh pr merge <n> in a Bash command, in the repository --repo or a pull
    request's address names, else the one the command runs in.

It checks direct merge commands only, and is not a lock. The hook reads the
command's text, so a merge it does not spell out passes unseen: one run inside
a script file (bash chain.sh, where chain.sh runs gh api -X PUT), one whose
URL is built from variables, or one made through GitHub's GraphQL API.

WHICH FILES. The pull request's files from the GitHub API. A file whose status
is modified or renamed is checked when governing-docs.py counts it as
documentation, asked in the local checkout of that repo where one is found (the
project root, its children or its siblings, as user-call.py finds the store),
else on governing-docs' fallback globs. A removed file is exempt; an added one
passes, for commit-consent.py's reason: a new document overrides no prior text.
A file with the same basename and blob as another file in the pull request (a
vendored copy) is covered by evidence for either.

WHAT COUNTS AS APPROVAL, for each such document, any one of:
  a. in the pull request's commits, Doc-change-approved: "<words>" -> <path>,
     Doc-branch-approved: "<words>" -> <path>, or Approved: <id>, which covers
     the documents of the proposal or release <id> names in the store: a
     proposal's number, one of its documents (<n>-<entry>), or an id from before
     the numbers. An id the store does not know covers nothing and is named;
  b. the same trailer in the merge call's commit message (the MCP input's
     commit_title or commit_message, or gh's -f/-F commit_message=...);
  c. a doc-release record for the path that is released, or whose decision
     approves (Approved, Apply, Keep, Take, Accept and the like), read from the
     store checkout's origin/main as doc-route.py reads it. It counts for the
     pull request it was decided in: one decided after the pull request was
     opened, or whose new wording is in the pull request's changes. An older
     release of the same document approved other words.

ON A REFUSAL it prints, per document, doc-route.py's route for it and every doc
release that names it, with its state, so the session sees whether approval is
missing or only its citation.

It never blocks on its own failure: no gh, no network or a fault here lets the
merge through, as doc-route.py's hook does, and says that it was not checked.
So does a cited approval where the store could not be read.
"""
import importlib.util
import json
import os
import re
import shlex
import subprocess
import sys
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
TRAILERS = ("Doc-change-approved", "Doc-branch-approved")
APPROVING = re.compile(r"^\s*(approv|appl(y|ied)|keep|take|accept|yes\b|amended|already applied|merge approved)", re.I)
URL = re.compile(r"repos/([\w.-]+)/([\w.-]+)/pulls/(\d+)/(merge|ccr/auto_merge)\b")
ORIGIN = re.compile(r"([\w.-]+)/([\w.-]+?)(?:\.git)?/?$")
WRITES = {"PUT", "POST", "PATCH"}
REVIEW = "https://github.com/mehrlander/web-tools/blob/main/skills/documentation/SKILL.md#review"


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, file))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def gh(endpoint):
    r = subprocess.run(["gh", "api", endpoint], capture_output=True, text=True, timeout=20)
    if r.returncode:
        raise OSError(r.stderr.strip())
    return json.loads(r.stdout)


def pages(endpoint, cap=30):
    out = []
    for n in range(1, cap + 1):
        got = gh(f"{endpoint}?per_page=100&page={n}")
        out += got
        if len(got) < 100:
            break
    return out


# The merge calls a tool use makes: (owner, repo, number, commit message).

# A heredoc's body is a file's text, not words of the command.
HEREDOC = re.compile(r"""(?<!<)<<-?[ \t]*\\?(['"]?)(\w+)\1([^\n]*)\n(.*?)^[ \t]*\2[ \t]*$""", re.S | re.M)
PULL = re.compile(r"github\.com/([\w.-]+)/([\w.-]+)/pull/(\d+)")
PR_VALUES = {"-R", "--repo", "-b", "--body", "-F", "--body-file", "-t", "--subject", "-A", "--author-email", "--match-head-commit"}


def bash_merges(command, cwd):
    """Each merge a command's text names, one per simple command: split at
    unquoted ; & | and parentheses, and at each gh or curl, since a new line does
    not split and a quoted multi-line commit message must survive. gh api's method
    is -X/--method, else POST when it sends fields, else GET; a GET (the
    merged-yet check) or a DELETE (turning auto-merge off) is not a merge. The
    heredocs' text counts as the message, which may be written in one."""
    bodies = "\n".join(m.group(4) for m in HEREDOC.finditer(command))
    command = HEREDOC.sub(lambda m: m.group(3), command)
    try:
        lex = shlex.shlex(command, posix=True, punctuation_chars=True)
        lex.whitespace_split = True
        tokens = list(lex)
    except ValueError:
        tokens, bodies = command.split(), bodies + "\n" + command
    segs, cur = [], []
    for t in tokens:
        if t and set(t) <= set(";&|()") or t in ("gh", "curl"):
            segs.append(cur)
            cur = []
        if not (t and set(t) <= set(";&|()")):
            cur.append(t)
    segs.append(cur)
    found = []
    for w in segs:
        m = next((URL.search(a) for a in w if URL.search(a)), None)
        found += merge_of(w, m) if m else pr_merge(w, cwd) if w[:3] == ["gh", "pr", "merge"] else []
    return [(o, r, n, msg + "\n" + bodies) for o, r, n, msg in found]


def pr_merge(w, cwd):
    """[(owner, repo, number, message)] for `gh pr merge`; the number is None
    where the command does not give it."""
    named, repo, msg, i = "", "", [], 3
    while i < len(w):
        a, eq, value = w[i].partition("=")
        if a == "--disable-auto":
            return []
        if a in PR_VALUES:
            if not eq:
                i += 1
                value = w[i] if i < len(w) else ""
            if a in ("-R", "--repo"):
                repo = value
            elif a in ("-b", "--body", "-t", "--subject"):
                msg.append(value)
            elif a in ("-F", "--body-file"):
                msg.append(read_file(value))
        elif not a.startswith("-"):
            named = named or w[i]
        i += 1
    at = PULL.search(named)
    if at:
        return [(at.group(1), at.group(2), int(at.group(3)), "\n".join(msg))]
    m = ORIGIN.search(repo or git_origin(cwd))
    if not m:
        raise ValueError("the command does not say which repository gh pr merge is for")
    return [(m.group(1), m.group(2), int(named) if named.isdigit() else None, "\n".join(msg))]


def read_file(path):
    try:
        with open(path, encoding="utf-8") as fh:
            return fh.read()
    except OSError:
        return ""


def merge_of(w, m):
    """[(owner, repo, number, message)] for one simple command's words `w`,
    whose URL match is `m`; empty when its method does not write."""
    method, fields, msg = None, False, []
    for i, a in enumerate(w):
        nxt = w[i + 1] if i + 1 < len(w) else ""
        if a in ("-X", "--method", "--request"):
            method = nxt.upper()
        elif a.startswith(("--method=", "--request=")):
            method = a.split("=", 1)[1].upper()
        elif re.fullmatch(r"-X\w+", a):
            method = a[2:].upper()
        elif a in ("-f", "-F", "--field", "--raw-field"):
            fields = True
            if nxt.startswith(("commit_message=", "commit_title=")):
                value = nxt.split("=", 1)[1]
                if a in ("-F", "--field") and value.startswith("@"):
                    value = read_file(value[1:])
                msg.append(value)
    if (method or ("POST" if fields else "GET")) not in WRITES:
        return []
    return [(m.group(1), m.group(2), int(m.group(3)), "\n".join(msg))]


def merges(data):
    name = data.get("tool_name") or ""
    inp = data.get("tool_input") or {}
    if re.fullmatch(r"mcp__.*__merge_pull_request", name):
        msg = "\n".join(str(inp.get(k) or "") for k in ("commit_title", "commit_message"))
        return [(inp["owner"], inp["repo"], int(inp.get("pullNumber") or inp.get("pull_number")), msg)]
    if name == "Bash":
        return bash_merges(str(inp.get("command") or ""), data.get("cwd") or project_root())
    return []


# Evidence.

def trailer_paths(text):
    """Paths named by Doc-change-approved / Doc-branch-approved trailers, and
    the ids of Approved: <id> trailers."""
    paths = set()
    for key in TRAILERS:
        for m in re.finditer(rf"^{key}:\s*(.+)$", text, re.M):
            if "->" in m.group(1):
                paths |= {p.strip() for p in re.split(r"[;,]", m.group(1).rsplit("->", 1)[1]) if p.strip()}
    return paths, re.findall(r"^Approved:\s*(\S+)", text, re.M)


def decision(rel_obj):
    return rel_obj.get("closed") or rel_obj.get("_decision") or {}


def says_yes(rel_obj):
    dec = decision(rel_obj)
    return rel_obj.get("status") == "released" or bool(APPROVING.match(str(dec.get("decision") or dec.get("answer") or "")))


def instant(text):
    try:
        at = datetime.fromisoformat(str(text).replace("Z", "+00:00"))
    except ValueError:
        return None
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)


def for_this(rel_obj, opened, patch):
    """Whether a record's approval is about this pull request: decided since it
    was opened, or its new wording is among the lines the pull request adds."""
    at, since = instant(decision(rel_obj).get("at")), instant(opened)
    if at and since and at >= since:
        return True
    added = "\n".join(line[1:] for line in (patch or "").splitlines() if line.startswith("+"))
    for e in rel_obj.get("edits") or []:
        new = [line.strip() for line in str(e.get("to") or "").splitlines() if line.strip()] if isinstance(e, dict) else []
        if new and all(line in added for line in new):
            return True
    return False


def describe(rel_obj, opened, patch):
    dec = decision(rel_obj)
    ans = str(dec.get("decision") or dec.get("answer") or "")
    state = rel_obj.get("status", "?") + (f', decision "{ans}"' if ans else "")
    if says_yes(rel_obj) and not for_this(rel_obj, opened, patch):
        state += (f", on {str(dec.get('at') or 'an unknown day')[:10]}, before this pull request was opened, "
                  "and its wording is not among the pull request's changes")
    return f"  doc release {rel_obj.get('id', '?')}: {state}"


def cited_releases(ident, releases, root):
    """The records an Approved: trailer names: by id, by its proposal's number, or
    by an id from before the numbers. [] when the store knows none."""
    hits = [r for r in releases if ident in (r.get("id"), str((r.get("proposition") or {}).get("n")))]
    if hits:
        return hits
    dh = load("doc_hold", os.path.join("..", "documentation", "doc-hold.py"))
    old = os.getcwd()
    os.chdir(root)
    try:
        store, path = dh.HoldStore.find(None)
        new = dh.read_propositions(store, dh.propositions_folder(path))
    finally:
        os.chdir(old)
    named = dh.PR.resolve(ident, new[0], new[1]) if new else []
    return [r for r in releases for n, i in named
            if r.get("id") == f"{n}-{i}" or i is None and (r.get("proposition") or {}).get("n") == n]


# Where the repo is checked out.

def project_root():
    return os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()


def find_checkout(repo):
    root = project_root()
    cands = [root]
    for base in (root, os.path.dirname(root)):
        try:
            cands += [os.path.join(base, d) for d in sorted(os.listdir(base))]
        except OSError:
            pass
    for d in cands:
        m = ORIGIN.search(git_origin(d))
        if m and f"{m.group(1)}/{m.group(2)}".lower() == repo.lower():
            top = subprocess.run(["git", "-C", d, "rev-parse", "--show-toplevel"], capture_output=True, text=True)
            return top.stdout.strip() or d
    return None


def git_origin(d):
    r = subprocess.run(["git", "-C", d, "remote", "get-url", "origin"], capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else ""


def check(owner, repo, number, message, notes):
    """The refusal text for one merge, or None to let it through; `notes`
    collects what the session is told about a merge let through unchecked."""
    full = f"{owner}/{repo}"
    if number is None:
        raise ValueError("the command does not give the pull request's number")
    pr = gh(f"repos/{full}/pulls/{number}")
    branch = pr["head"]["ref"]
    files = pages(f"repos/{full}/pulls/{number}/files")
    gd = load("governing_docs", "governing-docs.py")
    root = find_checkout(full)
    cache = {} if root else {"research": [], "workspaces": [""], "globs": gd.FALLBACK, "basis": "fallback globs"}
    docs = [f["filename"] for f in files if f.get("status") in ("modified", "renamed")
            and gd.documentation(root, f["filename"], cache)]
    if not docs:
        return None
    twins = {}
    for f in files:
        twins.setdefault((os.path.basename(f["filename"]), f.get("sha")), set()).add(f["filename"])
    msgs = "\n".join(c["commit"]["message"] for c in pages(f"repos/{full}/pulls/{number}/commits", cap=3))
    paths, cited = trailer_paths(msgs + "\n" + message)
    dr = load("doc_route", "doc-route.py")
    found = dr.store_releases(root or project_root())
    releases, unknown = found or [], []
    if cited and found is None:
        notes.append(f"{full}#{number} cites Approved: {', '.join(cited)}, and the store of approvals could not be read, so "
                     "which documents that covers was not checked.")
        return None
    for i in cited:
        named = cited_releases(i, releases, root or project_root())
        if not named:
            unknown.append(i)
        paths |= {f[2] for r in named if (f := dr.call_file(r)) and f[0] == full}
    by_path = {f["filename"]: f for f in files}
    opened = pr.get("created_at")

    def release_approves(rel_obj, path):
        f = dr.call_file(rel_obj)
        if not f or f[0] != full or f[2] != path:
            return False
        if f[1] and f[1] != branch:
            return False
        return says_yes(rel_obj) and for_this(rel_obj, opened, (by_path.get(path) or {}).get("patch"))

    def covered(p):
        return p in paths or any(release_approves(rel_obj, p) for rel_obj in releases)

    missing = []
    for p in docs:
        f = by_path[p]
        group = twins.get((os.path.basename(p), f.get("sha")), {p})
        if not any(covered(q) for q in group):
            missing.append(p)
    if not missing:
        return None
    out = [f"Merge refused: {full}#{number} modifies documentation with no cited owner approval: "
           + ", ".join(missing) + ".",
           "",
           *([f"Approved: {', '.join(unknown)} names no proposal or release in the store, so it covers nothing.", ""] if unknown else []),
           "Cite the approval for each, by any one of:",
           "  - a trailer in the merge's commit message, or in a commit on the branch: "
           "Doc-change-approved: \"<the owner's words>\" -> <path>",
           "  - a released doc-release record (doc-release.py close <id> released)",
           f"Ask plainly and quote whatever the owner answers ({REVIEW}).", ""]
    co = dr.Checkout(root) if root else None
    for p in missing:
        if co:
            try:
                out.append(dr.text(dr.route(co, p, branch=branch)))
            except Exception:
                out.append(f"{p}: doc-route.py could not route it.")
        else:
            out.append(f"{p}: no local checkout of {full}, so doc-route.py was not asked.")
        named = [r for r in releases if (dr.call_file(r) or (None,))[0] == full and dr.call_file(r)[2] == p]
        out += [describe(r, opened, by_path[p].get("patch")) for r in named] or ["  No doc release names it."]
        out.append("")
    if found is None:
        out.append("No doc-release store checkout was found, so doc releases were not read.")
    return "\n".join(out).rstrip()


def hook():
    reasons, notes = [], []
    unchecked = lambda e: notes.append("The documentation gate did not check this merge: "
                                       f"{str(e) or type(e).__name__}. Look at the pull request's documents yourself.")
    try:
        data = json.load(sys.stdin)
        found = merges(data)
    except Exception as e:     # the gate failing must never block a merge
        found = []
        unchecked(e)
    for m in found:
        try:
            reasons.append(check(*m, notes))
        except Exception as e:
            unchecked(e)
    reasons = [r for r in reasons if r]
    said = {"permissionDecision": "deny", "permissionDecisionReason": "\n\n".join(reasons + notes)} if reasons else (
        {"additionalContext": "\n\n".join(notes)} if notes else None)
    if said:
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", **said}}))
    return 0


if __name__ == "__main__":
    if "--hook" in sys.argv:
        sys.exit(hook())
    print(__doc__.split("\n\n")[1], file=sys.stderr)
    sys.exit(2)
