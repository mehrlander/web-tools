#!/usr/bin/env python3
"""UserPromptSubmit: say when an open pull request for a branch this session
works on conflicts with its base, by GitHub's reckoning.

THE WHY. GitHub starts no pull_request workflow run for a PR that conflicts
with its base, and nothing announces the missing run. A session waiting on CI
sees silence and can read it as a pass (the snag ci-run-silently-not-started).
GitHub does record the conflict: each PR's `mergeable_state` reads `dirty`.
This hook reads that field and tells the session, so the silence has a name.

THE CHECKOUTS. The hook looks at the payload's cwd and the directories directly
under it, since a cloud session's root can sit above the repository checkouts.
A checkout counts when it is a git repository on a branch other than its
remote's default (main or master) and its `origin` URL ends in owner/repo.

THE READ. For each such checkout, `gh api` asks for the open PR whose head is
that branch, then reads that PR's `mergeable_state` and head sha. A branch is
asked about at most once every PR_CONFLICT_HINT_INTERVAL seconds (default 300),
so a run of quick prompts costs no more calls than one.

THE NOTICE. The hook speaks when it reads `dirty` for a PR head it has not yet
announced, and keeps the announced sha in a small file keyed by repo and branch
under the temp directory. A new push that is still in conflict is announced
again; a clean read clears the mark. `unknown` or a null state (GitHub is still
computing it) says nothing and is read again next interval.

Silent and exit 0 on anything else: PR_CONFLICT_HINT=0, no gh, no network, no
open PR, an unparseable payload or reply.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

DEFAULT_INTERVAL = 300
TIMEOUT = 8
REMOTE = re.compile(r"[/:]([\w.-]+)/([\w.-]+?)(?:\.git)?/?$")


def interval():
    try:
        value = int(os.environ.get("PR_CONFLICT_HINT_INTERVAL", ""))
    except ValueError:
        return DEFAULT_INTERVAL
    return value if value >= 0 else DEFAULT_INTERVAL


def git(cwd, *args):
    res = subprocess.run(["git", "-C", str(cwd), *args], capture_output=True,
                         text=True, timeout=TIMEOUT)
    return res.stdout.strip() if res.returncode == 0 else ""


def gh(endpoint, jq):
    res = subprocess.run(["gh", "api", endpoint, "--jq", jq], capture_output=True,
                         text=True, timeout=TIMEOUT)
    return res.stdout.strip() if res.returncode == 0 else ""


def checkouts(root):
    """(owner, repo, branch) for root and its child directories on a work branch."""
    seen = []
    for d in [root, *sorted(p for p in root.iterdir() if p.is_dir())]:
        if not (d / ".git").exists():
            continue
        branch = git(d, "rev-parse", "--abbrev-ref", "HEAD")
        if not branch or branch in ("HEAD", "main", "master"):
            continue
        m = REMOTE.search(git(d, "remote", "get-url", "origin"))
        if m and (m[1], m[2], branch) not in seen:
            seen.append((m[1], m[2], branch))
    return seen


def main():
    if os.environ.get("PR_CONFLICT_HINT") == "0":
        return
    try:
        payload = json.loads(sys.stdin.read() or "{}")
    except ValueError:
        return
    if not isinstance(payload, dict):
        return
    root = Path(payload.get("cwd") or os.getcwd())
    if not root.is_dir():
        return
    marks = Path(tempfile.gettempdir()) / "pr-conflict-hint"
    lines = []
    for owner, repo, branch in checkouts(root):
        key = re.sub(r"[^\w.-]", "_", f"{owner}--{repo}--{branch}")
        polled = marks / f"{key}.polled"
        announced = marks / f"{key}.sha"
        try:
            if time.time() - polled.stat().st_mtime < interval():
                continue
        except OSError:
            pass
        marks.mkdir(parents=True, exist_ok=True)
        polled.write_text("")
        number = gh(f"repos/{owner}/{repo}/pulls?head={owner}:{branch}&state=open&per_page=1",
                    ".[0].number // empty")
        if not number.isdigit():
            continue
        try:
            state, sha = json.loads(gh(f"repos/{owner}/{repo}/pulls/{number}",
                                       "[.mergeable_state, .head.sha]"))
        except (ValueError, TypeError):
            continue
        if state != "dirty":
            if state == "clean" and announced.exists():
                announced.unlink()
            continue
        if announced.exists() and announced.read_text().strip() == sha:
            continue
        announced.write_text(sha)
        lines.append(f"PR #{number} in {owner}/{repo} (branch {branch}) conflicts with its base, "
                     f"by GitHub's reckoning (mergeable_state dirty at {sha[:8]}), so no "
                     "pull_request CI run will start.")
    if not lines:
        return
    msg = (" ".join(lines) + " Say so in one line of this reply. To repair, merge the base into "
           "the branch locally and push: a local merge runs the repository's merge drivers, "
           "which GitHub does not, so generated files GitHub calls conflicted may resolve.")
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "UserPromptSubmit",
        "additionalContext": msg,
    }}))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
