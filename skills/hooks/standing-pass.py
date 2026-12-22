#!/usr/bin/env python3
"""Pass a standing role to the session that runs this, and list who has held each.

web-tools-private's .web-tools.json declares the standing roles: each entry of
`standing`, and each entry of `programs` (standing-sessions.py reads the same
entries). A role's holder is the session its `session` names. A role's title is
its emoji, a space and its label, and the holder's session carries that title.
The owner passes a role by starting a session with the role's title;
standing-sessions.py tells that session at its start to run `take`.

    standing-pass.py take <name> --title "<title>" [--dry-run]
    standing-pass.py status

TAKE refuses unless <title> is the role's title: the model reads its session's
title with get_session and passes it here, since a script cannot read one. It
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

After a write, take prints the steps the model then carries out, which no
script can: renaming the previous holder's session and asking it for a brief.
It also prints the command that updates the session's own checkout, which the
write leaves as it was and which session-detail-caption.py's standing() reads.

STATUS prints each role with its holder, `since` and earlier holders, from
GitHub's main, else from the checkout.

Exit 0 on a pass, a dry run, or a session that already holds the role; 2 on a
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
    """The pass is not made, for a reason the caller can act on."""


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


def passed(text, name, session, title, when, ss):
    """What a take does to the manifest's text: (new text, entry before, the
    members set), with new text None when the session already holds the role.
    Raises Refused on an unknown role or a title that is not the role's."""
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
    new = rewrite(text, group, index, change)
    want = json.loads(text)
    want[group][index].update(change)
    if json.loads(new) != want:
        raise RuntimeError("the edited text does not parse to the intended manifest; nothing was written")
    return new, entry, change


# ── The write ───────────────────────────────────────────────────────────────

def git(cwd, *args, check=True, inp=None, env=None):
    done = subprocess.run(["git", "-C", str(cwd), *args], input=inp, capture_output=True,
                          encoding="utf-8", timeout=180, env={**os.environ, **(env or {})})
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

def take(args, environ, now, out=print):
    ss = sessions_module()
    session = this_session(environ)
    if not session:
        raise Refused("this is not a cloud session (CLAUDE_CODE_REMOTE_SESSION_ID holds no id), so it has no id to declare")
    seen = {}

    def edit(text):
        # Stamped at each attempt, so a pass written after another session's is dated after it.
        when = stamp(max(now, time.time()))
        new, entry, change = passed(text, args.name, session, args.title, when, ss)
        seen.update(entry=entry, change=change, when=when)
        return new

    url, who, local = origin(environ, ss)
    name_line = f"standing: {args.name} passes to {session}"
    message = f"{name_line}\n\nClaude-Session: https://claude.ai/code/{session}\n"
    before, after = publish(url, who, edit, message, dry=args.dry_run)
    entry, change, when = seen["entry"], seen["change"], seen["when"]
    title = role_title(entry)
    if after is None:
        out(f"{session} already holds {title} (since {entry.get('since') or 'an unrecorded time'}). Nothing was changed.")
        return 0
    diff = "".join(difflib.unified_diff(before.splitlines(True), after.splitlines(True),
                                        f"a/{MANIFEST}", f"b/{MANIFEST}", n=1))
    previous = str(entry.get("session") or "")
    day = when[:10]
    if args.dry_run:
        out(f"Dry run: nothing was written. {session} would take {title}"
            + (f" from {previous}" if previous else "") + " with this change to web-tools-private's main:\n")
    else:
        out(f"{session} now holds {title}" + (f", taken from {previous}" if previous else "")
            + ". Written to web-tools-private's main:\n")
    out(diff)
    if previous:
        out(("After a real pass, the" if args.dry_run else "The") + " handover is yours to finish, in this order:")
        out(f'1. Rename the previous holder: set_session_title, session_id {previous}, title "{title} - retired {day}".')
        out(f"2. Ask it for a brief: send_message, session_id {previous}, saying that {session} now holds {title} "
            "and asking for work in flight: open pull requests, held documents, child sessions with their ids, "
            "decisions waiting.")
        if local:
            out(f"3. Bring this session's checkout up to date, so that the caption and check-in hooks, which read "
                f"the checkout, name this session as the holder: git -C {local} pull --ff-only origin main")
        out(f"To message {title} from now on, pass session_id {session} and session_name \"{title}\".")
        out(f"To undo a pass made by mistake, run the same take in {previous} with the title {title!r} restored.")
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
    sub.add_parser("status", help="each role with its holder and earlier holders")
    args = parser.parse_args(argv)
    try:
        if args.command == "status":
            return status(os.environ)
        return take(args, os.environ, time.time())
    except Refused as why:
        print(f"standing-pass: {why}", file=sys.stderr)
        return 2
    except (RuntimeError, OSError, ValueError, subprocess.SubprocessError) as why:
        print(f"standing-pass: {why}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
