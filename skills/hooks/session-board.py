#!/usr/bin/env python3
"""SessionStart hook: print the session board's live posts, so that a post
reaches every session at its start, on resume and after a compaction.

The board is web-tools-private's lists/board.json, which sessions and the
owner post to through skills/notes/board.py. That file says what a post holds
and when one is live; this hook imports it, so the hook and `board.py show`
list the same posts in the same order.

One line per post: its id, the repository it names, its title, how long it
holds, who signed it and its link. A post with a body or images says so, and
those are left to `board.py show`, which also prints the replies, so that a
long post costs a session no more than its title. At most board.MAX posts print, pinned
ones first, then a "+N more" line. A post for one repository prints everywhere
with that repository in front of it, because a session's checkouts are often
not cloned yet when it starts.

The board is read from GitHub's main, else from a web-tools-private checkout's
last fetched origin/main, else from its working tree. Where none can be read,
one line says so and names the command, since silence would read as an empty
board. A board with no live posts prints nothing. Never fails into the
session: every path exits 0.
"""
import importlib.util
import os
import sys
from pathlib import Path

for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8")

CLI = Path(__file__).resolve().parent.parent / "notes" / "board.py"
GITHUB_WAIT, GIT_WAIT = 3, 2    # seconds; hooks.json stops the hook at 10
HEADER = ("The session board: {n} for every session. Heed each one that applies to your work. A repository in "
          "parentheses limits a post to work there. For whole posts and their replies run: python3 {cli} show. "
          "To answer one, put reply <id> \"<text>\" in place of show.")
UNREAD = ("The session board, the posts every session is to heed, could not be read. Once a web-tools-private "
          "checkout is beside the project, run: python3 {cli} show")


def board_module():
    spec = importlib.util.spec_from_file_location("board", CLI)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def read(board, root):
    """The board from the first place that has it, or None."""
    got = board.run(["gh", "api", f"repos/{board.REGISTRY}/contents/{board.BOARD_PATH}",
                     "-H", "Accept: application/vnd.github.raw"], timeout=GITHUB_WAIT)
    doc = board.parse(got.stdout) if got and got.returncode == 0 else None
    if doc:
        return doc
    checkout = board.registry_checkout(root)
    if not checkout:
        return None
    got = board.run(["git", "-C", checkout, "show", f"origin/main:{board.BOARD_PATH}"], timeout=GIT_WAIT)
    doc = board.parse(got.stdout) if got and got.returncode == 0 else None
    if doc:
        return doc
    try:
        return board.parse((Path(checkout) / board.BOARD_PATH).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def notice(board, post):
    """One post as one line, with what it leaves out named at its end."""
    more = [name for name, key in (("text", "body"), ("images", "images")) if post.get(key)]
    text = board.line({k: v for k, v in post.items() if k not in ("body", "images")})
    return text + (f" [more in `show`: {' and '.join(more)}]" if more else "")


def lines(board, doc, cli=CLI):
    posts = board.order(board.live(doc["items"]))
    if not posts:
        return []
    out = [HEADER.format(n=f"{len(posts)} live post{'' if len(posts) == 1 else 's'}", cli=cli)]
    out += [notice(board, p) for p in posts[:board.MAX]]
    if len(posts) > board.MAX:
        out.append(f"+{len(posts) - board.MAX} more in `show`.")
    return out


def main():
    try:
        board = board_module()
        doc = read(board, os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd())
        for text in lines(board, doc) if doc else [UNREAD.format(cli=CLI)]:
            print(text)
    except Exception:  # a hook never fails into the session
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
