#!/usr/bin/env python3
"""UserPromptSubmit, and PostToolUse on Bash: print the session detail caption,
the line a reply closes with (docs/CONVERSATION.md, "Session detail caption"),
so that no session works it out by hand.

    `11/14 10:14am` 💬[22](https://mehrlander.github.io/web-tools/pages/turn.html#id=f701fa79&at=2026-11-14T18:14:02.118Z) `816k` [✍️1](https://mehrlander.github.io/web-tools/app/?view=docs&session=f701fa79) [🎙️](https://mehrlander.github.io/web-tools/app/?view=program&program=sessions)
    `11/14 11:12am` 💬[22 ◷](https://mehrlander.github.io/web-tools/pages/turn.html#id=f701fa79&at=2026-11-14T18:14:02.118Z) `816k` [🎙️](https://mehrlander.github.io/web-tools/app/?view=program&program=sessions)

THE PARTS. The line opens with when this run printed it, as a code span, in
the owner's time zone (OWNER_TZ below): month/day, then 12-hour time with a
plain am or pm. One space separates the parts, and PILL_GAP below, a space and
a no-break space, separates two code spans. In the Claude app on an iPhone,
each single space tried between two code spans (ordinary, no-break, en, em and
thin) drew them touching, while a code span beside plain text kept its gap (the
owner's screenshots, 2026-11-21). 22 counts the messages the owner has typed,
and links the turn page (pages/turn.html) for the turn of the owner's latest
ask: `turn.html#id=<short>&at=<the ask's instant>`, the short id being the
session id's first eight characters. An ask being submitted is not in the
transcript yet, so its instant is this run's clock, which the turn page allows
a few seconds for; any other run, a turn the owner did not start included,
takes the latest owner message's timestamp. With no owner message yet the link
is the session page, `session.html#id=<short>`. A turn the
owner did not start names what started it next (WHAT STARTED THE TURN, below),
as the second line does. 816k is the
context in thousands of tokens, read the way context-size-hint.py reads it:
input_tokens + cache_read_input_tokens + cache_creation_input_tokens of the
last main-conversation response in the transcript's tail, a code span of its
own with a plain k. A zone that cannot be loaded gives UTC in 24-hour time and
a plain Z, as 11/14 18:14Z. ✍️1 counts the documents whose wording waits on
the owner's sign-off (THE SIGN-OFF, below), linked to the app's Calls view
holding the session's calls. The changed ones are the files changed against main
(`git diff origin/main...HEAD --name-only`) in the session's checkouts, which
are the checkout the project root is in and each folder directly under the
root that holds a .git, that are documentation, by governing-docs.py beside
this file (the test warn-governing-docs.sh applies). After ✍️,
🌿2 counts the session's branches and links the app's Branches view as a swipe
deck on them; the count, the deck and the merged-branch rule are
python/session-render-links.py's branch_mark(), loaded from the repository
this plugin is a folder of or, in the installed plugin, which has no python/
folder, from a session checkout that holds it; it asks git and never GitHub (its docstring, THE
MERGED CACHE). Where that script is absent or fails, the mark is left off.
After 🌿, 📄3 counts the HTML pages this session put on main, which 🌿 stops
counting once a branch merges: pages a commit carrying the session's
Claude-Session trailer added or changed, read from each checkout's origin/main
with `git log --grep` and still there (landed(), below). It links the app's
floor panel on its Pages list narrowed to the session's work,
`app/?floor=new&floor.session=<id>`, the id being the
claude.ai one (CLAUDE_CODE_REMOTE_SESSION_ID); with no such id there is no 📄.
A prompt also fetches origin/main in the background, at most every ten
minutes, so a merge made on GitHub reaches a later count. A
zero count is left off, and so is a part the transcript cannot supply: the time
before any owner message, the context before any response. The line closes,
after those, with the Sessions program's emoji (🎙️, its `emoji` in the
declarations below) linking that program's view (the `program` row of
cite-kinds.csv), so that every line ends on the
same mark; ‹⋯› as a code span stands in where the program has no emoji.

THE PROGRAM SESSION. A program's standing session, the one whose cloud id a
program declaration in web-tools' .web-tools.json names as its `session`,
closes on that program's emoji, linking that program's page rather than the
Sessions program's; the line carries no program name. The cloud id is
CLAUDE_CODE_REMOTE_SESSION_ID, as `cse_<id>`, matched against a declared
`session_<id>` by the part after the first underscore; it is the id a claude.ai
link carries, which a /clear does not change. The declarations are read from
the plugin marketplace's clone of web-tools, which tracks main, so a declaration
reaches every session without a pull; WEB_TOOLS_PROGRAMS names another file, for
the tests. standing() below is the lookup, and check-in.py loads it to arm no
check-in in such a session.

THE SIGN-OFF is read from the session's user calls in the archive checkout,
`user-calls/<short>-<slug>.json` (the user-calls skill, skills/user-calls/SKILL.md,
holds the schema). A documentation call names its document as
`owner/repo@ref:path`, and the latest such call for a repo and path, by
`created`, decides it: waiting while that call is `open`, signed off once it
is not. ✍️ counts the paths whose latest call is open, whether or not the test
above takes the path for documentation, and the changed documents no call
names; documents with the same text in one checkout count once, so a copy the
commit hook writes from its source goes with it. The ✍️ links the first open
documentation call in the Docs view's Held tab,
`app/?view=docs&session=<short>&item=<short>-<slug>`, or with none
open that view without `call`. Without the archive there is no ✍️.

NEWS ON THE SESSION'S CALLS. On a prompt, a second line of context, never
part of the caption, names each of the session's calls that gained an answer
or a comment since the last prompt; heard() below says how, and why it reads
the archive's fetched origin/main rather than the checkout.

NOTES ADDRESSED TO THE SESSION. The same read of the archive's notes (one
`git cat-file --batch` a prompt) also yields the notes whose `to` names this
session (skills/notes/note.py, READER_FORMS): `claude:<short>` for the first
eight characters of its local id or of its claude.ai id, or the name of a
program whose standing session it is (standing_programs(), below). A note it
wrote itself, or has been shown before, is passed over, and so is one older
than TO_DAYS, since the seen ids live in the temp state file, which a new
container starts without. Each note is one line: its id, author and subject,
and its text cut at TO_CHARS, with the note.py command that prints it whole.
At most TO_MAX print, then the command that lists the rest.

THE OWNER'S MESSAGES are told by the harness's own test for a person's words.
A `user` entry whose origin is {"kind": "human"} is a message typed between
turns. A message sent while the model was working is an `attachment` entry of
type queued_command with the same origin. The queue-operation entry that takes
that message off the queue (reason absorbed_mid_turn) repeats it under the same
id and is not counted; the same two entry types carry task notifications and
agent messages, whose origin says so. Counting takes a pass over the whole
transcript, 30 ms on a 20 MB one, so the count is kept in the state file with
the number of bytes it covers, and a run reads only what was appended since.

THE PROMPT BEING SUBMITTED is not in the transcript when UserPromptSubmit runs.
Watched 2026-11-13 on Claude Code 2.1.323, for an owner's prompt and for an
agent's message: while this event's hooks ran, the transcript ended at the
queue-operation entries for the prompt, and its `user` entry was written
between 40 and 80 ms later. So an owner's prompt adds one to the count. Two
tests decide it. The event also fires for a task notification or an agent
message, which the opening of the prompt gives away (NOT_OWNER). And should a
harness write the entry first, the prompt is already counted when the newest
owner entry carries the same text and no response has followed it.

WHAT STARTED THE TURN. On UserPromptSubmit for a prompt that is not the
owner's, a glyph folded into the count names its source, read from the prompt:
◷ time (a scheduled task), ↯ an outside event (PR activity, a channel event),
⚑ something this session left running (a background command, a Monitor),
🧑‍🔧 this session's own helper agent, and 🧑‍💼 another session. An emoji follows
the number directly and a text glyph after one space, as `💬[88🧑‍🔧]` and
`💬[88 ↯]`. An opening `<agent-message` or "Another Claude" is a helper
agent's hand-back when it carries "[Subagent hand-back]" and another session's
message otherwise; `<cross-session-message` is another session's and `<channel`
an outside event's. A task notification names its source in its summary.
Queued remote notifications list their origins there, as "1 unread
notification (GitHub activity on a subscribed PR: 1)", "scheduled trigger (the
stored prompt of a routine or task on this account)" or "message from another
Claude session"; a summary that lists two origins gets both glyphs, in its
order. A background agent's summary reads `Agent "<description>" finished` and
a background command's `Background command "<description>" ...`; any other
task notification counts as left running. Any other prompt the owner did not
type gets no glyph. A Stop hook that sends a turn back writes a `user` entry
opening "Stop hook feedback" and fires no UserPromptSubmit (read 2026-11-16 in
a Claude Code 2.1.325 transcript), so a turn it continues has no line of its
own to name it in.

THE LINK. The session page exists only where the session archive is checked
out, found as session-record.sh finds it: a checkout among the project root,
its children and its siblings whose .web-tools.json declares "sessions" and
whose store holds tools/on-stop.sh, or SESSIONS_STORE, whose checkout is the
nearest folder above it holding a .git. Without one the count
links the branch page of the current checkout instead, under 🗨️ rather than
💬 (not 🌿, which is the branch mark's alone): the one the working directory is
in or, with that directory above the checkouts, the one with the most files
changed. With no checkout to link either, the count stands alone.

WHEN IT SPEAKS. On UserPromptSubmit, always. On PostToolUse only when the ✍️
count differs from the one it last printed, so that a reply made after a
commit of a document carries a fresh count. That second event follows every Bash call, so it first
compares what a commit, a checkout or a fetch moves in each checkout (HEAD, its
log, the branch's ref, origin/main, packed-refs) by stat, and stops there when
nothing moved: no git process and no transcript read. UserPromptSubmit always
asks git, so a move the mark missed is corrected at the next prompt. A
subagent's Bash call is passed over, since the caption belongs to the main
conversation's reply. Between two lines the last one stands: a message the
owner sends mid-turn, and the time and context a turn adds, show in the next.

THE STATE is one small JSON file per session id under the temp directory, as
context-size-hint.py keeps its marks: the ✍️ count last printed, the stat
mark, and the owner-message count with the bytes it covers.

Silent and exit 0 on anything else: an unparseable payload, no session id, or
any failure along the way. It never blocks a prompt.
"""
import json
import os
import re
import subprocess
import sys
import time

# The owner's time zone, the one setting the printed time reads.
OWNER_TZ = os.environ.get("OWNER_TZ") or "America/Los_Angeles"
# Every URL the line carries is a row of skills/default/cite-kinds.csv, filled
# through cite_kinds.py beside it in the plugin: session, turn, branch,
# session-calls (✍️), session-pages (📄, the floor panel's Pages list narrowed
# to this session's work) and program (the closing link).
# How far back a session's landed commits are looked for, and how often the
# checkouts' origin/main is fetched for them in the background.
LANDED_SINCE = "30.days.ago"
LANDED_FETCH = 600
PROGRAMS = os.path.join("~", ".claude", "plugins", "marketplaces", "web-tools", ".web-tools.json")
PILL_GAP = " \u00a0"
TAIL = 400_000
USAGE = ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")
NOT_OWNER = ("<task-notification", "<agent-message", "<cross-session-message", "<channel",
             "[SYSTEM", "<system", "Another Claude")


_CITE = []


def cite(kind, **fields):
    """The URL of a cite-kinds.csv row, the module loaded once."""
    if not _CITE:
        import importlib.util
        path = os.path.join(os.path.dirname(os.path.abspath(__file__)), os.pardir, "default", "cite_kinds.py")
        spec = importlib.util.spec_from_file_location("cite_kinds", path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        _CITE.append(module)
    return _CITE[0].url(kind, **fields)


def temp_dir():
    """tempfile.gettempdir()'s answer without importing tempfile, which adds a
    quarter to this script's start and would be paid after every Bash call."""
    for name in ("TMPDIR", "TEMP", "TMP"):
        path = os.environ.get(name)
        if path and os.path.isdir(path):
            return path
    if os.path.isdir("/tmp"):
        return "/tmp"
    import tempfile
    return tempfile.gettempdir()


def load(path):
    try:
        with open(path, encoding="utf-8") as fh:
            state = json.load(fh)
        return state if isinstance(state, dict) else {}
    except (OSError, ValueError):
        return {}


def save(path, state):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    scratch = f"{path}.{os.getpid()}"
    with open(scratch, "w", encoding="utf-8") as fh:
        json.dump(state, fh)
    os.replace(scratch, path)


# ── The program session ─────────────────────────────────────────────────────

def _read_programs_file(path):
    try:
        with open(path, encoding="utf-8") as fh:
            programs = json.load(fh).get("programs") or []
    except (OSError, ValueError, AttributeError):
        return []
    return [program for program in programs if isinstance(program, dict)]


def declarations(environ):
    """The program declarations, or [] where they cannot be read."""
    override = environ.get("WEB_TOOLS_PROGRAMS")
    if override:
        return _read_programs_file(os.path.expanduser(override))
    merged = _read_programs_file(PROGRAMS)
    seen = {p.get("name") for p in merged if p.get("name")}
    arch = archive(environ.get("CLAUDE_PROJECT_DIR") or os.getcwd())
    if arch:
        for p in _read_programs_file(os.path.join(arch, ".web-tools.json")):
            name = p.get("name")
            if not name or name not in seen:
                if name:
                    seen.add(name)
                merged.append(p)
    return merged


def standing(environ):
    """The program whose declared `session` is this cloud session, or None."""
    remote = str(environ.get("CLAUDE_CODE_REMOTE_SESSION_ID") or "")
    key = remote.split("_", 1)[1] if "_" in remote else ""
    if not key:
        return None
    for program in declarations(environ):
        declared = str(program.get("session") or "")
        if "_" in declared and declared.split("_", 1)[1] == key and program.get("name"):
            return program
    return None


def standing_programs(environ):
    """The names of every program whose declared `session` is this cloud session."""
    remote = str(environ.get("CLAUDE_CODE_REMOTE_SESSION_ID") or "")
    key = remote.split("_", 1)[1] if "_" in remote else ""
    if not key:
        return []
    return [str(p["name"]) for p in declarations(environ)
            if p.get("name") and "_" in str(p.get("session") or "") and str(p["session"]).split("_", 1)[1] == key]


def closing(environ):
    """The closing link: the emoji of the program it links, else `‹⋯›`."""
    program = standing(environ)
    name = program["name"] if program else "sessions"
    if not program:
        program = next((p for p in declarations(environ) if p.get("name") == name), {})
    emoji = str(program.get("emoji") or "").strip()
    return f"[{emoji or '`‹⋯›`'}]({cite('program', name=name)})"


# ── The checkouts, and what moved in them ───────────────────────────────────

def checkouts(root):
    """The session's git checkouts: the one the root is in, and each folder
    directly under the root that holds a .git."""
    found = []
    here = root
    while True:
        if os.path.exists(os.path.join(here, ".git")):
            found.append(here)
            break
        parent = os.path.dirname(here)
        if parent == here:
            break
        here = parent
    try:
        names = sorted(os.listdir(root))
    except OSError:
        names = []
    for name in names:
        path = os.path.join(root, name)
        if path not in found and os.path.exists(os.path.join(path, ".git")):
            found.append(path)
    return found


def git_dirs(repo):
    """A checkout's git directory and the directory its refs live in. They
    differ in a linked worktree, whose .git is a file naming the first."""
    git = os.path.join(repo, ".git")
    if os.path.isfile(git):
        with open(git, encoding="utf-8") as fh:
            pointer = fh.read().strip()
        if pointer.startswith("gitdir:"):
            git = os.path.normpath(os.path.join(repo, pointer[7:].strip()))
    common = git
    try:
        with open(os.path.join(git, "commondir"), encoding="utf-8") as fh:
            common = os.path.normpath(os.path.join(git, fh.read().strip()))
    except OSError:
        pass
    return git, common


def stamp(path):
    try:
        st = os.stat(path)
        return f"{st.st_mtime_ns}.{st.st_size}"
    except OSError:
        return "-"


def mark(repos):
    """One string that changes whenever HEAD or origin/main moves in a checkout,
    from a read of HEAD and four stat calls each."""
    parts = []
    for repo in repos:
        try:
            git, common = git_dirs(repo)
            with open(os.path.join(git, "HEAD"), encoding="utf-8") as fh:
                head = fh.read().strip()
        except OSError:
            parts.append(repo)
            continue
        ref = head[4:].strip() if head.startswith("ref:") else ""
        parts.append(" ".join([
            repo, head,
            stamp(os.path.join(git, "logs", "HEAD")),
            stamp(os.path.join(common, ref)) if ref else "-",
            stamp(os.path.join(common, "refs", "remotes", "origin", "main")),
            stamp(os.path.join(common, "packed-refs")),
        ]))
    return "\n".join(parts)


def changed(repos):
    """The files changed against main in each checkout, as lists of paths, the
    git commands run side by side. A checkout with no origin/main has none."""
    import subprocess
    runs = []
    for repo in repos:
        try:
            runs.append(subprocess.Popen(
                ["git", "-C", repo, "diff", "origin/main...HEAD", "--name-only"],
                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL))
        except OSError:
            runs.append(None)
    names = []
    for run in runs:
        found = []
        if run is not None:
            try:
                out, _ = run.communicate(timeout=4)
                if run.returncode == 0:
                    found = out.decode("utf-8", "replace").splitlines()
            except subprocess.TimeoutExpired:
                run.kill()
        names.append(found)
    return names


# ── The transcript ──────────────────────────────────────────────────────────

def text_of(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(str(block.get("text") or "") for block in content
                         if isinstance(block, dict) and block.get("type") == "text")
    return ""


def human(origin):
    return isinstance(origin, dict) and origin.get("kind") == "human"


def owner_words(entry):
    """What the owner typed in this entry, or None when the entry is not a
    message of the owner's."""
    if not isinstance(entry, dict) or entry.get("isSidechain"):
        return None
    if entry.get("type") == "user":
        if (not human(entry.get("origin")) or entry.get("isMeta")
                or entry.get("isCompactSummary") or "toolUseResult" in entry):
            return None
        message = entry.get("message")
        return text_of(message.get("content") if isinstance(message, dict) else None)
    if entry.get("type") == "attachment":
        sent = entry.get("attachment")
        if isinstance(sent, dict) and sent.get("type") == "queued_command" and human(sent.get("origin")):
            return text_of(sent.get("prompt"))
    return None


def count_owner(transcript, state):
    """Bring the owner-message count and the first message's time up to the
    transcript's last whole line, reading only what the state does not cover."""
    size = os.path.getsize(transcript)
    seen, count, first = state.get("seen"), state.get("owner"), state.get("first")
    last = state.get("last")
    if (state.get("transcript") != transcript or not isinstance(seen, int)
            or not isinstance(count, int) or not 0 <= seen <= size):
        seen, count, first, last = 0, 0, None, None
    with open(transcript, "rb") as fh:
        fh.seek(seen)
        for raw in fh:
            if not raw.endswith(b"\n"):
                break  # a line still being written; the next run reads it whole
            seen += len(raw)
            if b'"human"' not in raw:
                continue
            try:
                entry = json.loads(raw)
            except ValueError:
                continue
            if owner_words(entry) is None:
                continue
            count += 1
            first = first or entry.get("timestamp")
            last = entry.get("timestamp") or last
    state.update(transcript=transcript, seen=seen, owner=count, first=first, last=last)


def tail_facts(transcript):
    """From the transcript's tail: the context tokens of the last
    main-conversation response, or None; and the text of an owner's prompt that
    no response has followed, or None."""
    with open(transcript, "rb") as fh:
        fh.seek(0, os.SEEK_END)
        start = max(0, fh.tell() - TAIL)
        fh.seek(start)
        lines = fh.read().split(b"\n")
    if start:
        lines = lines[1:]  # the first line is cut partway
    unanswered, answered = None, False
    for raw in reversed(lines):
        if b'"usage"' not in raw and (answered or unanswered is not None or b'"human"' not in raw):
            continue
        try:
            entry = json.loads(raw)
        except ValueError:
            continue
        if not isinstance(entry, dict) or entry.get("isSidechain"):
            continue
        if entry.get("type") == "assistant":
            answered = True
            message = entry.get("message")
            usage = message.get("usage") if isinstance(message, dict) else None
            tokens = sum(int(usage.get(k) or 0) for k in USAGE) if isinstance(usage, dict) else 0
            if tokens:  # a notice the harness writes in the model's place counts none
                return tokens, unanswered
        elif not answered and unanswered is None and entry.get("type") == "user":
            unanswered = owner_words(entry)
    return None, unanswered


def submitting(event, payload, unanswered):
    """Whether this run is an owner's prompt on its way in and not yet counted."""
    prompt = payload.get("prompt")
    if event != "UserPromptSubmit" or not isinstance(prompt, str) or prompt.lstrip().startswith(NOT_OWNER):
        return False
    return unanswered is None or unanswered.strip() != prompt.strip()


# The glyph for each source of a turn the owner did not start: time, an outside
# event, something this session left running, this session's own helper agent,
# and another session. The two persona glyphs are emoji, which follow the count
# with no space; the three text glyphs follow it after one.
TIME, EVENT, LEFT_RUNNING, HELPER, OTHER_SESSION = "◷", "↯", "⚑", "🧑‍🔧", "🧑‍💼"
EMOJI = (HELPER, OTHER_SESSION)

# The origins a task notification's summary names, and the glyph for each.
ORIGINS = (("GitHub activity", EVENT), ("scheduled trigger", TIME),
           ("Claude session", OTHER_SESSION))


def started_by(event, payload):
    """The glyph, or glyphs, for what started a turn the owner did not start,
    or "" for an owner's prompt or any other event."""
    prompt = payload.get("prompt")
    if event != "UserPromptSubmit" or not isinstance(prompt, str):
        return ""
    text = prompt.lstrip()
    if not text.startswith(NOT_OWNER):
        return ""
    if text.startswith(("<agent-message", "Another Claude")):
        return HELPER if "[Subagent hand-back]" in text else OTHER_SESSION
    if text.startswith("<cross-session-message"):
        return OTHER_SESSION
    if text.startswith("<channel"):
        return EVENT
    summary = re.search(r"<summary>(.*?)</summary>", text, re.S) if text.startswith("<task-notification") else None
    if not summary:
        return LEFT_RUNNING if text.startswith("<task-notification") else ""
    said = summary.group(1).strip()
    if said.startswith('Agent "'):
        return HELPER
    if said.startswith(('Background command "', 'Monitor')):
        return LEFT_RUNNING
    found = sorted((said.find(phrase), glyph) for phrase, glyph in ORIGINS if phrase in said)
    return "".join(dict.fromkeys(glyph for _, glyph in found)) or LEFT_RUNNING


def counted(count, glyphs):
    """The count with the glyphs folded in: an emoji directly after the number,
    a text glyph after one space."""
    if not glyphs:
        return str(count)
    return f"{count}{glyphs}" if glyphs.startswith(EMOJI) else f"{count} {glyphs}"


# ── The line ────────────────────────────────────────────────────────────────

def archive(root):
    """The session archive's checkout, found by session-record.sh's test, or
    "" when it is not checked out."""
    explicit = os.environ.get("SESSIONS_STORE")
    if explicit:
        if not os.path.isfile(os.path.join(explicit, "tools", "on-stop.sh")):
            return ""
        here = os.path.abspath(explicit)
        while not os.path.exists(os.path.join(here, ".git")):
            if os.path.dirname(here) == here:
                return os.path.dirname(os.path.abspath(explicit))
            here = os.path.dirname(here)
        return here
    folders = [root]
    parent = os.path.dirname(root)
    for base in [root] + ([] if parent in ("", os.sep, ".", root) else [parent]):
        try:
            folders += [os.path.join(base, name) for name in sorted(os.listdir(base))]
        except OSError:
            pass
    estate = ""
    if os.path.basename(root) == "main" and parent not in ("", os.sep, ".", root):
        estate = os.path.dirname(parent)
    elif os.path.basename(parent) == "worktrees":
        estate = os.path.dirname(os.path.dirname(parent))
    if estate and estate not in ("", os.sep, ".", root, parent):
        try:
            folders += [os.path.join(estate, name, "main") for name in sorted(os.listdir(estate))]
        except OSError:
            pass
    for folder in folders:
        try:
            with open(os.path.join(folder, ".web-tools.json"), "rb") as fh:
                raw = fh.read()
        except OSError:
            continue
        if b'"sessions"' not in raw:
            continue
        try:
            declared = json.loads(raw).get("sessions")
        except (ValueError, AttributeError):
            continue
        if (isinstance(declared, str) and declared
                and os.path.isfile(os.path.join(folder, declared, "tools", "on-stop.sh"))):
            return folder
    return ""


def origin_slug(repo):
    """A checkout's owner/repo, lowercased, read from its git config's origin
    without running git, or ""."""
    try:
        _, common = git_dirs(repo)
        with open(os.path.join(common, "config"), encoding="utf-8") as fh:
            config = fh.read()
    except OSError:
        return ""
    section = re.search(r'\[remote "origin"\]([^\[]*)', config)
    url = re.search(r"^\s*url\s*=\s*(\S+)", section.group(1), re.M) if section else None
    slug = re.search(r"[:/]([^/:]+)/([^/]+?)(?:\.git)?/?$", url.group(1)) if url else None
    return f"{slug.group(1)}/{slug.group(2)}".lower() if slug else ""


def engine():
    """governing-docs.py, loaded by path since its name is hyphenated."""
    import importlib.util
    spec = importlib.util.spec_from_file_location(
        "governing_docs", os.path.join(os.path.dirname(os.path.abspath(__file__)), "governing-docs.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _read_folder_json(folder, short):
    try:
        files = sorted(n for n in os.listdir(folder) if n.startswith(short + "-") and n.endswith(".json"))
    except OSError:
        return []
    out = []
    for name in files:
        try:
            with open(os.path.join(folder, name), encoding="utf-8") as fh:
                obj = json.load(fh)
        except (OSError, ValueError):
            continue
        if isinstance(obj, dict):
            out.append({"slug": name[len(short) + 1:-5], **obj})
    return out


def awaiting(repos, names, store, short):
    """The count of documents still waiting on the owner's sign-off, and the
    slug of the session's first open documentation call or held release, or ""."""
    calls = _read_folder_json(os.path.join(store, "user-calls"), short)
    releases = _read_folder_json(os.path.join(store, "doc-releases"), short)
    return waiting(calls, repos, names, short, releases=releases)


def waiting(calls, repos, names, short, releases=None):
    """awaiting's count and slug from the session's calls and doc-releases as parsed
    JSON, so user-call.py's `brief` counts ✍️ the way this line does."""
    latest = {}
    items = [(c, c.get("kind") == "documentation", c.get("status") == "open") for c in (calls or []) if isinstance(c, dict)]
    items += [(r, True, r.get("status") == "held") for r in (releases or []) if isinstance(r, dict)]
    for call, is_doc, is_open in items:
        if not is_doc:
            continue
        if not str(call.get("id") or short + "-").startswith(short + "-"):
            continue
        named = re.fullmatch(r"([^/\s]+/[^@:\s]+)(?:@[^:\s]+)?:(\S+)", str(call.get("file") or ""))
        if not named:
            continue
        key, when = (named.group(1).lower(), named.group(2)), str(call.get("created") or "")
        if key not in latest or when >= latest[key][0]:
            latest[key] = (when, is_open, str(call.get("slug") or str(call.get("id"))[len(short) + 1:]))
    open_calls = sorted((when, slug) for when, is_open, slug in latest.values() if is_open)
    # A changed document that no call or release names waits too. Documents with
    # the same text in one checkout are one document: a copy the commit hook
    # writes from its source (skills/default/ from docs/) is signed off with it.
    uncalled = set()
    test = None
    for repo, found in zip(repos, names):
        found = [rel for rel in found if rel.endswith((".md", ".json"))]
        if not found:
            continue
        test = test or engine()
        cache, slug, groups = {}, origin_slug(repo), {}
        for rel in found:
            if not test.documentation(repo, rel, cache):
                continue
            try:
                with open(os.path.join(repo, rel), "rb") as fh:
                    text = fh.read()
            except OSError:
                text = rel.encode()
            groups.setdefault(text, []).append((slug, rel))
        uncalled.update(tuple(g[0]) for g in groups.values() if not any(k in latest for k in g))
    return len(open_calls) + len(uncalled), open_calls[0][1] if open_calls else ""


HEARD_EVERY = 120  # seconds between background fetches of the archive


TO_DAYS = 30     # a note addressed to the session older than this is not shown
TO_CHARS = 280   # how much of a note's text the line carries
TO_MAX = 5       # notes shown a prompt
NOTE_PY = os.path.join(os.path.dirname(os.path.abspath(__file__)), os.pardir, "notes", "note.py")


def addressed(notes, readers, own, state, now):
    """One line showing the notes whose `to` names any of `readers`, not
    written by `own` and not shown before, oldest first; or "". The ids shown
    are kept in the state under "to_seen"."""
    seen = state.get("to_seen") if isinstance(state.get("to_seen"), list) else []
    known, fresh = set(seen), []
    floor = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(now - TO_DAYS * 86400))
    for line in notes.splitlines():
        if '"to"' not in line:
            continue
        try:
            n = json.loads(line)
        except ValueError:
            continue
        to = n.get("to") if isinstance(n, dict) else None
        if not isinstance(to, list) or not any(r in readers for r in to):
            continue
        nid, author = str(n.get("id") or ""), str(n.get("author") or "")
        if not nid or nid in known or str(n.get("at") or "") < floor:
            continue
        if any(o and (author == f"claude:{o}" or o in author) for o in own):
            continue
        known.add(nid)
        fresh.append(n)
    if not fresh:
        return ""
    state["to_seen"] = (seen + [n["id"] for n in fresh])[-500:]
    fresh.sort(key=lambda n: str(n.get("at") or ""))
    cmd = f"python3 {os.path.normpath(NOTE_PY)}"
    shown = []
    for n in fresh[:TO_MAX]:
        text = " ".join(str(n.get("text") or "").split())
        if len(text) > TO_CHARS:
            text = text[:TO_CHARS - 1].rstrip() + "…"
        shown.append(f"{n['id']} from {n.get('author')} about {n.get('about')}: \"{text}\" ({cmd} show {n['id']})")
    more = len(fresh) - TO_MAX
    tail = f" {more} more: {cmd} to {readers[0]}." if more > 0 else ""
    return (f"Notes addressed to you ({', '.join(readers)}) that you have not seen: "
            + "; ".join(shown) + "." + tail)


def heard(store, short, state, now, readers=(), own=()):
    """One line naming this session's calls or doc-releases that gained an answer,
    decision, or comment since the last prompt, and the notes addressed to the
    session it has not been shown (addressed(), above), or ""."""
    def git(*args, data=None):
        try:
            return subprocess.run(["git", "-c", "gc.auto=0", "-C", store, *args], input=data, capture_output=True,
                                  timeout=5, check=False).stdout
        except (OSError, subprocess.SubprocessError):
            return b""
    if now - float(state.get("heard_fetch") or 0) >= HEARD_EVERY:
        state["heard_fetch"] = now
        try:
            subprocess.Popen(["timeout", "90", "git", "-c", "gc.auto=0", "-C", store, "fetch", "-q", "origin", "main"],
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             start_new_session=True)
        except OSError:
            pass
    listed = git("ls-tree", "--name-only", "origin/main", "user-calls/", "doc-releases/").decode("utf-8", "replace").split()
    mine_calls = [p[len("user-calls/"):-5] for p in listed if p.startswith(f"user-calls/{short}-") and p.endswith(".json")
                  and not p.endswith(".answers.json")]
    mine_rels = [p[len("doc-releases/"):-5] for p in listed if p.startswith(f"doc-releases/{short}-") and p.endswith(".json")]
    answers = {p[len("user-calls/"):-len(".answers.jsonl")] for p in listed if p.startswith("user-calls/") and p.endswith(".answers.jsonl")}
    decisions = {p[len("doc-releases/"):-len(".decisions.jsonl")] for p in listed if p.startswith("doc-releases/") and p.endswith(".decisions.jsonl")}
    want = ([f"origin/main:user-calls/{n}.answers.jsonl" for n in mine_calls if n in answers]
            + [f"origin/main:doc-releases/{n}.decisions.jsonl" for n in mine_rels if n in decisions]
            + ["origin/main:notes/notes.jsonl"])
    out, blobs, at = git("cat-file", "--batch", data="\n".join(want).encode() + b"\n"), {}, 0
    for spec in want:
        nl = out.find(b"\n", at)
        if nl < 0:
            break
        head = out[at:nl].split()
        if len(head) == 3 and head[1] == b"blob":
            size = int(head[2])
            blobs[spec] = out[nl + 1:nl + 1 + size].decode("utf-8", "replace")
            at = nl + 1 + size + 1
        else:
            at = nl + 1
    counts = {n: [sum(1 for l in blobs.get(f"origin/main:user-calls/{n}.answers.jsonl", "").splitlines() if l.strip()), 0]
              for n in mine_calls}
    rel_counts = {n: [sum(1 for l in blobs.get(f"origin/main:doc-releases/{n}.decisions.jsonl", "").splitlines() if l.strip()), 0]
                  for n in mine_rels}
    for line in blobs.get("origin/main:notes/notes.jsonl", "").splitlines():
        about = re.search(r'"about":\s*"[^"]*:(user-calls|doc-releases)/(' + re.escape(short) + r'-[^"]+)\.json"', line)
        if not about:
            continue
        author = (re.search(r'"author":\s*"([^"]*)"', line) or [None, ""])[1]
        if short in author:
            continue
        target = counts if about.group(1) == "user-calls" else rel_counts
        if about.group(2) in target:
            target[about.group(2)][1] += 1
    seen = state.get("heard") if isinstance(state.get("heard"), dict) else {}
    news, rel_news = [], []
    for bucket, dst, key_pre in ((counts, news, ""), (rel_counts, rel_news, "release:")):
        for n, (a, c) in sorted(bucket.items()):
            sk = key_pre + n
            was = seen.get(sk)
            if isinstance(was, list) and len(was) == 2:
                kind = "decision" if key_pre else "answer"
                more = [f"{a - was[0]} new {kind}" + ("s" if a - was[0] > 1 else "")] if a > was[0] else []
                more += [f"{c - was[1]} new comment" + ("s" if c - was[1] > 1 else "")] if c > was[1] else []
                if more:
                    dst.append(f"{n} ({', '.join(more)})")
            seen[sk] = [a, c]
    state["heard"] = seen
    msgs = []
    if readers:
        to_line = addressed(blobs.get("origin/main:notes/notes.jsonl", ""), readers, own, state, now)
        if to_line:
            msgs.append(to_line)
    if news:
        msgs.append("Your user calls changed since the last prompt: " + "; ".join(news)
                    + ". Read them with user-call.py answers <id>, which prints the answer and the comments.")
    if rel_news:
        msgs.append("Your doc releases changed since the last prompt: " + "; ".join(rel_news)
                    + ". Read them with doc-release.py decisions <id>.")
    return " ".join(msgs)


def branch_page(repos, counts, cwd):
    """The branch page of the current checkout, or "" when none can be named."""
    if not repos:
        return ""
    inside = [repo for repo in repos if cwd == repo or cwd.startswith(repo + os.sep)]
    repo = max(inside, key=len) if inside else repos[counts.index(max(counts))]
    import subprocess

    def git(*args):
        run = subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True, timeout=4)
        return run.stdout.strip() if run.returncode == 0 else ""

    slug = re.search(r"[:/]([^/:]+)/([^/]+?)(?:\.git)?/?$", git("remote", "get-url", "origin"))
    if not slug:
        return ""
    branch = git("symbolic-ref", "--short", "-q", "HEAD")
    return cite("branch", repo=f"{slug.group(1)}/{slug.group(2)}", branch=branch)


def cloud_id(environ):
    """This session's claude.ai id, the part after the prefix in
    CLAUDE_CODE_REMOTE_SESSION_ID (cse_<id>), which is the part after
    session_ in the Claude-Session trailer its commits carry; or ""."""
    raw = str(environ.get("CLAUDE_CODE_REMOTE_SESSION_ID") or "")
    found = re.fullmatch(r"(?:cse_|session_)?([A-Za-z0-9]{12,})", raw)
    return found.group(1) if found else ""


def landed(repos, cloud):
    """The HTML pages on each checkout's origin/main that a commit carrying
    this session's trailer added or changed and that are still there, as
    (checkout, path) pairs, one per page across checkouts of one repository.
    Git only, two commands a checkout, the logs side by side."""
    import subprocess
    if not cloud:
        return []
    runs, seen = [], set()
    for repo in repos:
        try:
            common = git_dirs(repo)[1]
        except OSError:
            continue
        if common in seen:
            continue
        seen.add(common)
        try:
            runs.append((repo, subprocess.Popen(
                ["git", "-C", repo, "log", "origin/main", f"--since={LANDED_SINCE}", "-F",
                 f"--grep=Claude-Session: https://claude.ai/code/session_{cloud}",
                 "--diff-filter=AMR", "--name-only", "--format="],
                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)))
        except OSError:
            pass
    found = []
    for repo, run in runs:
        try:
            out, _ = run.communicate(timeout=4)
        except subprocess.TimeoutExpired:
            run.kill()
            continue
        if run.returncode != 0:
            continue
        pages = sorted({p for p in out.decode("utf-8", "replace").splitlines()
                        if p.endswith((".html", ".htm")) and p != "pages/index.html"})
        if not pages:
            continue
        try:
            there = subprocess.run(["git", "-C", repo, "ls-tree", "--name-only", "origin/main", "--", *pages],
                                   capture_output=True, text=True, timeout=4)
        except (OSError, subprocess.SubprocessError):
            continue
        found += [(repo, p) for p in there.stdout.splitlines() if p]
    return found


def fetch_main(repos, state, now):
    """Fetches origin/main in each checkout in the background, at most every
    LANDED_FETCH seconds, so a merge made on GitHub reaches the 📄 count by a
    later prompt without this run waiting on the network."""
    import subprocess
    if now - float(state.get("fetched") or 0) < LANDED_FETCH:
        return
    state["fetched"] = now
    for repo in repos:
        try:
            subprocess.Popen(["timeout", "90", "git", "-C", repo, "fetch", "-q", "origin", "main"],
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             start_new_session=True)
        except OSError:
            pass


def pages_mark(repos, environ):
    """The 📄N mark: N pages this session put on main, linking the floor
    panel's Pages list narrowed to the session's work; or ""."""
    cloud = cloud_id(environ)
    count = len(landed(repos, cloud))
    return f"[📄{count}]({cite('session-pages', cloud=cloud)})" if count else ""


def render_links_script(root):
    """session-render-links.py: beside this file when it runs from a web-tools
    checkout (skills/hooks/ -> python/), else in one of the session's
    checkouts, since the installed plugin is a copy of skills/ alone and has
    no python/ folder beside it. None where neither holds it."""
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), os.pardir, os.pardir)
    for base in [here, *checkouts(root)]:
        script = os.path.normpath(os.path.join(base, "python", "session-render-links.py"))
        if os.path.isfile(script):
            return script
    return None


def branch_mark(root):
    """The 🌿N mark, from session-render-links.py's branch_mark(), or "" on
    any failure or where render_links_script() finds no copy of that script."""
    script = render_links_script(root)
    if not script:
        return ""
    try:
        import importlib.util
        spec = importlib.util.spec_from_file_location("_session_render_links", script)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module.branch_mark(root)
    except Exception:
        return ""


KILO, DAY, HOUR, MINUTE = "k", "d", "h", "m"


def elapsed(seconds):
    """A span as 45m under an hour, 7h under a day, 1d 2h after; the caption
    no longer shows one, but topic-context.py beside this file reads it."""
    minutes = max(0, int(seconds)) // 60
    if minutes < 60:
        return f"{minutes}{MINUTE}"
    hours = minutes // 60
    if hours < 24:
        return f"{hours}{HOUR}"
    return f"{hours // 24}{DAY} {hours % 24}{HOUR}"


def clock(now, zone=OWNER_TZ):
    """The time `now` as month/day hour:minute in the owner's zone, or in UTC
    with a Z when the zone cannot be loaded."""
    from datetime import datetime, timezone
    try:
        from zoneinfo import ZoneInfo
        at = datetime.fromtimestamp(now, ZoneInfo(zone))
    except Exception:
        at = datetime.fromtimestamp(now, timezone.utc)
        return f"{at.month}/{at.day} {at.hour}:{at.minute:02d}Z"
    marker = "am" if at.hour < 12 else "pm"
    return f"{at.month}/{at.day} {(at.hour + 11) % 12 + 1}:{at.minute:02d}{marker}"


def iso(now):
    """An epoch time as the transcript writes one: UTC, to the millisecond."""
    from datetime import datetime, timezone
    return datetime.fromtimestamp(now, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + f"{int(now * 1000) % 1000:03d}Z"


def joined(parts):
    """The line: one space between two parts, PILL_GAP between two code spans."""
    line = parts[0]
    for before, part in zip(parts, parts[1:]):
        line += (PILL_GAP if before.startswith("`") and part.startswith("`") else " ") + part
    return line


def main():
    try:
        payload = json.loads(sys.stdin.read() or "{}")
    except ValueError:
        return
    if not isinstance(payload, dict) or payload.get("agent_id"):
        return
    session = str(payload.get("session_id") or "")
    if not re.fullmatch(r"[\w.-]+", session):
        return
    event = payload.get("hook_event_name") or "UserPromptSubmit"
    root = os.environ.get("CLAUDE_PROJECT_DIR") or payload.get("cwd") or os.getcwd()
    path = os.path.join(temp_dir(), "session-detail-caption", session)
    state = load(path)

    repos = checkouts(root)
    moved = mark(repos)
    if event == "PostToolUse" and state.get("mark") == moved and "waiting" in state:
        return
    names = changed(repos)
    counts = [len(found) for found in names]
    store = archive(root)
    waiting, call = awaiting(repos, names, store, session[:8]) if store else (0, "")
    state["mark"] = moved
    if event == "PostToolUse" and state.get("waiting") == waiting:
        save(path, state)
        return

    transcript = payload.get("transcript_path")
    context, unanswered = None, None
    if isinstance(transcript, str) and os.path.isfile(transcript):
        count_owner(transcript, state)
        context, unanswered = tail_facts(transcript)
    count = state.get("owner") if isinstance(state.get("owner"), int) else 0
    now = float(os.environ.get("SESSION_CAPTION_NOW") or time.time())  # a fixed clock, for the tests
    if submitting(event, payload, unanswered):
        count += 1

    glyph, url = "💬", ""
    if store:
        ask = iso(now) if submitting(event, payload, unanswered) else state.get("last")
        url = (cite("turn", short=session[:8], at=ask) if isinstance(ask, str) and ask
               else cite("session", short=session[:8]))
    else:
        url = branch_page(repos, counts, str(payload.get("cwd") or root))
        if url:
            glyph = "🗨️"
    shown = counted(count, started_by(event, payload))
    parts = [f"{glyph}[{shown}]({url})" if url else f"{glyph}{shown}"]
    if context:
        parts.append(f"`{(context + 500) // 1000}{KILO}`")
    if waiting:
        short = session[:8]
        calls = cite("session-calls", short=short, call=call)
        parts.append(f"[✍️{waiting}]({calls})")
    deck = branch_mark(root)
    if deck:
        parts.append(deck)
    landed_pages = pages_mark(repos, os.environ)
    if landed_pages:
        parts.append(landed_pages)
    if event == "UserPromptSubmit" and cloud_id(os.environ) and os.environ.get("SESSION_RENDER_LINKS_NO_GH") != "1":
        fetch_main(repos, state, now)
    parts.append(closing(os.environ))

    news = ""
    if store and event == "UserPromptSubmit":
        cloud = cloud_id(os.environ)
        own = [session[:8]] + ([cloud[:8]] if cloud else [])
        readers = [f"claude:{o}" for o in own] + standing_programs(os.environ)
        news = heard(store, session[:8], state, now, readers, own)
    state["waiting"] = waiting
    save(path, state)
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": event,
        "additionalContext": joined([f"`{clock(now)}`"] + parts)
                             + "\nClose the reply with that line, unchanged, as its session detail caption."
                             + (f"\n{news}" if news else ""),
    }}))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
