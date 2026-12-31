#!/usr/bin/env python3
"""main-verdict.py: how the full suite came out on main after a merge.

    main-verdict.py <merge sha>  wait for the Tests run on that commit, print its
                                 result and the tests that failed; exit 1 on a failure

A web-tools pull request waits for 30 seconds of the tests nearest its change
(npm run test:quick, in .github/workflows/test.yml). The full suite runs on main
after the merge, so a fault the quick set missed shows there, on a commit no pull
request watches any more. The session that merged it knows the change best, so it
runs this in the background and is woken by its result.
"""
import json
import re
import subprocess
import sys
import time

REPO = "mehrlander/web-tools"
FIRST, EVERY, LIMIT = 540, 90, 2700  # seconds; a run on main takes 10 to 17 minutes


def api(path):
    r = subprocess.run(["gh", "api", path], capture_output=True, text=True)
    return r.stdout if r.returncode == 0 else ""


def run_of(sha):
    try:
        runs = json.loads(api(f"repos/{REPO}/actions/workflows/test.yml/runs?head_sha={sha}&event=push") or "{}")
        return next(iter(runs.get("workflow_runs", [])), None)
    except ValueError:
        return None


def failed_tests(log):
    """The tests a spec reporter's closing summary names, each once."""
    tail = log.rpartition("failing tests:")[2]
    return list(dict.fromkeys(m[1].strip() for m in re.finditer(r"✖ (.+?)(?: \([\d.]+ms\))?\s*$", tail, re.M)))


def watch(sha, sleep=time.sleep):
    waited, step, run = 0, FIRST, run_of(sha)
    while not (run and run["status"] == "completed") and waited < LIMIT:
        sleep(step)
        waited, step = waited + step, EVERY
        run = run_of(sha)
    if not run:
        print(f"No Tests run started on main for {sha[:12]}.")
        return 0
    if run["status"] != "completed":
        print(f"The Tests run on main for {sha[:12]} had not finished after {waited // 60} minutes: {run['html_url']}")
        return 0
    if run["conclusion"] == "success":
        print(f"main passed the full suite at {sha[:12]}.")
        return 0
    print(f"main did not pass the full suite at {sha[:12]} ({run['conclusion']}): {run['html_url']}")
    jobs = json.loads(api(f"repos/{REPO}/actions/runs/{run['id']}/jobs?per_page=100") or "{}").get("jobs", [])
    for job in (j for j in jobs if j["conclusion"] == "failure"):
        print(f"  {job['name']}")
        for name in failed_tests(api(f"repos/{REPO}/actions/jobs/{job['id']}/logs"))[:20]:
            print(f"    {name}")
    print("The session that merged repairs it: fix it on a new branch now. If main was already failing before this merge, say so to the Testing session.")
    return 1


def main():
    if len(sys.argv) != 2 or not re.fullmatch(r"[0-9a-f]{7,40}", sys.argv[1]):
        print(__doc__)
        return 2
    return watch(sys.argv[1])


if __name__ == "__main__":
    sys.exit(main())
