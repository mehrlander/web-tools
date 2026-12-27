#!/usr/bin/env python3
"""Staged changes to vendored copies: files whose source is in another repo.

data/vendored-copies.txt lists them, one path per line; web-tools-private's
vendored.py writes it from its registry. An edit to a copy here is overwritten
the next time the copy is refreshed from its source, so the commit rules run
this as a check. It names each staged copy and exits 1 when it names one; the
check only warns, since the refresh itself is a commit that stages copies.

    python3 python/vendored-copies.py --staged
"""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LIST = ROOT / "data" / "vendored-copies.txt"


def copies():
    if not LIST.is_file():
        sys.exit("vendored-copies: data/vendored-copies.txt is gone, so no copy can be told from a file of this repo")
    lines = LIST.read_text(encoding="utf-8").splitlines()
    return {l.strip() for l in lines if l.strip() and not l.startswith("#")}


def main(argv):
    if argv[1:] != ["--staged"]:
        sys.exit(__doc__.strip().splitlines()[-1].strip())
    staged = subprocess.run(["git", "-C", str(ROOT), "diff", "--cached", "--name-only", "-z"],
                            capture_output=True, text=True)
    if staged.returncode:
        sys.exit(f"vendored-copies: git could not list what is staged: {staged.stderr.strip()}")
    named = sorted(copies() & set(staged.stdout.split("\0")))
    for path in named:
        print(f"{path} is a vendored copy: edit its source, or the next refresh "
              "overwrites this (fine if this commit is that refresh)")
    return 1 if named else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
