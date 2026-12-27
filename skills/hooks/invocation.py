#!/usr/bin/env python3
"""UserPromptSubmit: when the owner's prompt says an invocation, a word or
phrase he uses as a request (SPUR, TOUR, "dish", "pass", "caveman"), add what
saying it asks for to the session's context, so every such word reaches a
session the same way, from one list.

THE LIST. The Lists view's Invocations list, lists/invocations.json in
web-tools-private, is authoritative. Each item is one invocation:

  text   the name, as the owner says it
  note   what saying it asks for
  case   `exact` (coined capitals: "TOUR" matches, "tour" does not) or `any`
         (an ordinary word dictation may capitalize). Default: `exact` when
         the name is all capitals, else `any`.
  match  regular expressions for the phrase forms that say it, such as
         "give me the dish". Default: the name as a whole word.
  skill  a portable skill whose SKILL.md text is added with the note, so
         nothing depends on the session choosing to load it.
  kind   `draft` marks a working name, and its entry says so.

FIRING. An `exact` invocation fires on every prompt that says it. An `any`
invocation fires once per session, since an ordinary word recurs in its plain
sense. Several matches are added in list order. Text inside a harness
block (a subagent's report, a task notification, a system reminder) is not
read, since a word quoted there is not the owner's request.

THE SKILL TEXT. The skill is read beside this hook (the plugin root holds both
hooks/ and each skill's folder), frontmatter dropped. Claude Code caps a
hook's additionalContext at 10,000 characters and keeps only a 2,000-character
preview past it, so when a skill's text would not fit, the entry tells the
session to load the skill with the Skill tool instead.

FINDING THE LIST. The payload's cwd and each folder above it are tried as a
workspace, preferring web-tools-private/main, then web-tools-private-main,
then web-tools-private. The hook reads only a checkout already on disk and
makes no network call.

Silent and exit 0 on anything else: no checkout, no list, no match, or an
unparseable payload.
"""
import hashlib
import json
import os
import re
import sys
import tempfile
from pathlib import Path

LISTS = [Path("lists") / "invocations.json",
         # SUNSET(2027-01-31): the list's name before 2026-12-12. Remove once
         # no checkout still carries only lists/acronyms.json.
         Path("lists") / "acronyms.json"]
SKILLS = Path(__file__).resolve().parent.parent
BUDGET = 9500  # under Claude Code's 10,000-character additionalContext cap
CAPS = re.compile(r"^[A-Z][A-Z0-9]+$")
# Harness turns (a subagent's report, a task notification, a system reminder)
# arrive as prompts too; a word quoted inside one is not the owner's request.
HARNESS = re.compile(r"<(agent-message|task-notification|system-reminder)\b.*?</\1>"
                     r"|\[SYSTEM NOTIFICATION - NOT USER INPUT\].*", re.S)


def find_list(cwd):
    """The Invocations list in the nearest canonical private checkout, or None."""
    here = Path(cwd).resolve()
    for d in [here, *here.parents]:
        for root in [d / "web-tools-private" / "main", d / "web-tools-private-main", d / "web-tools-private"]:
            for rel in LISTS:
                if (root / rel).is_file():
                    return root / rel
    return None


def entries(raw):
    """Each usable item as {name, note, exact, patterns, skill, draft}, in list order."""
    out = []
    for it in (raw.get("items") or []) if isinstance(raw, dict) else []:
        name = str(it.get("text") or "").strip()
        note = str(it.get("note") or "").strip()
        if not name or not note:
            continue
        exact = (it.get("case") or ("exact" if CAPS.match(name) else "any")) == "exact"
        flags = 0 if exact else re.IGNORECASE
        match = it.get("match")
        sources = [match] if isinstance(match, str) and match else match or [
            rf"(?<![A-Za-z0-9]){re.escape(name)}(?![A-Za-z0-9])"]
        try:
            patterns = [re.compile(s, flags) for s in sources]
        except (re.error, TypeError):
            continue
        out.append({"name": name, "note": note, "exact": exact, "patterns": patterns,
                    "skill": str(it.get("skill") or "").strip(), "draft": it.get("kind") == "draft"})
    return out


def skill_text(name):
    """A skill's SKILL.md without its frontmatter, or None."""
    if not re.fullmatch(r"[a-z0-9-]+", name):
        return None
    try:
        text = (SKILLS / name / "SKILL.md").read_text(encoding="utf-8")
    except OSError:
        return None
    return re.sub(r"\A---\n.*?\n---\n", "", text, flags=re.S).strip()


def first_time(session, name):
    """True once per session per invocation; marks it as seen."""
    key = hashlib.sha1(name.encode()).hexdigest()[:16]
    mark = os.path.join(tempfile.gettempdir(), "invocation", f"{session}-{key}")
    if os.path.exists(mark):
        return False
    os.makedirs(os.path.dirname(mark), exist_ok=True)
    open(mark, "w").close()
    return True


def main():
    try:
        payload = json.loads(sys.stdin.read() or "{}")
    except ValueError:
        return
    prompt = HARNESS.sub(" ", payload.get("prompt") or "")
    if not prompt.strip():
        return
    path = find_list(payload.get("cwd") or ".")
    if not path:
        return
    try:
        known = entries(json.loads(path.read_text(encoding="utf-8")))
    except (OSError, ValueError):
        return
    session = str(payload.get("session_id") or "nosession").replace(os.sep, "_")
    said = [e for e in known if any(p.search(prompt) for p in e["patterns"])]
    said = [e for e in said if e["exact"] or first_time(session, e["name"])]
    if not said:
        return
    blocks = [("The owner's prompt says " + ", ".join(e["name"] for e in said) +
               ", from the Invocations list (web-tools-private lists/invocations.json): words "
               "the owner uses as requests. Where a prompt uses an ordinary word in its plain "
               "sense, ignore its entry. Otherwise act on it as the entry says.")]
    for e in said:
        blocks.append(f"{e['name']}: " + ("(draft) " if e["draft"] else "") + e["note"])
    used = sum(len(b) + 2 for b in blocks)
    for e in said:
        if not e["skill"]:
            continue
        text = skill_text(e["skill"])
        block = f"The {e['skill']} skill governs {e['name']}. Its text:\n\n{text}" if text else ""
        if not text or used + len(block) + 2 > BUDGET:
            block = (f"The {e['skill']} skill governs {e['name']}. Load it now with the Skill "
                     f"tool (portable:{e['skill']}) and follow it.")
        blocks.append(block)
        used += len(block) + 2
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "UserPromptSubmit",
        "additionalContext": "\n\n".join(blocks),
    }}))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        import hook_log
        hook_log.note("invocation", e)
