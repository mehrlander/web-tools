#!/usr/bin/env python3
"""UserPromptSubmit: tell the session when an open pull request for a branch it
works on conflicts with its base.

GitHub starts no pull_request workflow run for a conflicted PR and reports the
missing run nowhere; the PR's `mergeable_state` reads `dirty` instead (snag
ci-run-silently-not-started). This hook reads that field.

Checkouts: the payload's cwd, its child directories and its siblings, on a
branch other than main or master, with an `origin` URL ending in owner/repo.

Reads: `gh api` finds the branch's open PR, then reads its `mergeable_state`
and head sha. One read per branch per PR_CONFLICT_HINT_INTERVAL seconds
(default 300), or RETRY after one that failed, hung or was answered `unknown`.
Checkouts are read in parallel under one 11 s deadline; a read still running
then is dropped.

Output: one notice per conflicted head sha. The sha is kept in a file under the
temp directory, keyed by repo and branch; a clean read removes it. Any other
state, including `unknown` while GitHub computes it, produces nothing.

Exits 0 silently on PR_CONFLICT_HINT=0, a missing gh, a network failure, no
open PR, or an unparseable payload or reply.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor, wait
from pathlib import Path

HERE = str(Path(__file__).resolve().parent)
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import pr_cache  # noqa: E402

DEFAULT_INTERVAL = 300
RETRY = 60     # seconds before a read that gave no answer is tried again
TIMEOUT = 5
DEADLINE = 11  # all reads together, inside hooks.json's 15 s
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


def gh_result(endpoint, jq):
    try:
        res = subprocess.run(["gh", "api", endpoint, "--jq", jq], capture_output=True,
                             text=True, timeout=TIMEOUT)
        return res.returncode == 0, res.stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        return False, ""


def gh(endpoint, jq):
    ok, out = gh_result(endpoint, jq)
    return out if ok else ""


def candidates(root):
    """root, its children and its siblings, each once."""
    out = [root]
    for parent in (root, root.parent):
        try:
            out += sorted(p for p in parent.iterdir() if p.is_dir())
        except OSError:
            pass
    return list(dict.fromkeys(p.resolve() for p in out))


def checkouts(root):
    """(owner, repo, branch) for each candidate checkout on a work branch."""
    seen = []
    for d in candidates(root):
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

    def check(owner, repo, branch):
        key = re.sub(r"[^\w.-]", "_", f"{owner}--{repo}--{branch}")
        polled = marks / f"{key}.polled"
        announced = marks / f"{key}.sha"
        try:
            if time.time() - polled.stat().st_mtime < interval():
                return None
        except OSError:
            pass
        marks.mkdir(parents=True, exist_ok=True)
        polled.write_text("")
        os.utime(polled, (time.time() - max(interval() - RETRY, 0),) * 2)
        full_repo = f"{owner}/{repo}"
        cached = pr_cache.get(full_repo, branch) if interval() > 0 else None
        if cached is not None:
            if not cached["open"]:
                os.utime(polled)
                return None
            number = str(cached["number"]) if cached.get("number") is not None else ""
        else:
            number = ""
        if not number.isdigit():
            ok, number = gh_result(
                f"repos/{owner}/{repo}/pulls?head={owner}:{branch}&state=open&per_page=1",
                ".[0].number // empty",
            )
            if number.isdigit():
                pr_cache.put(full_repo, branch, is_open=True, number=int(number))
            else:
                if ok:
                    os.utime(polled)
                    pr_cache.put(full_repo, branch, is_open=False, number=None)
                return None
        state, sha = json.loads(gh(f"repos/{owner}/{repo}/pulls/{number}",
                                   "[.mergeable_state, .head.sha]"))
        if state not in ("unknown", None):  # which GitHub says while it works the answer out
            os.utime(polled)
        if state != "dirty":
            if state == "clean" and announced.exists():
                announced.unlink()
            return None
        if announced.exists() and announced.read_text().strip() == sha:
            return None
        announced.write_text(sha)
        return (f"PR #{number} in {owner}/{repo} (branch {branch}) conflicts with its base "
                f"at {sha[:8]}. GitHub will not run CI on it until the conflict is gone.")

    found = checkouts(root)
    lines = []
    if found:
        pool = ThreadPoolExecutor(max_workers=len(found))
        futures = [pool.submit(check, *f) for f in found]
        done, _ = wait(futures, timeout=DEADLINE)
        pool.shutdown(wait=False, cancel_futures=True)
        for fut in futures:  # checkout order, not finishing order
            if fut in done and not fut.exception() and fut.result():
                lines.append(fut.result())
    if not lines:
        return
    msg = (" ".join(lines) + " Merge the base into the branch locally and push, unless the owner "
           "has said to leave it. A local merge runs the repository's merge drivers. GitHub does "
           "not, and may report generated files as conflicted when they merge cleanly here. "
           "Mention the conflict and what you did in one line of this reply.")
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "UserPromptSubmit",
        "additionalContext": msg,
    }}))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        import hook_log
        hook_log.note("pr-conflict-hint", e)
    sys.stdout.flush()
    os._exit(0)  # do not wait on a read still running past the deadline
