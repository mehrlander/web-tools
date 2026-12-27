#!/usr/bin/env python3
"""UserPromptSubmit: say when the default skill files changed since the session
last read them, so it reviews them before it answers.

THE FILES. skills/default/ holds SKILL.md and three of the documents it lists for the
session to read, CONVERSATION.md, QUALIFIED-WRITING.md and WORKING-MANDATE.md
(copies of docs/, rewritten by the commit hook); the fourth,
documentation/SKILL.md, sits beside the folder. A session takes them in once, at
start or after a compaction, and keeps that copy for the rest of its life.

THE GAP. The plugin moves to main at every start and resume (refresh-plugin.sh),
but invoke-default.sh's instruction reaches a session at startup and compaction
and never at resume: across six sessions' records on 2026-10-28 it arrived at
every startup and every compaction and at none of 71 resumes. So a resumed
session answers from the copy it read days ago. Measured over 72 sessions from
2026-10-14 to 2026-10-28: 550 of 1,880 owner prompts were answered while the
session's CONVERSATION.md lagged main.

THE TEST. The harness writes "Base directory for this skill: <dir>" into the
transcript each time it loads a skill, and for the plugin that directory names
the commit: .../portable/<commit>/default. The last such entry is the copy the
session holds. Only the harness's own entries count (isMeta, and the text opens
with the phrase): a session that reads other sessions' records prints the same
phrase in tool output, and a reply can quote it. This hook's own plugin root is
the copy the plugin carries now.
Old copies stay on disk beside the new one, so the two folders are compared
file by file: no git, no network, no state.

THE VERSIONS. hooks/doc-versions.csv in each copy of the plugin holds the
versions of each document in the default skill, the last in force, copied from
web-tools docs/doc-versions.csv by the commit hook. A file the message names gets the
version now and the one the session read. A file with no version in either copy,
or in an older plugin that carries no such CSV, gets its name alone.

IT CLEARS ITSELF. Invoking /portable:default again writes a new base-directory
line naming the current copy, and the next check finds nothing to say. When the
copy the session read is no longer on disk (a fresh container), the files cannot
be compared, so it says they may have changed; one re-read settles that too.

Silent and exit 0 on anything else: no transcript, no load of the default skill
in it, a plugin root it cannot read, or an unparseable payload.
"""
import csv
import json
import os
import re
import sys
from pathlib import Path

MARK = "Base directory for this skill: "
LISTED = re.compile(r"\$\{CLAUDE_SKILL_DIR\}/([^\s`]+\.md)")
LOAD = re.compile(re.escape(MARK) + r"(\S+?/portable/([0-9a-f]{7,40})/default)(?![\w/.-])")


def last_load(transcript):
    """The default skill's folder and commit at its last load, or None."""
    found = None
    with open(transcript, encoding="utf-8", errors="replace") as fh:
        for line in fh:
            if MARK not in line:
                continue
            try:
                entry = json.loads(line)
            except ValueError:
                continue
            if not entry.get("isMeta"):
                continue
            content = (entry.get("message") or {}).get("content")
            parts = content if isinstance(content, list) else [{"type": "text", "text": content}]
            for part in parts:
                text = part.get("text") if isinstance(part, dict) else None
                m = LOAD.match(text.replace("\\", "/")) if isinstance(text, str) else None
                if m:
                    found = (Path(m.group(1)), m.group(2))
    return found


def bytes_of(path):
    try:
        return path.read_bytes()
    except OSError:
        return None


def changed(read, now):
    """Names of the files that differ between two copies of the skill: SKILL.md and
    the documents either copy lists. What else lies in the folder is code and data
    for the hooks."""
    listed = {rel for folder in (read, now) for rel in
              LISTED.findall((bytes_of(folder / "SKILL.md") or b"").decode("utf-8", "replace"))}
    return sorted(rel.removeprefix("../") for rel in {"SKILL.md", *listed} if bytes_of(read / rel) != bytes_of(now / rel))


def versions(folder):
    """{document: version} as the plugin holding `folder` carries it, or {}."""
    try:
        with open(folder.parent / "hooks" / "doc-versions.csv", encoding="utf-8", newline="") as fh:
            return {r["document"]: r["version"] for r in csv.DictReader(fh)}
    except (OSError, ValueError, KeyError, csv.Error):
        return {}


def named(name, was, now):
    """A changed file as the message names it. Its document is in docs/ for a
    copy, else in the default skill, else beside it."""
    for doc in ("docs/" + name, "skills/default/" + name, "skills/" + name):
        if was.get(doc) and now.get(doc):
            if was[doc] == now[doc]:
                return f"{name} (changed, still version {now[doc]})"
            return f"{name} (now version {now[doc]}; you read version {was[doc]})"
    return name


def main():
    try:
        payload = json.loads(sys.stdin.read() or "{}")
    except ValueError:
        return
    transcript = payload.get("transcript_path") or ""
    root = os.environ.get("CLAUDE_PLUGIN_ROOT") or ""
    if not transcript or not root or not os.path.isfile(transcript):
        return
    now = Path(root) / "default"
    if not now.is_dir():
        return
    load = last_load(transcript)
    if not load:
        return
    read, commit = load
    if read == now:
        return
    current = Path(root).name[:7]
    if read.is_dir():
        names = changed(read, now)
        if not names:
            return
        was, held = versions(read), versions(now)
        names = [named(n, was, held) for n in names]
        msg = (f"You last read the default skill files at commit {commit[:7]}. The plugin now "
               f"carries {current}. Changed since: {', '.join(names)}. Invoke "
               "/portable:default and review them before your next response.")
    else:
        msg = (f"You last read the default skill files at commit {commit[:7]}. The plugin now "
               f"carries {current}, and the copy you read is no longer on disk, so they may have "
               "changed. Invoke /portable:default and review them before your next response.")
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "UserPromptSubmit",
        "additionalContext": msg,
    }}))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        import hook_log
        hook_log.note("default-files-hint", e)
    sys.exit(0)
