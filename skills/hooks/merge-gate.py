#!/usr/bin/env python3
"""merge-gate.py: a PreToolUse hook that refuses a pull request's merge while a
documentation file it modifies has no cited owner approval.

    merge-gate.py --hook    PreToolUse on mcp__.*__merge_pull_request and Bash (stdin payload)

WHAT IT GATES. documentation's Review puts the owner's approval of a document's
wording before its merge, and since folder staging the edits wait on branches,
where commit-consent.py lets them through. This hook checks that merge:

  - an MCP call to merge_pull_request (owner, repo, pullNumber);
  - a Bash command whose text names repos/<owner>/<repo>/pulls/<n>/merge or
    .../pulls/<n>/ccr/auto_merge with a writing method (gh api with -X PUT, or
    with fields and no method).

It checks direct merge commands only, and is not a lock. The hook reads the
command's text, so a merge it does not spell out passes unseen: one run inside
a script file (bash chain.sh, where chain.sh runs gh api -X PUT), or one whose
URL is built from variables.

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
     the path its user call's file names when <id> is a call in the store, and
     every document otherwise, as doc-route.py --ci treats it;
  b. the same trailer in the merge call's commit message (the MCP input's
     commit_title or commit_message, or gh's -f/-F commit_message=...);
  c. a closed documentation user call whose answer approves (Approved, Apply,
     Keep, Take, Accept and the like) and whose file names the path on the pull
     request's head branch, read from the store checkout's origin/main as
     doc-route.py reads it.

ON A REFUSAL it prints, per document, doc-route.py's route for it and every user
call that names it, open or closed, with its answer, so the session sees
whether approval is missing or only its citation.

It never blocks on its own failure: no gh, no network, an unreadable payload or
a parse error lets the merge through, as doc-route.py's hook does.
"""
import importlib.util
import json
import os
import re
import shlex
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
TRAILERS = ("Doc-change-approved", "Doc-branch-approved")
APPROVING = re.compile(r"^\s*(approv|appl(y|ied)|keep|take|accept|yes\b|amended|already applied|merge approved)", re.I)
URL = re.compile(r"repos/([\w.-]+)/([\w.-]+)/pulls/(\d+)/(merge|ccr/auto_merge)\b")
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

def bash_merges(command):
    """Each merge a command's text names, one per simple command (split at
    unquoted ; & | and parentheses; a newline does not split, so a quoted
    multi-line commit message survives). gh api's method is -X/--method, else
    POST when it sends fields, else GET; a GET (the merged-yet check) or a
    DELETE (turning auto-merge off) is not a merge."""
    found = []
    try:
        lex = shlex.shlex(command, posix=True, punctuation_chars=True)
        lex.whitespace_split = True
        tokens = list(lex)
    except ValueError:
        tokens = command.split()
    segs, cur = [], []
    for t in tokens:
        if t and set(t) <= set(";&|()"):
            segs.append(cur)
            cur = []
        else:
            cur.append(t)
    segs.append(cur)
    for w in segs:
        m = next((URL.search(a) for a in w if URL.search(a)), None)
        if m:
            found += merge_of(w, m)
    return found


def merge_of(w, m):
    """[(owner, repo, number, message)] for one simple command's words `w`,
    whose URL match is `m`; empty when its method does not write."""
    method, fields, msg = None, False, []
    for i, a in enumerate(w):
        nxt = w[i + 1] if i + 1 < len(w) else ""
        if a in ("-X", "--method"):
            method = nxt.upper()
        elif a.startswith("--method="):
            method = a.split("=", 1)[1].upper()
        elif re.fullmatch(r"-X\w+", a):
            method = a[2:].upper()
        elif a in ("-f", "-F", "--field", "--raw-field"):
            fields = True
            if nxt.startswith(("commit_message=", "commit_title=")):
                value = nxt.split("=", 1)[1]
                if a in ("-F", "--field") and value.startswith("@"):
                    try:
                        with open(value[1:], encoding="utf-8") as fh:
                            value = fh.read()
                    except OSError:
                        value = ""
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
        return bash_merges(str(inp.get("command") or ""))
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


def answer_of(c):
    return str((c.get("closed") or {}).get("answer") or "")


def approving(c, repo, branch, path, dr):
    f = dr.call_file(c)
    return (c.get("status") == "closed" and f == (repo, branch, path)
            and bool(APPROVING.match(answer_of(c))))


def describe(c, dr):
    f = dr.call_file(c) or ("?", "?", "?")
    if c.get("status") == "closed":
        state = f'closed, answer "{answer_of(c)}"'
    else:
        a = c.get("_answer") or {}
        state = f'open, answered "{a.get("answer")}" {a.get("at", "")}'.rstrip() if a else "open, unanswered"
    return f"  user call {c.get('id', '?')} on {f[1]}: {state}"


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
        r = subprocess.run(["git", "-C", d, "remote", "get-url", "origin"], capture_output=True, text=True)
        m = re.search(r"([\w.-]+)/([\w.-]+?)(?:\.git)?/?$", r.stdout.strip()) if r.returncode == 0 else None
        if m and f"{m.group(1)}/{m.group(2)}".lower() == repo.lower():
            top = subprocess.run(["git", "-C", d, "rev-parse", "--show-toplevel"], capture_output=True, text=True)
            return top.stdout.strip() or d
    return None


def check(owner, repo, number, message):
    """The refusal text for one merge, or None to let it through."""
    full = f"{owner}/{repo}"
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
    calls = dr.store_calls(root or project_root()) or []
    releases = dr.store_releases(root or project_root()) or []
    ids = {c.get("id"): c for c in calls}
    for rel_obj in releases:
        ids.setdefault(rel_obj.get("id"), rel_obj)
    for i in cited:
        if i not in ids:
            return None
        f = dr.call_file(ids[i])
        if f and f[0] == full:
            paths.add(f[2])
    by_path = {f["filename"]: f for f in files}

    def release_approves(rel_obj, path):
        f = dr.call_file(rel_obj)
        if not f or f[0] != full or f[2] != path:
            return False
        if f[1] and f[1] != branch:
            return False
        dec = (rel_obj.get("closed") or rel_obj.get("_decision") or {})
        ans = str(dec.get("decision") or dec.get("answer") or "")
        return rel_obj.get("status") == "released" or bool(APPROVING.match(ans))

    def covered(p):
        return (p in paths
                or any(approving(c, full, branch, p, dr) for c in calls)
                or any(release_approves(rel_obj, p) for rel_obj in releases))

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
           "Cite the approval for each, by any one of:",
           "  - a trailer in the merge's commit message, or in a commit on the branch: "
           "Doc-change-approved: \"<the owner's words>\" -> <path>",
           f"  - a released doc-release record (doc-release.py close <id> released) or legacy closed documentation call approving {branch}",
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
        named = [c for c in calls if (dr.call_file(c) or (None,))[0] == full and dr.call_file(c)[2] == p]
        out += [describe(c, dr) for c in named] or ["  No user call names it."]
        out.append("")
    if not calls:
        out.append("No user-call store checkout was found, so user calls were not read.")
    return "\n".join(out).rstrip()


def hook():
    try:
        data = json.load(sys.stdin)
        found = merges(data)
        reasons = [r for r in (check(*m) for m in found) if r]
    except Exception:
        return 0     # the gate failing must never block a merge
    if not reasons:
        return 0
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny",
                                             "permissionDecisionReason": "\n\n".join(reasons)}}))
    return 0


if __name__ == "__main__":
    if "--hook" in sys.argv:
        sys.exit(hook())
    print(__doc__.split("\n\n")[1], file=sys.stderr)
    sys.exit(2)
