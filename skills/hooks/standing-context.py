#!/usr/bin/env python3
"""SessionStart (compact) hook: reprint a standing role's standing context to
the session that holds the role, after a compaction has dropped it.

A role's entry in web-tools-private's .web-tools.json may name a role page,
`page`, and the documents its holder keeps loaded, `context`
(standing-sessions.py, STANDING CONTEXT, says how each item is written). At
startup and on resume standing-sessions.py tells the holder to read them. After a compaction this hook prints their text.

    standing-context.py --part <n>            the hook: part n of the text
    standing-context.py --measure <name>      the size of what a role's parts carry

WHY THE TEXT AND NOT THE INSTRUCTION. invoke-default.sh told sessions to invoke
the default skill after a compaction, and its header records what followed over
123 compactions read on 2026-12-03: the session did so before its first reply
after 61 of them. That hook then changed to printing the text, and this one
starts there.

THE PARTS. Claude Code caps each hook command's output at 10,000 characters and
replaces a longer one with a file path and a preview, so the text is cut before
its `## ` headings into parts of at most PART_BUDGET characters, the opening
line that names every document included, and hooks.json registers one entry for
each of PARTS. A standing context that needs more parts, or a document that
cannot be read, makes part 1 print the instruction instead and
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

import memory
import strings_file

HERE = os.path.dirname(os.path.abspath(__file__))
PARTS, PART_BUDGET = 3, 9500
WAIT = 5    # seconds GitHub gets for one document; hooks.json stops the hook at 10
wording = strings_file.read("hook-strings.csv")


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
    """One document's text, or "" where it cannot be read. A session's memory is
    data, printed as memory.py's plain lines."""
    text = raw_of(doc, root)
    return memory.text(text) if text and os.path.basename(doc["path"]) == "memory.json" else text


def raw_of(doc, root):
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


def sections(text, budget):
    """A document cut before each `## ` heading outside a code fence, and a
    section longer than a part cut again between lines."""
    pieces, fence = [""], False
    for line in text.splitlines(keepends=True):
        if line.lstrip().startswith("```"):
            fence = not fence
        heading = not fence and line.startswith("## ")
        if pieces[-1] and (heading or len(pieces[-1]) + len(line) > budget):
            pieces.append("")
        pieces[-1] += line
    return pieces


def parts(docs, texts, budget):
    """The documents' text packed in order into parts of at most `budget`
    characters, or None where a document has no text or a single line is longer
    than a part."""
    out, cur = [], ""
    for doc, text in zip(docs, texts):
        if not text.strip():
            return None
        longest = f"===== {doc['label']} (continued) =====\n"
        for i, piece in enumerate(sections(text, budget - len(longest))):
            label = longest if i else longest.replace(" (continued) =====\n", " =====\n")
            if len(label) + len(piece) > budget:
                return None
            if cur and len(cur) + len(label) + len(piece) + 1 > budget:
                out.append(cur)
                cur = ""
            if not cur or i == 0:
                cur += ("\n" if cur else "") + label
            cur += piece
    return out + [cur] if cur else out


def read_all(docs, root):
    with ThreadPoolExecutor(max_workers=8) as pool:
        return list(pool.map(lambda d: text_of(d, root), docs))


def outputs(row, docs, texts, ss):
    """What each part prints for a role's holder, or the instruction alone
    where the text does not fit or a document has none."""
    head = {"title": ss.title(row), "names": ss.context_names(docs)}
    header = wording("standing_context") + "\n\n"
    got = parts(docs, texts, PART_BUDGET - len(header.format(n=PARTS, of=PARTS, **head)))
    if not got or len(got) > PARTS:
        return [ss.context_line(row)]
    return [header.format(n=i, of=len(got), **head) + text for i, text in enumerate(got, 1)]


def printed(row, n, ss, root):
    """What part `n` prints for a role's holder, or ""."""
    docs = ss.context_docs(row)
    out = outputs(row, docs, read_all(docs, root), ss) if docs else []
    return out[n - 1] if 1 <= n <= len(out) else ""


def main(argv):
    ss = sessions_module()
    root = os.path.abspath(os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd())
    if argv[:1] == ["--measure"] and len(argv) == 2:
        row = ss.find(ss.live() or ss.read(ss.archive(os.environ)), argv[1])
        if not row:
            print(f"standing-context: no standing session is named {argv[1]!r}", file=sys.stderr)
            return 2
        docs = ss.context_docs(row)
        texts = read_all(docs, root)
        for doc, text in zip(docs, texts):
            print(f"{len(text):>7} characters  {doc['label']}" + ("" if text.strip() else "  (could not be read)"))
        out = outputs(row, docs, texts, ss) if docs else []
        if out == [ss.context_line(row)]:
            print("Printed after a compaction: the instruction alone, since the text does not fit or a document has none")
        else:
            print(f"{sum(map(len, out)):>7} characters printed after a compaction, in {len(out)} of {PARTS} parts")
        return 0
    try:
        n = int(argv[argv.index("--part") + 1])
        local = ss.archive(os.environ)
        session = os.environ.get("CLAUDE_CODE_REMOTE_SESSION_ID")
        row = ss.holding(ss.read(local) if local else [], session, ss.title_check(os.environ, session))
        text = printed(row, n, ss, root) if row else ""
        if text:
            print(text)
    except Exception as e:  # a hook never fails into the session
        import hook_log
        hook_log.note("standing-context", e)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
