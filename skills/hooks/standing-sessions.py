#!/usr/bin/env python3
"""SessionStart hook, and a lookup: the owner's standing sessions by name.

web-tools-private's .web-tools.json declares them: `standing` holds the cast
and Search, and each entry of `programs` with a `session` holds a program's.
standing-pass.py changes that field at a hand-off, so a name read here keeps
working.

With no argument it is the hook: one line at session start, resume and after a
compaction, naming each standing session with its emoji and the command that
turns a name into an id. It prints nothing where no web-tools-private checkout
is beside the project.

In a cloud session the hook adds one line by where the session's
id stands in the declarations. A session that holds a role gets the line that
names the standard prompt, "pass the baton", and the command that answers it,
`standing-pass.py hand-off`; once it has run that, it gets the line under HANDED
OFF instead. A session
in a role's `past` list, the earlier holders standing-pass.py records, gets
the wind-down line. Any other session gets the line that asks for the title
check: a script cannot read its session's title, so the model reads it with
get_session and hands it to `standing-pass.py check`, which takes a role when
the title is a role's. That check saves its result (TITLE CHECK below), and a
session it found to have a parent, one another session created, is not asked
again. The added line is printed only from GitHub's main: a checkout made
before a pass names an earlier holder. Where GitHub does not answer in time, a
session the checkout names as a holder or an earlier one is told that its role
was not checked.

STANDING CONTEXT. An entry of `standing` may name a role page, `page`, a path
in web-tools-private that says what the role is; a program has its charter for
that, so a `page` on a program is ignored. Either kind may name, in `context`,
the documents and skills its holder keeps loaded. The page and that list are
delivered together as the role's standing context. An item with neither a slash
nor a dot is a skill of this plugin (html-style). Any other is a path in the
entry's `repo`, else in web-tools-private, or owner/repo:path in another
repository, as an entry of `watches` is written. At startup and on resume the
hook tells the holder to read both, on a line of its own. After a compaction it
leaves them to standing-context.py, which prints their text.

THE SAVED DECLARATIONS. Each time GitHub's main answers, here at session start
and in idle-prod.py's read at a due idle prod, the `standing` and `programs` lists
are saved to .git/standing-declarations.json in the web-tools-private checkout.
session-detail-caption.py's declarations() and standing-compact-window.py read
that copy in place of the checkout's .web-tools.json, which stays as old as the
checkout's last pull. standing-pass.py saves it after a take as well. The copy
is as old as the latest of those reads, and goes when the checkout does.

TITLE CHECK. <temp dir>/standing-title/<session id>.json holds the title and
parent the model last reported. It goes when the machine's temp directory is
cleared; the session is then asked once more.

HANDED OFF. When a holder runs `standing-pass.py hand-off`, that file also gets
`prompt`, the path of the prompt the owner starts the next holder with. Until
the next holder's take, GitHub's main still names this session, so this mark is
what tells the two hooks that act on a holder, this one and idle-prod.py, that it
has retired. A take or a check run in this session removes it, and where the
temp directory is cleared first the session is treated as the holder again.

    standing-sessions.py <name>            print that session's id, for send_message
    standing-sessions.py --title <name>    the id, then its title on a second line

A sender passes the title as session_name with the id as session_id: a session
that passed its role on is renamed, so it refuses the message. The platform
compares session_name with the title exactly, so standing-pass.py has a new
holder set its own title to the role's exact one.

Both read main on GitHub through `gh api`, since a checkout can hold an id from
before a hand-off, and fall back to the checkout, which stderr then says with
the copy's time. An answer from main is final. A name is the
entry's `name` or `label`, in any case and without its accents. Exit 2 when no
standing session has it. python/cite.py loads this file for the same rows.
"""
import importlib.util
import json
import os
import subprocess
import sys
import time
import unicodedata

REGISTRY = "mehrlander/web-tools-private"
REMOTE = f"repos/{REGISTRY}/contents/.web-tools.json"
HOOK_WAIT = 3    # seconds the hook gives GitHub; hooks.json stops it at 5
PASS = "standing-pass"    # the stem of the script that gives a role to a session

SAVED = "standing-declarations.json"

SENDER = (" For the id send_message takes: python3 {script} <name> (with --title before the name, "
          "the title follows on a second line). Pass the title as session_name and the id as session_id: "
          "a session that passed its role on and was renamed then refuses the message.")
TAKE = ("Read this session's title, created_at and parent_session_id (get_session, no id), then run: "
        "python3 {script} check --title \"<title>\" --created <created_at> [--parent <parent_session_id>]. "
        "It gives this session a standing role when the title is that role's ({titles}) and the session "
        "has no parent.")
HOLDER = ("This session holds the standing role {title}. When the owner says to pass the baton, run: "
          "python3 {script} hand-off, and carry out the steps it prints. "
          "If its title ends \"- retired <date>\", it has already handed the role off: start no new work for it.")
HANDED = ("This session has retired from the standing role {title} and gave the owner the prompt that starts the next "
          "holder, {prompt}; no session has taken the role yet. Start no new work for the role beyond what its scheduled "
          "tasks ask until the new holder has recreated them. If the owner asks for "
          "the prompt, give it again. If the owner keeps the role here, set this session's title back to \"{title}\" "
          "and run: python3 {script} take {name} --title \"{title}\"")
UNCHECKED = ("GitHub did not answer, so whether this session holds the standing role {title}, as the copy on this "
             "machine says it {did}, was not checked. Before work for the role, run: python3 {script}")
CONTEXT = ("As the holder of {title}, read its standing context whole now, before other work, unless this "
           "conversation still holds the full text: {names}.")
WIND_DOWN = ("This session held the standing role {title} until {to}; {holder} holds it now. Wind down: "
             "send that session (send_message, session_id {holder}) a brief of work in flight: open pull "
             "requests, held documents, child sessions with their ids, decisions waiting. Tell each child "
             "session the holder's id. If you have already sent the brief, or the owner's hand-off prompt carried it, do not send it again; only forward "
             "what your children send. A child's @parent is still this session: while a child is running, "
             "forward what it sends to the holder, and ask not to be archived until the last one finishes. "
             "Disable this session's pending idle prod (update_trigger, enabled false) and unsubscribe from "
             "its pull requests (unsubscribe_pr_activity). Start no new work for the role.")


def plain(name):
    """A name as it is compared: no accents, no case."""
    split = unicodedata.normalize("NFKD", str(name or ""))
    return "".join(c for c in split if not unicodedata.combining(c)).strip().casefold()


def rows(config):
    """The declared standing sessions: [{name, label, emoji, session, group,
    since, past, page, context, repo}]. `since` is when the holder took the role,
    or ""; `past` the earlier holders, oldest first, each {session, from, to};
    the last three are the entry's own, for context_docs()."""
    out = []
    for group in ("standing", "programs"):
        for r in (config.get(group) if isinstance(config, dict) else None) or []:
            if isinstance(r, dict) and r.get("name") and r.get("session"):
                past = [p for p in (r.get("past") if isinstance(r.get("past"), list) else [])
                        if isinstance(p, dict) and p.get("session")]
                out.append({"name": r["name"], "label": r.get("label") or r["name"],
                            "emoji": r.get("emoji") or "", "session": r["session"], "group": group,
                            "since": str(r.get("since") or ""), "past": past,
                            "page": r.get("page"), "context": r.get("context"), "repo": r.get("repo")})
    return out


def title(row):
    """A role's title, which its holder's session carries: emoji, space, label."""
    return f"{row['emoji']} {row['label']}".strip()


def same_title(a, b):
    """Whether two titles are the same as names are compared here: accents,
    case, the emoji variation selector and the amount of spacing set aside, so
    "✂️ Feneon" is the title "✂️ Fénéon". The emoji counts."""
    def norm(text):
        return " ".join(plain(str(text or "").replace("\ufe0f", "")).split())
    return bool(norm(a)) and norm(a) == norm(b)


def key(session):
    """The part of a session id after its prefix (cse_ or session_), or ""."""
    session = str(session or "").strip()
    return session.split("_", 1)[1] if "_" in session else ""


def role(found, session):
    """Where a session stands in the declarations: ("holder", row) when a role
    declares it, else ("past", row, entry) for the role that most recently
    listed it as an earlier holder, else (None, None, None)."""
    mine = key(session)
    if not mine:
        return None, None, None
    for r in found:
        if key(r["session"]) == mine:
            return "holder", r, None
    was = [(str(p.get("to") or ""), i, r, p) for i, r in enumerate(found)
           for p in r["past"] if key(p["session"]) == mine]
    if was:
        _, _, r, p = max(was, key=lambda w: w[:2])
        return "past", r, p
    return None, None, None


def holding(found, session, checked=None):
    """The row of the role a session holds and has not handed off, or None."""
    kind, row, _ = role(found, session)
    return row if kind == "holder" and not (checked or {}).get("prompt") else None


def context_docs(entry):
    """The documents a role's entry names, its page first: [{label, skill,
    repo, path}], where a skill has its name in `skill` and no repo or path."""
    def named(value, repo):
        head, sep, rest = value.partition(":")
        if sep and head.count("/") == 1:
            repo, value = head, rest
        return {"label": f"{repo}:{value}", "skill": "", "repo": repo, "path": value.lstrip("/")}
    out = []
    page, context = entry.get("page"), entry.get("context")
    if isinstance(page, str) and page.strip() and entry.get("group") != "programs":
        out.append(named(page.strip(), REGISTRY))
    for item in context if isinstance(context, list) else []:
        item = item.strip() if isinstance(item, str) else ""
        if item and "/" not in item and "." not in item:
            out.append({"label": f"the {item} skill", "skill": item, "repo": "", "path": ""})
        elif item:
            out.append(named(item, str(entry.get("repo") or REGISTRY)))
    return out


def context_names(docs):
    """The documents as a session is told to read them."""
    return "; ".join(f"the {d['skill']} skill (invoke /portable:{d['skill']})" if d["skill"]
                     else f"{d['label']} (on main)" for d in docs)


def context_line(row):
    """The instruction to read a role's standing context, or ""."""
    docs = context_docs(row)
    return CONTEXT.format(title=title(row), names=context_names(docs)) if docs else ""


def wind_down(row, entry):
    """The words that tell an earlier holder of a role to hand its work on."""
    return WIND_DOWN.format(title=title(row), to=str(entry.get("to") or "an unrecorded time"),
                            holder=row["session"])


def declared(environ, wait):
    """The rows idle-prod.py reads: the file WEB_TOOLS_PROGRAMS names where it
    is set, as session-detail-caption.py's declarations() does, else GitHub's
    main within `wait` seconds, else []. The checkout is not read: one made
    before a pass names an earlier holder, and would end a holder's idle prods.
    What GitHub answers is saved beside the checkout."""
    override = environ.get("WEB_TOOLS_PROGRAMS")
    if override:
        try:
            with open(os.path.expanduser(override), encoding="utf-8") as fh:
                return rows(json.load(fh))
        except (OSError, ValueError):
            return []
    try:
        local = archive(environ)
    except Exception:
        local = ""
    return live(wait, local)


def saved_path(checkout):
    """Where a checkout keeps the declarations last read from GitHub's main, or
    "" where it has no .git folder to keep them in."""
    folder = os.path.join(str(checkout or ""), ".git")
    return os.path.join(folder, SAVED) if checkout and os.path.isdir(folder) else ""


def save(checkout, config):
    """Keep a manifest's `standing` and `programs` beside a checkout, for the
    hooks that would otherwise read the checkout's own manifest."""
    path = saved_path(checkout)
    if not path or not isinstance(config, dict):
        return
    try:
        with open(path + ".tmp", "w", encoding="utf-8") as fh:
            json.dump({"read_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                       "standing": config.get("standing") or [], "programs": config.get("programs") or []},
                      fh, ensure_ascii=False)
        os.replace(path + ".tmp", path)
    except OSError:
        pass


def read(checkout):
    """The rows a web-tools-private checkout declares, or []: from the saved
    declarations where it has them, else from its manifest."""
    for path in (saved_path(checkout), os.path.join(str(checkout), ".web-tools.json")):
        try:
            with open(path, encoding="utf-8") as fh:
                return rows(json.load(fh))
        except (OSError, ValueError):
            continue
    return []


def copy_time(checkout):
    """What a checkout's own answer is read from, for a reader who asked for main's."""
    try:
        with open(saved_path(checkout), encoding="utf-8") as fh:
            return f"the copy saved at {json.load(fh)['read_at']}"
    except (OSError, ValueError, KeyError, TypeError):
        return "the checkout's manifest, as old as its last pull"


def answered(timeout=15, keep=""):
    """The rows on GitHub's main, or None where gh cannot read them. `keep` is
    the checkout that saves what was read."""
    try:
        got = subprocess.run(["gh", "api", REMOTE, "-H", "Accept: application/vnd.github.raw"],
                             capture_output=True, encoding="utf-8", timeout=timeout)
        config = json.loads(got.stdout) if got.returncode == 0 else None
    except (OSError, ValueError, subprocess.SubprocessError):
        return None
    if not isinstance(config, dict):
        return None
    found = rows(config)
    if found and keep:
        save(keep, config)
    return found


def live(timeout=15, keep=""):
    """answered(), with [] where gh cannot read them."""
    return answered(timeout, keep) or []


def title_path(environ, session):
    """The file that holds a session's last title check, or ""."""
    mine = key(session)
    if not mine or not mine.isalnum():
        return ""
    base = next((environ.get(n) for n in ("TMPDIR", "TEMP", "TMP")
                 if environ.get(n) and os.path.isdir(environ.get(n))), "/tmp")
    return os.path.join(base, "standing-title", mine + ".json")


def title_check(environ, session):
    """What the session's last title check saved, {title, parent, at}, with
    `prompt` where it has handed its role off, or {}."""
    try:
        with open(title_path(environ, session), encoding="utf-8") as fh:
            got = json.load(fh)
        return got if isinstance(got, dict) else {}
    except (OSError, ValueError):
        return {}


def find(found, name):
    """The row a name or label picks out, or None."""
    want = plain(name)
    return next((r for r in found if want in (plain(r["name"]), plain(r["label"]))), None)


def caption_module():
    """session-detail-caption.py, which holds the search for the
    web-tools-private checkout and the owner's time zone."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "session-detail-caption.py")
    spec = importlib.util.spec_from_file_location("session_detail_caption", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def archive(environ):
    """The web-tools-private checkout, by session-detail-caption.py's search."""
    return caption_module().archive(environ.get("CLAUDE_PROJECT_DIR") or os.getcwd())


def line(found, script):
    """The hook's line, or "" with nothing declared."""
    def names(group):
        return ", ".join(f"{r['emoji']} {r['label']}".strip() for r in found if r["group"] == group)
    parts = [f"{head}: {names(group)}." for head, group in
             (("The owner's standing sessions", "standing"), ("Program sessions", "programs")) if names(group)]
    if not parts:
        return ""
    return " ".join(parts) + SENDER.format(script=script)


def added(found, session, script, checked=None):
    """The second line a cloud session gets, or "" for a session that holds no
    role and whose saved title check, `checked`, found a parent."""
    kind, row, entry = role(found, session)
    if not key(session):
        return ""
    # The hook prints the other script's command and does not load it; the name is
    # built from its stem so that node/build/tools-index.mjs, which reads a quoted
    # .py name beside spec_from_file_location as a load, lists no caller for it.
    taker = os.path.join(os.path.dirname(script), PASS + ".py")
    if kind == "holder":
        prompt = (checked or {}).get("prompt")
        return (HANDED if prompt else HOLDER).format(title=title(row), name=row["name"], script=taker, prompt=prompt)
    if kind == "past":
        return wind_down(row, entry)
    if (checked or {}).get("parent"):
        return ""
    titles = ", ".join(f"\"{title(r)}\"" for r in found if r["emoji"])
    return TAKE.format(titles=titles, script=taker) if titles else ""


def started_by():
    """The SessionStart event's `source` from the hook's payload, or ""."""
    try:
        payload = {} if sys.stdin is None or sys.stdin.isatty() else json.load(sys.stdin)
        return str(payload.get("source") or "")
    except (OSError, ValueError, AttributeError):
        return ""


def main(argv):
    if argv:
        with_title = "--title" in argv
        name = " ".join(a for a in argv if a != "--title")
        local = archive(os.environ)
        found = answered()
        old = found is None and local
        row = find(read(local) if old else found or [], name)
        if row:
            if old:
                print(f"standing-sessions: GitHub did not answer; read from {copy_time(local)}", file=sys.stderr)
            print(row["session"])
            if with_title:
                print(title(row))
            return 0
        print(f"standing-sessions: no standing session is named {name!r}", file=sys.stderr)
        return 2
    try:
        source = started_by()
        local = archive(os.environ)
        got = answered(HOOK_WAIT, local) if local else []
        current = got or []
        script = os.path.abspath(__file__)
        text = line(current or read(local), script) if local else ""
        if text:
            print(text)
            # Only from GitHub's main: a checkout made before a pass names an earlier holder.
            session = os.environ.get("CLAUDE_CODE_REMOTE_SESSION_ID")
            checked = title_check(os.environ, session)
            kind, row, _ = role(read(local), session) if got is None else (None, None, None)
            more = (UNCHECKED.format(title=title(row), did="does" if kind == "holder" else "did", script=script) if kind
                    else added(current, session, script, checked))
            if more:
                print(more)
            held = holding(current, session, checked)
            context = context_line(held) if held and source != "compact" else ""
            if context:
                print(context)
    except Exception as e:  # a hook never fails into the session
        import hook_log
        hook_log.note("standing-sessions", e)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
