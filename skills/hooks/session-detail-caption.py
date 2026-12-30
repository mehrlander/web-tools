#!/usr/bin/env python3
"""UserPromptSubmit, and PostToolUse on Bash: print the session detail caption,
the line a reply closes with (docs/CONVERSATION.md, "Session detail caption"),
so that no session works it out by hand.

    `11/14 10:14am` 💬[22](https://mehrlander.github.io/web-tools/pages/turn.html#id=f701fa79&at=2026-11-14T18:14:02.118Z) `816k` [🗳️3](https://mehrlander.github.io/web-tools/app/?view=props&group=matter&role=sessions) [🎫5](https://mehrlander.github.io/web-tools/app/?view=inquiries&program=sessions&status=open) [🎙️](https://mehrlander.github.io/web-tools/app/?view=program&program=sessions)
    `11/14 11:12am` 💬[22 ◷](https://mehrlander.github.io/web-tools/pages/turn.html#id=f701fa79&at=2026-11-14T18:14:02.118Z) `816k` [🗳️1](https://mehrlander.github.io/web-tools/app/?view=props&group=matter&session=f701fa79) [🎙️](https://mehrlander.github.io/web-tools/app/?view=program&program=sessions)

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
a plain Z, as 11/14 18:14Z. 🗳️ and 🎫 are under WHAT IS OPEN, below. A
zero count is left off, and so is a part the transcript cannot supply: the time
before any owner message, the context before any response. The line closes,
after those, with the Sessions program's emoji (🎙️, its `emoji` in the
declarations below) linking that program's view (the `program` row of
cite-kinds.csv), so that every line ends on the
same mark; ‹⋯› as a code span stands in where the program has no emoji.

WHAT IS OPEN. A standing session goes on without end, so what it touched says
little of what is open now. A session that holds a role, an entry of `standing`
or `programs` in the declarations below, is therefore counted by the role:

    🗳️3   the role's open propositions with a document that waits on the owner's
           decision, by the proposition's `role` (skills/documentation/
           propositions.py), linked to the Props view filtered to that role
    🎫5   the open inquiries whose `program` is the role, linked to the
           Inquiries view filtered to that program; a program alone has these

Any other session has 🗳️ alone, the propositions with a waiting document that
the session itself wrote, linked to the Props view filtered to the session. A
worker's propositions count for a role where it filed them with --role.

Each number is what its link shows. A document waits by propositions.py's
awaited(), the rule the Props view lists a document by: one the owner has
decided and no session has landed yet is in neither, and a repository the
estate hides (`hidden` in the archive's .web-tools.json) is left out of both.
node/test/caption-counts.test.mjs holds the two together. The Props link groups
by proposition, whatever grouping the browser last used, so its heads are the
count. Both are read from the archive's last fetched origin/main, never its
working tree, which is as old as its last pull; heard() below fetches it in the
background. Without the archive there is neither. Where git could not answer in
time, the mark reads 🗳️? in place of a number, and 🎫? for a program, since a
mark left off says that nothing waits.

THE PROGRAM SESSION. A program's standing session, the one whose cloud id a
program declaration in the archive's .web-tools.json names as its `session`,
closes on that program's emoji, linking that program's page rather than the
Sessions program's; the line carries no program name. A session that holds a role of the owner's cast,
an entry of `standing` with a `page`, closes on the role's emoji, linking the
persona's page in the app, or the program whose folder holds that `page`. The cloud id is
CLAUDE_CODE_REMOTE_SESSION_ID, as `cse_<id>`, matched against a declared
`session_<id>` by the part after the first underscore; it is the id a claude.ai
link carries, which a /clear does not change. The declarations are read from
the archive, by the copy standing-sessions.py last saved there from GitHub's
main, else by the checkout's own file; WEB_TOOLS_PROGRAMS names another file, for
the tests. standing() below is the lookup, and idle-prod.py loads it to arm no
idle prod in such a session.

NEWS ON THE SESSION'S CALLS. On a prompt, a second line of context, never
part of the caption, names each of the session's calls that gained an answer
or a comment since the last prompt; heard() below says how, and why it reads
the archive's fetched origin/main rather than the checkout.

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
💬: the one the working directory is
in or, with that directory above the checkouts, the one with the most files
changed. With no checkout to link either, the count stands alone.

WHEN IT SPEAKS. On UserPromptSubmit, always. On PostToolUse only when a count
under WHAT IS OPEN differs from the one it last printed, so that a reply made
after a proposition was filed carries a fresh count. That second event follows
every Bash call, so it first compares what a commit or a fetch moves in the
archive (HEAD, its log, the branch's ref, origin/main, packed-refs) by stat,
and stops there when nothing moved: no git process and no transcript read.
UserPromptSubmit always asks git, so a move the mark missed is corrected at the
next prompt. A
subagent's Bash call is passed over, since the caption belongs to the main
conversation's reply. Between two lines the last one stands: a message the
owner sends mid-turn, and the time and context a turn adds, show in the next.

THE STATE is one small JSON file per session id under the temp directory, as
context-size-hint.py keeps its marks: the two counts last printed, the stat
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

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # for a caller that loads this file by path
import strings_file  # noqa: E402

wording = strings_file.read("session-detail-caption-strings.csv")

# The owner's time zone, the one setting the printed time reads.
OWNER_TZ = os.environ.get("OWNER_TZ") or "America/Los_Angeles"
# Every URL the line carries is a row of skills/default/cite-kinds.csv, filled
# through cite_kinds.py beside it in the plugin: session, turn, branch,
# role-props and session-props (🗳️), program-inquiries (🎫) and program (the
# closing link).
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

def _read_programs_file(path, group="programs"):
    try:
        with open(path, encoding="utf-8") as fh:
            entries = json.load(fh).get(group) or []
    except (OSError, ValueError, AttributeError):
        return []
    return [entry for entry in entries if isinstance(entry, dict)]


def declarations(environ, group="programs"):
    """The declarations of `group`, programs or standing, or [] where they
    cannot be read."""
    override = environ.get("WEB_TOOLS_PROGRAMS")
    if override:
        return _read_programs_file(os.path.expanduser(override), group)
    arch = archive(environ.get("CLAUDE_PROJECT_DIR") or os.getcwd())
    if not arch:
        return []
    # standing-sessions.py saves what it last read from GitHub's main; the
    # checkout's own manifest is as old as its last pull.
    saved = os.path.join(arch, ".git", "standing-declarations.json")
    return _read_programs_file(saved if os.path.isfile(saved) else os.path.join(arch, ".web-tools.json"), group)


def standing(environ, group="programs"):
    """The program whose declared `session` is this cloud session, or None;
    with `group` "standing", the role of the owner's cast."""
    remote = str(environ.get("CLAUDE_CODE_REMOTE_SESSION_ID") or "")
    key = remote.split("_", 1)[1] if "_" in remote else ""
    if not key:
        return None
    for program in declarations(environ, group):
        declared = str(program.get("session") or "")
        if "_" in declared and declared.split("_", 1)[1] == key and program.get("name"):
            return program
    return None


# A standing role's `page` with a page in the Web Tools app: a cabinet member's
# role page, or a document in a program's folder.
ROLE_PAGE = re.compile(r"(?:personas/(?P<persona>[\w-]+)/role\.md|programs/(?P<program>[\w-]+)/.+)")


def closing(environ):
    """The closing link: the emoji of the program it links, else `‹⋯›`. A
    session holding a role of the owner's cast closes on the role's emoji,
    linking the persona's page, or the program whose folder holds the role
    page."""
    program = standing(environ)
    role = None if program else standing(environ, "standing")
    page = ROLE_PAGE.fullmatch(str(role.get("page") or "")) if role else None
    if page:
        emoji = str(role.get("emoji") or "").strip()
        return f"[{emoji or '`‹⋯›`'}]({cite(page.lastgroup, name=page[page.lastgroup])})"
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
                ["git", "-C", repo, "diff", "origin/main...HEAD", "--name-only", "-z"],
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
                    found = [p for p in out.decode("utf-8", "replace").split("\0") if p]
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
    """Bring the owner-message count and the last message's time up to the
    transcript's last whole line, reading only what the state does not cover."""
    size = os.path.getsize(transcript)
    seen, count, last = state.get("seen"), state.get("owner"), state.get("last")
    if (state.get("transcript") != transcript or not isinstance(seen, int)
            or not isinstance(count, int) or not 0 <= seen <= size):
        seen, count, last = 0, 0, None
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
            last = entry.get("timestamp") or last
    state.update(transcript=transcript, seen=seen, owner=count, last=last)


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


def propositions():
    """skills/documentation/propositions.py, whose awaited() says which
    documents wait on the owner."""
    import importlib.util
    spec = importlib.util.spec_from_file_location("propositions", os.path.join(
        os.path.dirname(os.path.abspath(__file__)), os.pardir, "documentation", "propositions.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def inquiry_text():
    """skills/inquiries/inquiry_text.py, which reads a record's Markdown or JSON."""
    import importlib.util
    spec = importlib.util.spec_from_file_location("inquiry_text", os.path.join(
        os.path.dirname(os.path.abspath(__file__)), os.pardir, "inquiries", "inquiry_text.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def front_value(text, key):
    """A key of a Markdown record's frontmatter, unquoted, or ""."""
    head = re.match(r"---\r?\n(.*?)\r?\n---", text, re.S)
    found = re.search(rf"^{key}:[ \t]*(.*?)[ \t]*$", head.group(1), re.M) if head else None
    return found.group(1).strip("\"'") if found else ""


def batch(out, want):
    """{name: text} from what `git cat-file --batch` printed for the names
    `want`, one that is not there left out; None where the output ends early."""
    text, at = {}, 0
    for name in want:
        end = out.find(b"\n", at)
        if end < 0:
            return None
        head = out[at:end].split()
        at = end + 1
        if len(head) == 3 and head[1] == b"blob":
            text[name] = out[at:at + int(head[2])].decode("utf-8", "replace")
            at += int(head[2]) + 1
    return text


def open_items(store, short, role="", program=False):
    """What waits, as ([proposition numbers], [inquiry ids]), on the archive's
    fetched origin/main: for `role` where one is given, its open inquiries too
    where it is a `program`, else for the session `short`. One git grep names
    the files that hold the role or the session, and one cat-file reads those
    alone. ([], []) where the archive has no origin/main, and None where git
    could not answer, which is no count of nothing."""
    ref = "origin/main"

    def git(*args, data=None):
        return subprocess.run(["git", "-c", "gc.auto=0", "-C", store, *args], input=data, capture_output=True,
                              timeout=2, check=False)
    word = role or short
    asks = ["-e", f'"{"role" if role else "session"}": *"{word}"'] + (["-e", f"^program: *[\"']?{word}", "-e", f'^ *"program": *"{word}"'] if program else [])
    try:
        found = git("grep", "-lzE", *asks, ref, "--", ":(glob)propositions/*.json", *([":(glob)inquiries/*.md", ":(glob)inquiries/*.json"] if program else []))
        if found.returncode > 1:   # 1 is that no file has it
            return ([], []) if git("rev-parse", "-q", "--verify", ref).returncode else None
        paths = [h.partition(":")[2] for h in found.stdout.decode("utf-8", "replace").split("\0") if h]
        numbers = [m.group(1) for p in paths if (m := re.fullmatch(r"propositions/(\d+)\.json", p))]
        # A record's JSON file is read in place of its Markdown one, where it has both.
        records = sorted({p.rpartition(".")[0] for p in paths if p.startswith("inquiries/")})
        if not numbers and not records:
            return [], []
        want = [".web-tools.json", *(f"propositions/{n}{end}" for n in numbers for end in (".json", ".decisions.jsonl")),
                *(r + end for r in records for end in (".json", ".md"))]
        text = batch(git("cat-file", "--batch", data="".join(f"{ref}:{p}\n" for p in want).encode()).stdout, want)
    except (OSError, subprocess.SubprocessError):
        return None
    if text is None:
        return None
    try:
        hidden = json.loads(text.get(".web-tools.json") or "{}").get("hidden") or []
    except (ValueError, AttributeError):
        hidden = []
    waiting, PR = [], propositions() if numbers else None
    for n in numbers:
        try:
            p = json.loads(text[f"propositions/{n}.json"])
            rows = [json.loads(l) for l in text.get(f"propositions/{n}.decisions.jsonl", "").splitlines() if l.strip()]
            docs = [p["documents"][i - 1] for i in PR.awaited(p, rows)]
        except (KeyError, TypeError, ValueError):
            continue  # the view leaves out a record it cannot read, too
        docs = [d for d in docs if re.split(r"[@#:]", str(d.get("file") or ""))[0] not in hidden]
        if docs and (p.get("role") == role if role else any(d.get("session") == short for d in docs)):
            waiting.append(int(n))
    inquiries, IT = [], inquiry_text() if records else None
    for r in records:
        try:
            record = IT.as_markdown(text.get(r + ".json") or text.get(r + ".md", ""))
        except (KeyError, TypeError, ValueError):
            continue
        if [front_value(record, k) for k in ("program", "status")] == [role, "open"] and front_value(record, "id"):
            inquiries.append(r[len("inquiries/"):])
    return sorted(waiting), sorted(inquiries)


HEARD_EVERY = 120  # seconds between background fetches of the archive
FETCH_MARGIN = 200  # commits a shallow archive's fetch reaches past what it is known to be behind


def fetch_bound(git):
    """The history limit for a shallow archive's fetch, as arguments; none for a
    full one, which a limit would make shallow. Without it, a merge on main whose
    other parent is older than the checkout's history brings that whole history:
    gigabytes, cut off by the 90 s limit at each try, each try leaving its part
    in .git/objects/pack. The depth is the commits the checkout is behind its
    last fetched main and a margin for those since, so its own commits keep their
    place on main. --shallow-since does not serve: it cuts at that merge itself.
    Where the checkout's history and main's no longer meet, its commits have no
    place to keep, and the count would be the whole of main's history: the margin
    alone is the depth."""
    if git("rev-parse", "--is-shallow-repository").strip() != b"true":
        return []
    met = git("merge-base", "HEAD", "origin/main").strip()
    behind = git("rev-list", "--count", "HEAD..origin/main").decode().strip() if met else ""
    return [f"--depth={(int(behind) if behind.isdigit() else 0) + FETCH_MARGIN}"]


def heard(store, short, state, now):
    """One line naming this session's calls or propositions that gained an answer,
    decision, or comment since the last prompt, or "". What a session wrote
    itself is no news to it. A call or proposition met for the first time counts
    what came after the last prompt, so one filed and answered in between is
    named, and the old decisions on a proposition joined late are not. Where git
    could not read them all, nothing is said or saved, and the next prompt asks
    again from the same place."""
    def git(*args, data=None):
        try:
            return subprocess.run(["git", "-c", "gc.auto=0", "-C", store, *args], input=data, capture_output=True,
                                  timeout=5, check=False).stdout
        except (OSError, subprocess.SubprocessError):
            return b""
    if now - float(state.get("heard_fetch") or 0) >= HEARD_EVERY:
        state["heard_fetch"] = now
        try:
            subprocess.Popen(["timeout", "90", "git", "-c", "gc.auto=0", "-C", store, "fetch", "-q",
                              *fetch_bound(git), "origin", "main"],
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             start_new_session=True)
        except OSError:
            pass
    listed = git("ls-tree", "-z", "--name-only", "origin/main", "user-calls/", "doc-releases/", "doc-holds/", "propositions/").decode("utf-8", "replace").split("\0")
    if not listed[0]:
        return ""
    mine_calls = [p[len("user-calls/"):-5] for p in listed if p.startswith(f"user-calls/{short}-") and p.endswith(".json")
                  and not p.endswith(".answers.json")]
    # A doc hold lies in doc-holds/ or doc-releases/; doc-holds/ wins on a shared id.
    home = {}
    for folder in ("doc-releases", "doc-holds"):
        home.update({p[len(folder) + 1:-5]: folder for p in listed if p.startswith(f"{folder}/{short}-") and p.endswith(".json")})
    # The propositions holding this session's documents, by number.
    try:
        ids = json.loads(git("cat-file", "blob", "origin/main:propositions/ids.json") or b"{}") if "propositions/ids.json" in listed else {}
    except ValueError:
        ids = {}
    home.update({str(n): "propositions" for k, v in ids.items() if k.startswith(short + "-") for n in (v if isinstance(v, list) else [v])})
    mine_rels = sorted(home)
    since, until = str(state.get("heard_at") or ""), iso(now)[:19]
    if not mine_calls and not mine_rels:
        state["heard_at"] = until
        return ""
    answers = {p[len("user-calls/"):-len(".answers.jsonl")] for p in listed if p.startswith("user-calls/") and p.endswith(".answers.jsonl")}
    decisions = {n for n in mine_rels if f"{home[n]}/{n}.decisions.jsonl" in listed}
    want = ([f"origin/main:user-calls/{n}.answers.jsonl" for n in mine_calls if n in answers]
            + [f"origin/main:{home[n]}/{n}.decisions.jsonl" for n in mine_rels if n in decisions]
            + ["origin/main:notes/notes.jsonl"])
    blobs = batch(git("cat-file", "--batch", data="\n".join(want).encode() + b"\n"), want)
    if blobs is None:
        return ""

    def rows(path):
        """[(when it was written, whether another than this session wrote it)]"""
        out = []
        for l in blobs.get(f"origin/main:{path}", "").splitlines():
            if l.strip():
                try:
                    row = json.loads(l)
                    out.append((str(row.get("at") or "")[:19], not str(row.get("by") or "").endswith(short)))
                except (ValueError, AttributeError):
                    out.append(("", True))
        return out
    counts = {n: [rows(f"user-calls/{n}.answers.jsonl"), []] for n in mine_calls}
    rel_counts = {n: [rows(f"{home[n]}/{n}.decisions.jsonl"), []] for n in mine_rels}
    for line in blobs.get("origin/main:notes/notes.jsonl", "").splitlines():
        about = re.search(r'"about":\s*"[^"]*:(user-calls|doc-releases|doc-holds|propositions)/(' + re.escape(short) + r'-[^"]+|\d+)\.json"', line)
        if not about:
            continue
        author = (re.search(r'"author":\s*"([^"]*)"', line) or [None, ""])[1]
        if short in author:
            continue
        target = counts if about.group(1) == "user-calls" else rel_counts
        if about.group(2) in target:
            target[about.group(2)][1].append(((re.search(r'"at":\s*"([^"]*)"', line) or [None, ""])[1][:19], True))
    seen = state.get("heard") if isinstance(state.get("heard"), dict) else {}
    news, rel_news = [], []
    for bucket, dst, key_pre in ((counts, news, ""), (rel_counts, rel_news, "release:")):
        for n, sides in sorted(bucket.items()):
            was, more = seen.get(key_pre + n), []
            for k, (side, kind) in enumerate(zip(sides, ("decision" if key_pre else "answer", "comment"))):
                fresh = (side[was[k]:] if isinstance(was, list) and len(was) == 2 else
                         [row for row in side if since and row[0] > since])
                new = sum(others for _, others in fresh)
                more += [f"{new} new {kind}" + ("s" if new > 1 else "")] if new else []
            if more:
                dst.append(f"{n} ({', '.join(more)})")
            seen[key_pre + n] = [len(side) for side in sides]
    state["heard"], state["heard_at"] = seen, until
    msgs = []
    if news:
        msgs.append(wording("calls").format(news="; ".join(news)))
    if rel_news:
        msgs.append(wording("propositions").format(news="; ".join(rel_news)))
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


def local(now, zone=OWNER_TZ):
    """The time `now` in the owner's zone and True, or in UTC and False when
    the zone cannot be loaded."""
    from datetime import datetime, timezone
    try:
        from zoneinfo import ZoneInfo
        return datetime.fromtimestamp(now, ZoneInfo(zone)), True
    except Exception:
        return datetime.fromtimestamp(now, timezone.utc), False


def day(now, zone=OWNER_TZ):
    """The owner's date at the time `now`, as YYYY-MM-DD; standing-pass.py
    writes it where the owner reads a date."""
    return local(now, zone)[0].strftime("%Y-%m-%d")


def clock(now, zone=OWNER_TZ):
    """The time `now` as month/day hour:minute in the owner's zone, or in UTC
    with a Z when the zone cannot be loaded."""
    at, zoned = local(now, zone)
    if not zoned:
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

    store = archive(root)
    moved = mark([store]) if store else ""
    if event == "PostToolUse" and state.get("mark") == moved and "open" in state:
        return
    program = standing(os.environ)
    held = program or standing(os.environ, "standing")
    role = held["name"] if held else ""
    items = open_items(store, session[:8], role, bool(program)) if store else ([], [])
    waiting, inquiries = map(len, items) if items else ("?", "?" if program else 0)
    state["mark"] = moved
    if event == "PostToolUse" and (not items or state.get("open") == [waiting, inquiries]):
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
        repos = checkouts(root)
        url = branch_page(repos, [len(found) for found in changed(repos)], str(payload.get("cwd") or root))
        if url:
            glyph = "🗨️"
    shown = counted(count, started_by(event, payload))
    parts = [f"{glyph}[{shown}]({url})" if url else f"{glyph}{shown}"]
    if context:
        parts.append(f"`{(context + 500) // 1000}{KILO}`")
    if waiting:
        parts.append(f"[🗳️{waiting}]({cite('role-props', name=role) if role else cite('session-props', short=session[:8])})")
    if inquiries:
        parts.append(f"[🎫{inquiries}]({cite('program-inquiries', name=role)})")
    parts.append(closing(os.environ))

    news = heard(store, session[:8], state, now) if store and event == "UserPromptSubmit" else ""
    state["open"] = [waiting, inquiries] if items else None
    save(path, state)
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": event,
        "additionalContext": joined([f"`{clock(now)}`"] + parts) + "\n" + wording("close") + (f"\n{news}" if news else ""),
    }}))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
