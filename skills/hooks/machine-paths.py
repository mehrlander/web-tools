#!/usr/bin/env python3
"""machine-paths gate: refuse a commit that writes a path into one machine's
user folder into the repository.

WHAT THIS IS FOR. A file that names C:/Users/<someone>/... runs, or makes
sense, on one machine only. On 2026-10-08 PR #919 brought seven of them into
web-tools: a Gemini session's working scripts, each reading and writing that
conversation's own folder in Antigravity's directory under the owner's Windows
user folder. Nothing ran or named them, and they sat in node/render/ until a reader asked what the
Automation tab's "No route" count was. A session's working files belong in its
own scratch area (Claude Code's scratchpad, Antigravity's conversation folder),
and only a file that works from a checkout belongs in the repo. The path is the
mechanical sign of the first kind arriving where the second belongs.

WHAT IT MATCHES, in any text file:

  C:\\Users\\<name>\\ or C:/Users/<name>/   a Windows user folder
  /Users/<name>/                          a macOS user folder
  /home/<name>/                           a Linux home, except /home/user/
  antigravity/brain/                      an Antigravity conversation folder (machine-path-ok)

/home/user/ is the cloud sandbox's home, the same in every cloud session, so it
names no one's machine. A placeholder (C:\\Users\\<user>\\) is not a name and
does not match. A path segment inside a URL (/repos/<owner>/home/...) does not
match, since the match must not follow a word character, a dot, a colon, a
slash or a hyphen.

The last example names the folder itself, so its line carries the marker below,
which is how this file passes its own gate.

WHAT IT LETS THROUGH:

  docs/environment/        documents whose subject is the machines themselves
  research/**/source/      supplied material, kept verbatim
  a line carrying machine-path-ok, in a comment of the file's own kind, for a
                           path that means it (a test feeding a fake path to a
                           rejecter, say)

TWO MODES, one rule:

  machine-paths.py --staged   the lines this commit adds (git diff --cached);
                              .githooks/commit-msg calls it, so a commit that
                              matches never happens
  machine-paths.py --tree     every tracked text file; the suite runs it, so a
                              commit that skipped the hook still fails on the
                              pull request

Exit 1 with one line per finding, naming the file and line; exit 0 otherwise.
Exit 2, with git's own words, when git could not read what was to be checked.
--no-verify bypasses the hook, as it does the consent gate beside it; the suite
does not.
"""
import os
import re
import subprocess
import sys

MARKER = 'machine-path-ok'
PATTERNS = [
    ('a Windows user folder', re.compile(r'(?<![A-Za-z0-9])[A-Za-z]:[\\/]{1,2}Users[\\/]{1,2}(?!<)[^\\/\s\'"`<>|]+[\\/]', re.I)),
    ('a macOS user folder', re.compile(r'(?<![\w.:/-])/Users/(?!<)[\w.-]+/')),
    ('a Linux home folder', re.compile(r'(?<![\w.:/-])/home/(?!<|user/)[a-z][\w-]*/')),
    ('an Antigravity conversation folder', re.compile(r'antigravity[\\/]brain[\\/]', re.I)),
]


def exempt(path):
    path = path.replace('\\', '/')
    if path.startswith('docs/environment/'):
        return True
    return path.startswith('research/') and '/source/' in path


def findings(path, lines):
    """(line number, kind, text) for each line of `path` that names a machine
    path, from (number, text) pairs."""
    if exempt(path):
        return []
    out = []
    for n, text in lines:
        if MARKER in text:
            continue
        for kind, pat in PATTERNS:
            if pat.search(text):
                out.append((n, kind, text.strip()))
                break
    return out


class Unread(Exception):
    """git could not read what this was to check."""


def git(root, *args, ok=(0,)):
    # quotepath off, so an accent in a file's name does not put it in quotes.
    r = subprocess.run(['git', '-C', root, '-c', 'core.quotepath=off', *args], capture_output=True, text=True,
                       encoding='utf-8', errors='replace')
    if r.returncode not in ok:
        raise Unread(f'git {args[0]}: {r.stderr.strip() or f"exit {r.returncode}"}')
    return r.stdout


def staged(root):
    """The added lines of the staged diff, by file, with their new line numbers."""
    # The prefixes are given, since a person's settings can take them away or change them.
    diff = git(root, 'diff', '--cached', '--no-color', '--no-ext-diff', '-U0', '--diff-filter=ACMR',
               '--src-prefix=a/', '--dst-prefix=b/')
    by, path, n, left = {}, None, 0, 0
    for line in diff.split('\n'):
        if left and line.startswith('+'):
            by.setdefault(path, []).append((n, line[1:]))
            n, left = n + 1, left - 1
        elif line.startswith('+++ '):
            # A tab follows a name that holds a space; a name with a quote mark is in quotes.
            path = line[4:].rstrip('\t').strip('"').removeprefix('b/')
        elif line.startswith('@@'):
            m = re.search(r'\+(\d+)(?:,(\d+))?', line)
            n, left = int(m.group(1)), int(m.group(2) or 1)
    return by


def tree(root):
    """Every tracked text file's lines. git grep -I skips binary files."""
    out = git(root, 'grep', '-I', '-n', '-E', '-i', r'users|/home/|antigravity', '--', '.', ok=(0, 1))
    by = {}
    for line in out.split('\n'):
        m = re.match(r'(.+?):(\d+):(.*)$', line)
        if m:
            by.setdefault(m.group(1), []).append((int(m.group(2)), m.group(3)))
    return by


def main(argv):
    mode = argv[1] if len(argv) > 1 else '--staged'
    try:
        root = git(os.getcwd(), 'rev-parse', '--show-toplevel').strip()
        by = staged(root) if mode == '--staged' else tree(root)
        if mode == '--tree':
            print(f"machine-paths: {git(root, 'ls-files', '-z').count(chr(0))} tracked files searched")
    except Unread as e:
        print(f'machine-paths: nothing was checked: {e}', file=sys.stderr)
        return 2
    hits = [(p, *f) for p, lines in sorted(by.items()) for f in findings(p, lines)]
    if not hits:
        return 0
    head = 'This commit writes' if mode == '--staged' else 'Tracked files hold'
    print(f'{head} a path into one machine\'s user folder, which works on that machine only:', file=sys.stderr)
    for p, n, kind, text in hits:
        print(f'  {p}:{n}  {kind}: {text[:120]}', file=sys.stderr)
    print('A session\'s working files belong in its own scratch area, not the repo. For a line that means\n'
          f'its path, add {MARKER} in a comment on that line.', file=sys.stderr)
    return 1


if __name__ == '__main__':
    sys.exit(main(sys.argv))
