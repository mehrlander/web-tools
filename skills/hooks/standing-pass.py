#!/usr/bin/env python3
"""Pass a standing role to the session that runs this, and list who has held each.

web-tools-private's .web-tools.json declares the standing roles: each entry of
`standing`, and each entry of `programs` (standing-sessions.py reads the same
entries). A role's holder is the session its `session` names. A role's title is
its emoji, a space and its label, and the holder's session carries that title.
The owner passes a role by starting a session with the role's title;
standing-sessions.py tells that session at its start to run `take`. The pass can
also start from the holder: `hand-off` has the holder retire itself and give the
owner a prompt for the session the owner starts, so no session creates its
successor.

    standing-pass.py check --title "<title>" [--created <time>] [--parent <id>] [--dry-run]
    standing-pass.py take <name> --title "<title>" [--created <time>] [--override] [--dry-run]
    standing-pass.py hand-off [--brief <file>] [--dry-run]
    standing-pass.py status

CHECK is what standing-sessions.py asks a session for at its start. The model
reads the session's title, created_at and parent_session_id with get_session,
since a script cannot, and passes them here. Check saves the title and parent
(standing-sessions.py, TITLE CHECK). A session with a parent, one another
session created, takes no role by its title and is not asked again; its prompt
can still tell it to run take. A session with no parent whose title is a
role's takes that role, as take does.

TAKE refuses unless <title> is the role's title, with accents and case set
aside as standing-sessions.py compares names ("✂️ Feneon" is "✂️ Fénéon"); the
emoji is required. It also refuses a session that
is not newer than the holder: one the role's `past` lists, or one whose
--created time is before the holder's `since`. --override lifts that second
refusal, to return a role to an earlier session on the owner's word. It
then reads the manifest at the tip of web-tools-private's main and, unless this
session already holds the role, makes three changes to the role's entry:
`session` becomes this session's id, `since` becomes now in UTC, and the
previous holder joins the end of `past` as {session, from, to}, where `from` is
the entry's earlier `since` and is left out when the entry had none. Nothing
else in the file changes: the entry's members are edited in the file's own
text, and the result is parsed and compared with the same change made to the
parsed manifest before anything is written.

THE WRITE is a commit pushed onto main from a one-commit, blobless clone in a
temporary directory, as python/look-link.py's push() publishes a walkthrough.
The push names the commit it was made on, so GitHub refuses it when main has
moved; take then fetches the new tip, makes the change again on that text and
pushes again, up to ATTEMPTS times. A concurrent edit of the manifest is
therefore kept, and a concurrent take of the same role is seen on the retry.
--dry-run prints the change as a diff and pushes nothing.

After a write, take saves the new declarations beside the session's checkout
(standing-sessions.py, THE SAVED DECLARATIONS), so the hooks that read the
checkout name this session as the holder at once. It prints what the new
holder reads to learn the role, and the steps the model then carries out,
which no script can: setting its own title to the role's exact one where it
differs, renaming the previous holder's session where its title is still the
role's, and asking it for a brief where the session's first message carried
none. The last two do not apply after a hand-off.

HAND-OFF is run by a role's holder, in two calls. It finds the role in the
manifest on GitHub's main and refuses a session that holds none. Without
--brief it prints what the brief of the role's state covers, for the model to
write to a file. With --brief it composes the hand-off prompt from that file
(PROMPT below is the fixed part), writes it beside the brief as
hand-off-<role>-<day>.md, and prints the steps left to the model: renaming its
own session "<title> - retired <day>", the title take gives a previous holder;
stopping its idle prod and pull request events; giving the owner the prompt with
the settings to start the session with; and disabling its scheduled tasks once
the new session has recreated them.
It does not touch the manifest, which names this session as the holder until
the new session's take. For that interval it adds the prompt's path to the saved
title check (standing-sessions.py, HANDED OFF), and a take that leaves this
session the holder removes it. --dry-run prints the prompt and the steps and
writes nothing.

THE DAY in a retired title, in the prompt's heading and in its file's name is the
owner's, by session-detail-caption.py's day(). Every stored time is in UTC.

STATUS prints each role with its holder, `since` and earlier holders, from
GitHub's main, else from the checkout.

Exit 0 on a pass, a hand-off, a dry run, or a session that already holds the role; 2 on a
refusal or an unknown role; 1 where the manifest could not be read or written.
"""
import argparse
import difflib
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile
import time

MANIFEST = ".web-tools.json"
REGISTRY = "mehrlander/web-tools-private"
GROUPS = ("standing", "programs")
ATTEMPTS = 5
LOST = re.compile(r"non-fast-forward|fetch first|\[rejected\]|failed to update ref|cannot lock ref", re.I)


class Refused(Exception):
    """The command is not carried out, for a reason the caller can act on."""


def sessions_module():
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "standing-sessions.py")
    spec = importlib.util.spec_from_file_location("standing_sessions", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def this_session(environ):
    """This cloud session's id as the manifest writes one, session_<id>, or ""."""
    raw = str(environ.get("CLAUDE_CODE_REMOTE_SESSION_ID") or "").strip()
    found = re.fullmatch(r"(?:cse_|session_)([A-Za-z0-9]{12,})", raw)
    return f"session_{found.group(1)}" if found else ""


def instant(text):
    """An ISO timestamp as seconds since the epoch, or None."""
    from datetime import datetime, timezone
    try:
        at = datetime.fromisoformat(str(text).strip().replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    return (at if at.tzinfo else at.replace(tzinfo=timezone.utc)).timestamp()


def stamp(now):
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now))


# ── The change, on the parsed manifest ──────────────────────────────────────

def locate(config, name, ss):
    """The (group, index) of the role a name or label picks out, or None."""
    want = ss.plain(name)
    for group in GROUPS:
        for i, entry in enumerate(config.get(group) or []):
            if isinstance(entry, dict) and entry.get("name") and want in (
                    ss.plain(entry["name"]), ss.plain(entry.get("label") or entry["name"])):
                return group, i
    return None


def retired_title(title, day):
    """The title a session carries once it no longer holds the role `title`."""
    return f"{title} - retired {day}"


def role_title(entry):
    return f"{entry.get('emoji') or ''} {entry.get('label') or entry['name']}".strip()


def changed(entry, session, when):
    """The members a pass sets on a role's entry, {session, since, past}, or
    None when `session` already holds the role."""
    previous = str(entry.get("session") or "")
    if previous and previous.split("_", 1)[-1] == session.split("_", 1)[-1]:
        return None
    out = {"session": session, "since": when}
    if previous:
        was = {"session": previous}
        if entry.get("since"):
            was["from"] = entry["since"]
        was["to"] = when
        earlier = entry.get("past") if isinstance(entry.get("past"), list) else []
        out["past"] = earlier + [was]
    return out


# ── The same change, in the file's text ─────────────────────────────────────

SPACE = re.compile(r"[ \t\r\n]*")
DECODER = json.JSONDecoder()


def skip(text, i):
    return SPACE.match(text, i).end()


def members(text, start):
    """The members of the JSON object opening at text[start]: {key: (key
    start, value start, value end)}."""
    out = {}
    i = skip(text, start + 1)
    while text[i] != "}":
        key, after = DECODER.raw_decode(text, i)
        at = skip(text, skip(text, after) + 1)   # past the colon
        _, end = DECODER.raw_decode(text, at)
        out[key] = (i, at, end)
        i = skip(text, end)
        if text[i] == ",":
            i = skip(text, i + 1)
    return out


def elements(text, start):
    """The start of each element of the JSON array opening at text[start]."""
    out = []
    i = skip(text, start + 1)
    while text[i] != "]":
        out.append(i)
        _, end = DECODER.raw_decode(text, i)
        i = skip(text, end)
        if text[i] == ",":
            i = skip(text, i + 1)
    return out


def inline(value):
    """A value on one line, in the spacing the manifest's one-line entries use."""
    if isinstance(value, dict):
        return "{ " + ", ".join(f"{json.dumps(k, ensure_ascii=False)}: {inline(v)}" for k, v in value.items()) + " }"
    if isinstance(value, list):
        return "[" + ", ".join(inline(v) for v in value) + "]"
    return json.dumps(value, ensure_ascii=False)


def rewrite(text, group, index, change):
    """The manifest's text with one role's entry given the members of `change`.
    A member the entry has is replaced where it stands; one it lacks follows
    the member before it in the order session, since, past (the entry's last
    member, where it has none of them), on the same line in a one-line entry
    and on a line of its own otherwise."""
    start = elements(text, members(text, skip(text, 0))[group][1])[index]
    _, stop = DECODER.raw_decode(text, start)
    one_line = "\n" not in text[start:stop]
    for key in ("session", "since", "past"):
        if key not in change:
            continue
        found = members(text, start)
        if key == "past" and not one_line:
            pad = indent(text, min(found.values())[0])
            value = "[\n" + ",\n".join(f"{pad}  {inline(v)}" for v in change[key]) + f"\n{pad}]"
        else:
            value = inline(change[key])
        if key in found:
            _, at, end = found[key]
            text = text[:at] + value + text[end:]
            continue
        order = ("session", "since", "past")
        before = [found[k] for k in order[:order.index(key)] if k in found]
        after = before[-1] if before else max(found.values())   # a role with no holder: after its last member
        sep = ", " if one_line else ",\n" + indent(text, after[0])
        text = text[:after[2]] + f"{sep}{json.dumps(key)}: {value}" + text[after[2]:]
    return text


def indent(text, at):
    """The whitespace that opens the line text[at] is on."""
    line = text.rfind("\n", 0, at) + 1
    return re.match(r"[ \t]*", text[line:at]).group(0)


def passed(text, name, session, title, when, ss, created="", override=False):
    """What a take does to the manifest's text: (new text, entry before, the
    members set), with new text None when the session already holds the role.
    Raises Refused on an unknown role, on a title that is not the role's, and,
    without `override`, on a session that is not newer than the holder: one the
    role's `past` lists, or one whose `created` is before the holder's `since`."""
    config = json.loads(text)
    at = locate(config, name, ss)
    if not at:
        raise Refused(f"no standing role is named {name!r}")
    group, index = at
    entry = config[group][index]
    if not ss.same_title(title, role_title(entry)):
        raise Refused(f"the title {title!r} is not the role's title, {role_title(entry)!r}; "
                      "a session takes a role only under that title")
    change = changed(entry, session, when)
    if change is None:
        return None, entry, None
    if not override:
        mine = session.split("_", 1)[-1]
        was = any(isinstance(p, dict) and str(p.get("session") or "").split("_", 1)[-1] == mine
                  for p in (entry.get("past") if isinstance(entry.get("past"), list) else []))
        made, since = instant(created), instant(entry.get("since"))
        if was or (made is not None and since is not None and made < since):
            why = ("held this role before and passed it on" if was else
                   f"was created {created}, before the holder took the role ({entry['since']})")
            raise Refused(f"this session {why}, so it is not newer than the holder, {entry.get('session')}. "
                          "A role returns to an earlier session only on the owner's word: add --override")
    new = rewrite(text, group, index, change)
    want = json.loads(text)
    want[group][index].update(change)
    if json.loads(new) != want:
        raise RuntimeError("the edited text does not parse to the intended manifest; nothing was written")
    return new, entry, change


# ── The write ───────────────────────────────────────────────────────────────

def git(cwd, *args, check=True, inp=None, env=None):
    # Bytes in, so Windows does not turn LF into CRLF on the way to hash-object;
    # the output is decoded as text mode would, line endings included.
    done = subprocess.run(["git", "-C", str(cwd), *args], capture_output=True,
                          input=None if inp is None else inp.encode("utf-8"),
                          timeout=180, env={**os.environ, **(env or {})})
    done.stdout, done.stderr = (b.decode("utf-8").replace("\r\n", "\n").replace("\r", "\n") for b in (done.stdout, done.stderr))
    if check and done.returncode != 0:
        raise RuntimeError(f"git {' '.join(args[:2])} failed: {done.stderr.strip()}")
    return done


def origin(environ, ss):
    """The registry's remote, the committer and the web-tools-private checkout
    they were read from ("" where there is none)."""
    who, url = {}, f"https://github.com/{REGISTRY}"
    try:
        local = ss.archive(environ)
    except Exception:
        local = ""
    if local:
        got = git(local, "remote", "get-url", "origin", check=False).stdout.strip()
        url = got or url
        for key, names in (("user.name", ("GIT_AUTHOR_NAME", "GIT_COMMITTER_NAME")),
                           ("user.email", ("GIT_AUTHOR_EMAIL", "GIT_COMMITTER_EMAIL"))):
            value = git(local, "config", key, check=False).stdout.strip()
            if value:
                who.update({n: value for n in names})
    return url, who, local


def publish(url, who, edit, message, dry=False, attempts=ATTEMPTS):
    """Read the manifest at main's tip, hand its text to `edit`, and push what
    `edit` returns as one commit on that tip; where main moved first, fetch and
    go again. Returns (text read, text written or None). `edit` returning None
    writes nothing."""
    with tempfile.TemporaryDirectory() as tmp:
        work = os.path.join(tmp, "registry")
        git(tmp, "clone", "-q", "--depth=1", "--filter=blob:none", "--no-checkout",
            "--single-branch", "--branch", "main", url, work)
        for attempt in range(attempts):
            if attempt:
                git(work, "fetch", "-q", "--depth=1", "--filter=blob:none", "origin", "main")
            tip = git(work, "rev-parse", "origin/main").stdout.strip()
            text = git(work, "show", f"{tip}:{MANIFEST}").stdout
            new = edit(text)
            if new is None or dry:
                return text, new
            blob = git(work, "hash-object", "-w", "--stdin", inp=new).stdout.strip()
            env = {"GIT_INDEX_FILE": os.path.join(tmp, "index")}
            git(work, "read-tree", tip, env=env)
            git(work, "update-index", "--add", "--cacheinfo", f"100644,{blob},{MANIFEST}", env=env)
            tree = git(work, "write-tree", "--missing-ok", env=env).stdout.strip()
            commit = git(work, "commit-tree", tree, "-p", tip, "-m", message, env=who).stdout.strip()
            pushed = git(work, "push", "-q", "origin", f"{commit}:refs/heads/main", check=False)
            if pushed.returncode == 0:
                return text, new
            if not LOST.search(pushed.stderr):
                raise RuntimeError("git push failed: " + pushed.stderr.strip())
            time.sleep(2)
    raise RuntimeError("main kept moving; the pass was not written")


# ── The commands ────────────────────────────────────────────────────────────

def reading(entry, group, ss):
    """What a new holder reads: what says what the role is, and then the
    role's standing context, where the entry lists one."""
    page = ss.context_docs({"page": entry.get("page"), "group": group})
    context = ss.context_docs({"context": entry.get("context"), "repo": entry.get("repo")})
    return account(entry, group, page) + (
        f"\nThe role's standing context, which its holder keeps loaded: {ss.context_names(context)}. "
        "Read each whole before the first step." if context else "")


def account(entry, group, page):
    """Where the role is described: the program's charter, the role page, or
    the description the manifest gives a role that has neither."""
    scope = str(entry.get("scope") or entry.get("description") or "").strip()
    if group == "programs" and entry.get("path"):
        return (f"What the role is: the program's charter, {REGISTRY}:{entry['path']}/README.md"
                + (f" (scope: {scope})" if scope else "") + ". Read it before the first step.")
    if page:
        return f"What the role is: its role page, {page[0]['label']}. Read it before the first step."
    if scope:
        return f"What the role is, by the manifest: {scope}"
    return ("What the role is: the manifest gives this role no description and no charter. "
            "The previous holder's brief is the only account of it; ask the owner where that falls short.")


def record(ss, environ, session, saved):
    """Write a session's title check, where it has a place to keep one."""
    path = ss.title_path(environ, session)
    if not path:
        return
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(saved, fh, ensure_ascii=False)
    except OSError:
        pass


def take(args, environ, now, out=print):
    ss = sessions_module()
    session = this_session(environ)
    if not session:
        raise Refused("this is not a cloud session (CLAUDE_CODE_REMOTE_SESSION_ID holds no id), so it has no id to declare")
    seen = {}

    def edit(text):
        # Stamped at each attempt, so a pass written after another session's is dated after it.
        when = stamp(max(now, time.time()))
        new, entry, change = passed(text, args.name, session, args.title, when, ss,
                                    created=args.created, override=args.override)
        seen.update(entry=entry, change=change, when=when, text=text)
        return new

    url, who, local = origin(environ, ss)
    name_line = f"standing: {args.name} passes to {session}"
    message = f"{name_line}\n\nClaude-Session: https://claude.ai/code/{session}\n"
    before, after = publish(url, who, edit, message, dry=args.dry_run)
    entry, change, when = seen["entry"], seen["change"], seen["when"]
    title = role_title(entry)
    group = locate(json.loads(before), args.name, ss)[0]
    checked = ss.title_check(environ, session)
    if checked.get("prompt") and not args.dry_run:   # the holder again, so no longer handed off
        record(ss, environ, session, {**{k: v for k, v in checked.items() if k != "prompt"}, "title": args.title})
    if after is None:
        out(f"{session} already holds {title} (since {entry.get('since') or 'an unrecorded time'}). Nothing was changed.")
        return 0
    diff = "".join(difflib.unified_diff(before.splitlines(True), after.splitlines(True),
                                        f"a/{MANIFEST}", f"b/{MANIFEST}", n=1))
    previous = str(entry.get("session") or "")
    day = ss.caption_module().day(instant(when))
    if args.dry_run:
        out(f"Dry run: nothing was written. {session} would take {title}"
            + (f" from {previous}" if previous else "") + " with this change to web-tools-private's main:\n")
    else:
        # The hooks that read the checkout read this copy first, so they name the new holder at once.
        ss.save(local, json.loads(after))
        out(f"{session} now holds {title}" + (f", taken from {previous}" if previous else "")
            + ". Written to web-tools-private's main:\n")
    out(diff)
    out(reading(entry, group, ss))
    steps = []
    if args.title != title:
        steps.append(f"Set this session's own title to the role's exact one, which a sender's session_name must equal: "
                     f"set_session_title, session_id {session}, title \"{title}\".")
    if previous:
        steps.append(f"Read the previous holder's title: get_session, session_id {previous}. If it is still \"{title}\", "
                     f"accents and case aside, rename it: set_session_title, title \"{retired_title(title, day)}\". "
                     "If it carries another title, as after its own hand-off or an owner's rename, leave it as it is.")
        steps.append("If this session's first message carried the previous holder's brief, read that and ask for none. "
            f"Otherwise ask for one: send_message, session_id {previous}, saying that {session} now holds {title} "
            "and asking for work in flight: open pull requests, held documents, child sessions with their ids, "
            "decisions waiting.")
    if steps:
        out(("After a real pass, the" if args.dry_run else "The") + " handover is yours to finish, in this order:")
        for n, step in enumerate(steps, 1):
            out(f"{n}. {step}")
    if previous:
        out(f"To message {title} from now on, pass session_id {session} and session_name \"{title}\".")
        out(f"To return the role on the owner's word, run in {previous}, with its title set back to \"{title}\": "
            f"take {args.name} --title \"{title}\" --override")
    return 0


def check(args, environ, now, out=print):
    """The title check a session's start asks for: save what the model read,
    and take the role whose title the session carries, unless it has a parent."""
    ss = sessions_module()
    session = this_session(environ)
    if not session:
        raise Refused("this is not a cloud session (CLAUDE_CODE_REMOTE_SESSION_ID holds no id)")
    parent = str(args.parent or "").strip()
    parent = "" if parent.lower() in ("none", "null", "-") else parent
    if not args.dry_run:
        record(ss, environ, session, {"title": args.title, "parent": parent, "at": stamp(now)})
    if parent:
        out(f"Recorded: this session was created by {parent}, so it takes no role by its title and is not asked again. "
            "Where its prompt gives it a role, run take.")
        return 0
    try:
        local = ss.archive(environ)
    except Exception:
        local = ""
    found = ss.live(keep=local) or (ss.read(local) if local else [])
    if not found:
        raise RuntimeError("the list of roles could not be read. If this session's title is a role's, run this again")
    row = next((r for r in found if ss.same_title(args.title, ss.title(r))), None)
    if not row:
        out(f"No standing role has the title {args.title!r}. Nothing was changed.")
        return 0
    args.name = row["name"]
    return take(args, environ, now, out)


# The hand-off prompt's fixed part. The new session's plugin sits under a folder
# named for its version, which this session cannot know, so the command finds it.
PROMPT = """\
This session takes over the standing role {title} from {session}, which has retired. Carry out these steps in order, before any other work.

1. Set this session's own title to exactly "{title}": get_session with no id gives this session's id and created_at, then call set_session_title.
2. If mehrlander/web-tools-private is not attached to this session with push access, attach it (add_repo). The role is recorded there.
3. Take the role, with this session's created_at filled in:

   python3 "$(ls -t ~/.claude/plugins/cache/web-tools/portable/*/hooks/standing-pass.py | head -1)" take {name} --title "{title}" --created <created_at>

   Where that finds no file, run skills/hooks/standing-pass.py from a web-tools checkout with the same arguments. If take refuses, stop and tell the owner what it printed.
4. Read what take prints, and what it names to read, and carry out its steps.
5. Read the brief below. Do not ask the retired session for a brief unless this one leaves a gap.
6. Send each child session the brief lists as running this session's id, since its @parent is still the retired session. Subscribe to the pull requests the brief lists as this role's.
7. If the brief lists scheduled tasks, recreate each one so that it fires into this session (create_trigger, with the same prompt and schedule). Then send {session} one message naming the tasks recreated, so that it disables its own.

# Brief from the retired session, {day}

{brief}
"""

COVERS = ("what the role is doing now and what comes next; open pull requests, each with its state and whether this "
          "session watched it; held documents and user calls, by id; child sessions, each with its id, its job and "
          "whether it is running; scheduled tasks that fire into this session, other than its own idle prod, each with its "
          "trigger id, prompt and schedule (list_triggers); decisions waiting on the "
          "owner; and what the owner has told this session that no document records")


def hand_off(args, environ, now, out=print):
    """The holder's side of a pass that starts from it."""
    ss = sessions_module()
    session = this_session(environ)
    if not session:
        raise Refused("this is not a cloud session (CLAUDE_CODE_REMOTE_SESSION_ID holds no id), so it holds no role")
    found = ss.live()
    if not found:
        raise RuntimeError("GitHub's main did not give the manifest, so the role this session holds is unknown; try again")
    kind, row, _ = ss.role(found, session)
    if kind != "holder":
        raise Refused(f"{session} holds no standing role" + (
            f"; it passed {ss.title(row)} to {row['session']}" if kind == "past" else ""))
    title = ss.title(row)
    script = os.path.abspath(__file__)
    if not args.brief:
        out(f"{session} holds {title}. To hand it off:")
        out(f"1. Write a brief of the role's state to a Markdown file in the scratchpad, for a session that knows none "
            f"of it: {COVERS}. Link what can be opened. "
            "Where a program's charter or a role page defines the role, leave out what it says; where neither does, open with what "
            "the role is and how the owner uses it.")
        out(f"2. Run: python3 {script} hand-off --brief <that file>. It composes the prompt that starts the next "
            "holder and prints the remaining steps. Do not write the prompt yourself, and do not create the new session: "
            "the owner starts it.")
        return 0
    with open(args.brief, encoding="utf-8") as fh:
        brief = fh.read().strip()
    if not brief:
        raise Refused(f"the brief {args.brief} is empty")
    day = ss.caption_module().day(now)
    retired = retired_title(title, day)
    prompt = PROMPT.format(title=title, session=session, name=row["name"], day=day, brief=brief)
    path = os.path.join(os.path.dirname(os.path.abspath(args.brief)), f"hand-off-{row['name']}-{day}.md")
    if args.dry_run:
        out(f"Dry run: nothing was written. The prompt would be written to {path}:\n\n{prompt}")
    else:
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(prompt)
        checked = ss.title_check(environ, session)
        record(ss, environ, session, {"title": retired, "parent": str(checked.get("parent") or ""),
                                      "at": stamp(now), "prompt": path})
        out(f"The hand-off prompt for {title} is in {path}.")
    out(("After a real hand-off, the" if args.dry_run else "The") + " remaining steps are yours, in this order:")
    for n, step in enumerate((
        f"Rename this session: set_session_title, session_id {session}, title \"{retired}\".",
        "Disable this session's pending idle prod (update_trigger, enabled false) and unsubscribe from its pull requests "
        "(unsubscribe_pr_activity), so the new session can subscribe to them.",
        f"Give the owner the prompt unchanged, to paste as the first message of a session the owner starts. With a "
        f"web-tools checkout, give it as a link that opens it with a Copy button, which this prints when run there: "
        f"npm run -s stage-link -- {path}. Without one, or where that command refuses, give it in a fenced block whose "
        "fence is longer than any inside it. Name beside it what the owner chooses when starting the "
        "session, as this session has them: the repositories, the environment, the model and the effort. get_session with no "
        "id gives them (sources, environment_id, model and effort_level), and list_environments gives the environment's name. "
        "Where it gives no effort, say so and do not guess one.",
        "Leave the scheduled tasks the brief lists running, and carry out what they ask, until the new session reports that "
        "it has recreated them. Then disable each one here (update_trigger, enabled false). Step 2's idle prod is this "
        "session's own and is not recreated.",
        f"Start no other work for the role. {title} stays recorded as this session's until the new session runs take. "
        f"When a child session messages this one after that, forward the message to the holder, whose id this prints: "
        f"python3 {os.path.join(os.path.dirname(script), 'standing-sessions.py')} {row['name']}",
    ), 1):
        out(f"{n}. {step}")
    out(f"If the owner keeps the role here instead, set the title back to \"{title}\" and run: "
        f"python3 {script} take {row['name']} --title \"{title}\"")
    return 0


def status(environ, out=print):
    ss = sessions_module()
    try:
        local = ss.archive(environ)
    except Exception:
        local = ""
    found = ss.live() or (ss.read(local) if local else [])
    if not found:
        print("standing-pass: the manifest could not be read", file=sys.stderr)
        return 1
    for row in found:
        out(f"{ss.title(row)} ({row['name']}): {row['session']}, since {row['since'] or 'an unrecorded time'}")
        for was in reversed(row["past"]):
            out(f"    earlier: {was['session']}, {was.get('from') or 'an unrecorded time'} to {was.get('to') or 'an unrecorded time'}")
    return 0


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    t = sub.add_parser("take", help="give a role to this session")
    t.add_argument("name")
    t.add_argument("--title", required=True, help="this session's title, as get_session reports it")
    t.add_argument("--dry-run", action="store_true", help="print the change and write nothing")
    t.add_argument("--created", default="", help="this session's created_at, as get_session reports it")
    t.add_argument("--override", action="store_true",
                   help="on the owner's word, give the role to a session that is not newer than the holder")
    c = sub.add_parser("check", help="save this session's title check, and take the role its title names")
    c.add_argument("--title", required=True, help="this session's title, as get_session reports it")
    c.add_argument("--created", default="", help="this session's created_at")
    c.add_argument("--parent", default="", help="this session's parent_session_id, where it has one")
    c.add_argument("--dry-run", action="store_true", help="save nothing and write nothing")
    c.set_defaults(override=False, name="")
    h = sub.add_parser("hand-off", help="retire this session from its role and compose the next holder's first prompt")
    h.add_argument("--brief", default="", help="the file holding the brief of the role's state")
    h.add_argument("--dry-run", action="store_true", help="print the prompt and the steps and write nothing")
    sub.add_parser("status", help="each role with its holder and earlier holders")
    args = parser.parse_args(argv)
    try:
        if args.command == "status":
            return status(os.environ)
        if args.command == "check":
            return check(args, os.environ, time.time())
        if args.command == "hand-off":
            return hand_off(args, os.environ, time.time())
        return take(args, os.environ, time.time())
    except Refused as why:
        print(f"standing-pass: {why}", file=sys.stderr)
        return 2
    except (RuntimeError, OSError, ValueError, subprocess.SubprocessError) as why:
        print(f"standing-pass: {why}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
