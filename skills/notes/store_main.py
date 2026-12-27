"""Read and save files on the main branch of a store repository.

note.py, board.py and skills/find-session/finds.py keep their files on main of a
repository that many sessions write to at once. Each works here, in a clone of
its own at main's tip, made in a temporary folder and without file contents.
The checkout it is given is asked only for its remote and its committer. A fetch
in a shallow checkout has no good bound: with none it can follow a merge and
bring the whole history, and with --depth=1 it cuts what the checkout's own
branches stand on. The clone of web-tools-private is under 1 MB and takes about
a second (measured 2026-12-27).

A FAILED READ IS NEVER AN EMPTY FILE. read() answers None only when main's tree
has no such file; anything else git cannot do stops the command with git's own
words, before anything is saved.

A FAILED PUSH IS READ. Where another writer moved main first, the change is made
again on the new tip. Where the connection failed, the save may have landed
with only its answer lost, so main is asked for the commit before one more try.
Any other refusal stops at once and is quoted.
"""

import os
import re
import subprocess
import tempfile
import time

ATTEMPTS = 5
LIMIT = 180   # seconds for one git command
LOST = re.compile(r"non-fast-forward|fetch first|\[rejected\]|failed to update ref|cannot lock ref|incorrect old value", re.I)
BROKEN = re.compile(r"could not resolve|timed out|hung up|connection|disconnect|RPC failed|early EOF"
                    r"|returned error: 5\d\d", re.I)
# A git hook sets these, and they would point the clone at the hook's repository.
PLACE = ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_COMMON_DIR", "GIT_PREFIX")


class Main:
    """Main of the repository `checkout` came from. `name` is the script that
    asks, which opens each message."""

    def __init__(self, checkout, name):
        self.name, self.dir = name, checkout
        url = self.git("remote", "get-url", "origin").stdout.decode().strip()
        who = {k: self.git("config", k, check=False).stdout.decode("utf-8").strip() for k in ("user.name", "user.email")}
        self.tmp = tempfile.TemporaryDirectory(prefix="store-main-")
        work = os.path.join(self.tmp.name, "store")
        self.git("clone", "-q", "--depth=1", "--filter=blob:none", "--no-checkout", "--single-branch",
                 "--branch", "main", url, work)
        self.dir = work
        for key, value in who.items():
            if value:
                self.git("config", key, value)

    def stop(self, why):
        raise SystemExit(f"{self.name}: {why}")

    def git(self, *args, input=None, env=None, check=True):
        """A git command's result, in bytes: a text pipe on Windows turns each LF into CRLF."""
        place = {**{k: v for k, v in os.environ.items() if k not in PLACE}, "GIT_TERMINAL_PROMPT": "0", **(env or {})}
        try:
            done = subprocess.run(["git", "-C", self.dir, *args], input=input, capture_output=True, timeout=LIMIT, env=place)
        except subprocess.TimeoutExpired:
            done = subprocess.CompletedProcess(args, 124, b"", f"timed out after {LIMIT} s".encode())
        if check and done.returncode:
            self.stop(f"git {args[0]} failed: {said(done)}")
        return done

    def fetch(self):
        self.git("fetch", "-q", "--depth=50", "--filter=blob:none", "origin", "main")

    def read(self, path):
        """The file's text on main, None when main has no such file."""
        if not self.git("ls-tree", "-z", "--name-only", "origin/main", "--", path).stdout:
            return None
        return self.git("show", f"origin/main:{path}").stdout.decode("utf-8")

    def save(self, change, message):
        """Commit the files `change()` returns, {path: text or bytes}, onto main in
        one commit. It is called again where main moved first, so it reads what
        it changes with read(), and may stop the command to save nothing."""
        index = {"GIT_INDEX_FILE": os.path.join(self.tmp.name, "index")}
        broken = 0
        for _ in range(ATTEMPTS):
            files = change()
            self.git("read-tree", "origin/main", env=index)
            for path, body in files.items():
                blob = self.git("hash-object", "-w", "--stdin",
                                input=body.encode("utf-8") if isinstance(body, str) else body).stdout.decode().strip()
                self.git("update-index", "--add", "--cacheinfo", f"100644,{blob},{path}", env=index)
            # --missing-ok: without it write-tree fetches every blob in the tree.
            tree = self.git("write-tree", "--missing-ok", env=index).stdout.decode().strip()
            commit = self.git("commit-tree", tree, "-p", "origin/main", "-m", message).stdout.decode().strip()
            pushed = self.git("push", "-q", "origin", f"{commit}:refs/heads/main", check=False)
            if not pushed.returncode:
                return
            why, lost = said(pushed), LOST.search(said(pushed))
            if not lost and not BROKEN.search(why):
                self.stop(f"git push failed, nothing was written: {why}")
            time.sleep(1)
            try:
                self.fetch()
            except SystemExit as e:
                self.stop(f"git push failed ({why}) and main could not be read after it, so look whether it was written: {e}")
            if not self.git("merge-base", "--is-ancestor", commit, "origin/main", check=False).returncode:
                return
            broken += not lost
            if broken > 1:
                self.stop(f"git push failed twice, nothing was written: {why}")
        self.stop("push to main kept losing the race; nothing was written")


def said(done):
    return " ".join(done.stderr.decode("utf-8", "replace").split())[:400] or f"git exited {done.returncode}"


_open = {}


def main_of(checkout, name):
    """Main as it is now; a command that asks twice gets one clone, brought up to date."""
    key = os.path.realpath(checkout)
    if key in _open:
        _open[key].fetch()
    else:
        _open[key] = Main(checkout, name)
    return _open[key]


def lines(text):
    """The records of a .jsonl file. Split at line feeds alone: splitlines() also
    breaks a record at a U+2028, which JSON leaves as it is and pasted text can hold."""
    return [line for line in (text or "").split("\n") if line.strip()]
