#!/usr/bin/env python3
"""SessionStart (compact) hook: reprint a standing role's core documents to the
session that holds the role, after a compaction has dropped them.

A role's entry in web-tools-private's .web-tools.json may name a role page,
`page`, and a core set, `core` (standing-sessions.py, CORE DOCUMENTS, says how
each item is written). At startup and on resume standing-sessions.py tells the
holder to read them. After a compaction this hook prints their text.

    standing-core.py --part <n>            the hook: part n of the text
    standing-core.py --measure <name>      the size of what a role's parts carry

WHY THE TEXT AND NOT THE INSTRUCTION. invoke-default.sh told sessions to invoke
the default skill after a compaction, and its header records what followed over
123 compactions read on 2026-12-03: the session did so before its first reply
after 61 of them. That hook then changed to printing the text, and this one
starts there.

THE PARTS. Claude Code caps each hook command's output at 10,000 characters and
replaces a longer one with a file path and a preview, so the text is cut before
its `## ` headings into parts of at most PART_BUDGET characters, and hooks.json
registers one entry for each of PARTS. A core set that needs more parts, or a
document that cannot be read, makes part 1 print the instruction instead and
the other parts nothing. PARTS is therefore the most a role can have reprinted.

WHERE THE TEXT COMES FROM. A skill is read from this plugin, which holds
web-tools' main. Any other document is read from its repository's main through
`gh api`, else from a checkout beside the project. The role comes from the
declarations standing-sessions.py last saved, so a session with no role costs a
file read and no network. Each part reads the documents for itself, and one
part's read can fail where another's succeeds; the header each part opens with
says what to do when a part is missing.

It prints nothing for a session that holds no role, one that has handed its
role off, and a role that names no documents, and exits 0 on any failure.
"""
import importlib.util
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
PARTS, PART_BUDGET = 3, 9000
WAIT = 5    # seconds GitHub gets for one document; hooks.json stops the hook at 10


def sessions_module():
    spec = importlib.util.spec_from_file_location("standing_sessions", os.path.join(HERE, "standing-sessions.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def slurp(path):
    try:
        with open(path, encoding="utf-8") as fh:
            return fh.read()
    except (OSError, ValueError):
        return ""


def text_of(doc, root):
    """One document's text, or "" where it cannot be read."""
    if doc["skill"]:
        return slurp(os.path.join(HERE, "..", doc["skill"], "SKILL.md"))
    try:
        got = subprocess.run(["gh", "api", f"repos/{doc['repo']}/contents/{doc['path']}",
                              "-H", "Accept: application/vnd.github.raw"],
                             capture_output=True, encoding="utf-8", timeout=WAIT)
        if got.returncode == 0 and got.stdout.strip():
            return got.stdout
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    name = doc["repo"].split("/")[-1]
    for base in (root, os.path.join(root, name), os.path.join(os.path.dirname(root), name)):
        if os.path.basename(base) == name:
            text = slurp(os.path.join(base, doc["path"]))
            if text.strip():
                return text
    return ""


def sections(text):
    """A document cut before each `## ` heading outside a code fence, and a
    section longer than a part cut again between lines."""
    pieces, fence = [""], False
    for line in text.splitlines(keepends=True):
        if line.lstrip().startswith("```"):
            fence = not fence
        heading = not fence and line.startswith("## ")
        if pieces[-1] and (heading or len(pieces[-1]) + len(line) > PART_BUDGET - 200):
            pieces.append("")
        pieces[-1] += line
    return pieces


def parts(docs, texts):
    """The documents' text packed in order into parts, or None where a document
    has no text or a single line is longer than a part."""
    out, cur = [], ""
    for doc, text in zip(docs, texts):
        if not text.strip():
            return None
        for i, piece in enumerate(sections(text)):
            label = f"===== {doc['label']}" + (" (continued)" if i else "") + " =====\n"
            if len(label) + len(piece) > PART_BUDGET:
                return None
            if cur and len(cur) + len(label) + len(piece) + 1 > PART_BUDGET:
                out.append(cur)
                cur = ""
            if not cur or i == 0:
                cur += ("\n" if cur else "") + label
            cur += piece
    return out + [cur] if cur else out


def read_all(docs, root):
    with ThreadPoolExecutor(max_workers=8) as pool:
        return list(pool.map(lambda d: text_of(d, root), docs))


def printed(row, n, ss, root):
    """What part `n` prints for a role's holder, or ""."""
    docs = ss.core_docs(row)
    if not docs:
        return ""
    got = parts(docs, read_all(docs, root))
    if not got or len(got) > PARTS:
        return ss.core_line(row) if n == 1 else ""
    if not 1 <= n <= len(got):
        return ""
    return (f"The core documents of the standing role {ss.title(row)}, which this session holds, part {n} of {len(got)}, "
            "reprinted after compaction: follow this text where the summary paraphrases it. Where another part is "
            f"missing, read its documents: {ss.core_names(docs)}.\n\n{got[n - 1]}")


def main(argv):
    ss = sessions_module()
    root = os.path.abspath(os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd())
    if argv[:1] == ["--measure"] and len(argv) == 2:
        row = ss.find(ss.live() or ss.read(ss.archive(os.environ)), argv[1])
        if not row:
            print(f"standing-core: no standing session is named {argv[1]!r}", file=sys.stderr)
            return 2
        docs = ss.core_docs(row)
        texts = read_all(docs, root)
        for doc, text in zip(docs, texts):
            print(f"{len(text):>7} characters  {doc['label']}" + ("" if text.strip() else "  (could not be read)"))
        got = parts(docs, texts)
        size = sum(len(p) for p in got or [])
        print(f"{size:>7} characters in {len(got or [])} parts, of at most {PARTS}")
        return 0
    try:
        n = int(argv[argv.index("--part") + 1])
        local = ss.archive(os.environ)
        session = os.environ.get("CLAUDE_CODE_REMOTE_SESSION_ID")
        row = ss.holding(ss.read(local) if local else [], session, ss.title_check(os.environ, session))
        text = printed(row, n, ss, root) if row else ""
        if text:
            print(text)
    except Exception:  # a hook never fails into the session
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
