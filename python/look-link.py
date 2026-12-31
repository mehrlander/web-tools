#!/usr/bin/env python3
"""Make a look link for a page, and check its anchors against the page's source.

A look link is a fragment that lib/kits/look.js reads on arrival: it lands on a
place in the page, can say why, and can ring the control to tap. The kit's
header owns the grammar; in short, `show=<anchor>`, `tap=<anchor>`, `say=<text>`,
`walkthrough=<name>`, `steps=<base64url JSON>`, and `intro=<text>`, a message card
with no target shown before any of the others or alone. A step with `say` and
no `at` is such a card inside a sequence, so it has no anchor to check.

A step's `at` may name its page first, as a spreadsheet names a sheet:
`pages/branch.html!files`. `make` checks the starting page; `save` checks
each local destination. Both include the components a page mounts according
to docs/components.csv. Dynamic content still needs a rendered check.

An anchor is only a reference once something has checked it, and the kit can
only check at run time, on the reader's screen, by saying "Not on this page".
This checks before the link is sent, from the page's source:

    data-at="<name>"            a declared anchor
    :data-at="'row-' + r.id"    a bound one; the literal head is checked as a
                                prefix, so `row-licenses` passes and the rest
                                of the name is the page's to supply at run time
    id="<name>"                 the kit's second resolution
    data-at-open="<name>"       each must name an anchor, or a hidden region
                                names an opener that is not there
    <script type="application/json" id="look-walkthroughs">
                                every step of every declared walkthrough

`text:` and `css:` anchors are reported as unchecked: they resolve against the
rendered page, which a source read cannot see. So is any name on a page that
sets data-at from script, where a miss here may be a name made at run time.
A `component:<name>` anchor is unchecked for the same reason, once its name is
one the hub's registry (docs/components.csv) lists; a name no component
registers is a miss. That file is written on main, so a name it lacks is looked
for in the registry of the tree as it stands.

Usage:
    look-link.py anchors PAGE              the anchors a page declares, one a line
    look-link.py check PAGE [PAGE ...]     every walkthrough step and opener resolves;
                                           exit 1 on a miss
    look-link.py make PAGE --show A [--say TEXT]
    look-link.py make PAGE --tap A [--say TEXT]
    look-link.py make PAGE --walkthrough NAME
    look-link.py make PAGE --steps JSON    a sequence, carried in the link
    look-link.py make PAGE --intro TEXT    a message first; joins any of the above
    look-link.py save STEPS --page PAGE [--intro TEXT] [--session ID] [--branch B] [--pr N] [--dry-run]
                                           store a walkthrough once and print its
                                           short link, then the long one
    look-link.py test ID|LINK [--out DIR] [--wait SECONDS]
                                           open a walkthrough in a headless phone
                                           and report every stop; exit 1 when one fails

`save` reads the steps as JSON from a file, or from stdin when STEPS is '-' or
left out, and commits them to the registry (REGISTRY, below) on main as
looks/<yyyy>/<mm>/<id>.json, by git push from a local clone of the registry
when one sits beside this checkout, else through the contents API. Its id is <yymmdd>-<six [a-z0-9]>. The short link
`<page>#look=<id>` asks lib/kits/look.js to read that file with the reader's
token; the long link carries every step and works without one. --session
defaults to $CLAUDE_CODE_SESSION_ID, the local id whose first eight characters
pages/session.html opens as #id=. It also takes a claude.ai id (session_01…,
cse_01… or bare 01…), whose first eight characters name no one session: the
record keeps it as `agent`, and keeps the local id as `session` when the id
given is this session's own. --dry-run prints both links and commits nothing.
A failed save prints no success link on stdout; stderr labels the embedded
fallback as not stored.

`test` is the rendered check the others leave open. It opens the link as its
reader would, on the published site with this session's GitHub access, goes
through the stops by the card's own arrow or Go button, and says of each whether
its page loaded and its target was found and marked. It saves a picture of each
stop and a contact sheet of them all (node/.preview/walkthrough-<id>/, or --out).
A bare id is opened on the page it was saved for, as main serves it. Any other
link is opened as given, so a branch's page is tested by the toss link
python/showing.py prints for it with --at "look=<id>".
The browser half is node/render/walkthrough-run.mjs.

`make` prints the fragment without its '#', ready for `npm run showing -- --at`,
and names any anchor the page does not declare on stderr, exiting 1.
python/showing.py imports this file for the hint it prints beside a link to a
page that takes look links.
"""

import argparse
import base64
import csv
import datetime
import io
import json
import os
import posixpath
import re
import secrets
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.parse import quote, urlsplit, unquote, parse_qs

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "python"))
sys.path.append(str(ROOT / "skills" / "hooks"))
try:
    import script_guide  # noqa: E402
except ImportError:
    script_guide = None  # copied without skills/hooks, --help is argparse's

# These open on their literal text and look back from there. With the lookbehind
# first, the engine tries every character of a page, which took most of the time
# of a showing.py run.
LITERAL = re.compile(r"""data-at(?<![:\w-]data-at)\s*=\s*(["'])(.*?)\1""", re.S)
BOUND = re.compile(r"""data-at(?:(?<=\s:data-at)|(?<=x-bind:data-at))\s*=\s*(["'])(.*?)\1""", re.S)
OPEN = re.compile(r"""data-at-open(?<![:\w-]data-at-open)\s*=\s*(["'])(.*?)\1""", re.S)
IDS = re.compile(r"""id(?<![:\w-]id)\s*=\s*(["'])([^"'\s]+)\1""")
WALKTHROUGHS = re.compile(r"""<script\b[^>]*\bid\s*=\s*["']look-walkthroughs["'][^>]*>(.*?)</script>""", re.S | re.I)
SCRIPTED = re.compile(r"""dataset\.at\s*=|setAttribute\(\s*["']data-at["']""")
# Loading the kit, not mentioning it: a gh.load call, the kit's own assignment
# where a renderer has inlined it, or a script src that resolves to the kit. A
# page that only names the file, as a link to its source does, takes no look
# links. A relative src is resolved against the page's folder when the page's
# path is known, since a kit demo loads it as ../look.js.
KIT = re.compile(r"""gh\.load\(\s*["']kits/look\.js|window\.Look\s*=(?!=)""")
SRCS = re.compile(r"""<script\b[^>]*\bsrc\s*=\s*["']([^"'?#]+)""", re.I)


# Booting the web-tools loader, which loads the kit itself when a fragment asks
# for a look marker (lib/gh-boot.js, LOOK_BOOT): an import of entry.js,
# start.js or gh-api.js, or of a pre-build.
BOOTS = re.compile(r"""(?:import\s*\(\s*|import\s+|from\s*|src\s*=\s*)["'`][^"'`]*(?:lib/(?:entry|start)\.js|gh-api\.js|dist/(?:web-tools|app)\.js)""")


def takes_look(text, page=None):
    """Whether a look link reaches this page without the toss renderer."""
    if KIT.search(text) or BOOTS.search(text):
        return True
    for src in SRCS.findall(text):
        if src.endswith("kits/look.js"):
            return True
        if page and not re.match(r"^(?:[a-z][a-z0-9+.-]*:|/)", src, re.I):
            if posixpath.normpath(posixpath.join(posixpath.dirname(str(page)), src)).endswith("lib/kits/look.js"):
                return True
    return False


# The literal head of a bound expression: 'row-' + x, "row-" + x, `row-${x}`.
HEAD = re.compile(r"""^\s*(['"`])([^'"`$]*)""")
WHOLE = re.compile(r"""^\s*(['"])([^'"]*)\1\s*$""")


def read_page(text, page=None):
    """What a page's source declares, for resolving and for reporting."""
    names, prefixes = set(), set()
    for _, v in LITERAL.findall(text):
        names.add(v)
    for _, expr in BOUND.findall(text):
        m = WHOLE.match(expr)
        if m:
            names.add(m.group(2))
            continue
        h = HEAD.match(expr)
        if h and h.group(2):
            prefixes.add(h.group(2))
    walkthroughs, walkthrough_error = {}, None
    m = WALKTHROUGHS.search(text)
    if m:
        try:
            walkthroughs = json.loads(m.group(1))
            if not isinstance(walkthroughs, dict):
                walkthroughs, walkthrough_error = {}, "look-walkthroughs is not an object of named walkthroughs"
        except json.JSONDecodeError as e:
            walkthrough_error = f"look-walkthroughs is not valid JSON ({e.msg}, line {e.lineno})"
    return {
        "takes": takes_look(text, page),
        "names": names,
        "prefixes": prefixes,
        "ids": {v for _, v in IDS.findall(text)},
        "opens": [v for _, v in OPEN.findall(text)],
        "scripted": bool(SCRIPTED.search(text)),
        "walkthroughs": walkthroughs,
        "walkthrough_error": walkthrough_error,
        "path": page,
    }


def read_source(page, fresh=False):
    """Read the page and the components its registry says it mounts, transitively.

    Component anchors are declarations too. Do not collect every component in
    the library: a name on an unrelated page does not validate this page.
    Scripted names in a component do not make every unknown page name valid.
    """
    path = Path(page)
    info = read_page(path.read_text(encoding="utf-8"), path.as_posix())
    resolved = path.resolve()
    root = next((p for p in resolved.parents if (p / "docs/components.csv").is_file()), None)
    if root is not None:
        info["checkout"] = (root, resolved.relative_to(root).as_posix())
        read_mounted(info, (root / "docs/components.csv").read_text(encoding="utf-8"))
        if fresh:
            read_fresh(info)
    return info


def read_fresh(info):
    """Read the mounted components again, from the registry of the tree as it
    stands. docs/components.csv is written on main, so on a branch it lacks what
    the branch adds. The builder takes about a second, so it runs once per page,
    for a listing or an anchor the file does not account for. True if it ran."""
    root = info.get("checkout", (None,))[0]
    builder = root and root / "node/build/components-index.mjs"
    if info.get("fresh") or not builder or not builder.is_file():
        return False
    info["fresh"] = True
    try:
        out = subprocess.run(["node", str(builder), "--print"], cwd=root, capture_output=True, check=True, timeout=60).stdout
    except (OSError, subprocess.SubprocessError) as e:
        said = (getattr(e, "stderr", None) or b"").decode("utf-8", "replace").strip().splitlines()
        print(f"! the component registry could not be read afresh, so a component this branch adds reads as "
              f"a miss: {said[-1] if said else e}", file=sys.stderr)
        return False
    read_mounted(info, out.decode("utf-8"))
    return True


def read_mounted(info, registry):
    root, relative = info["checkout"]
    rows = list(csv.DictReader(io.StringIO(registry, newline="")))
    if rows and not {"path", "mounted_by", "names"}.issubset(rows[0]):
        return
    info["components"] = {name for row in rows for name in row.get("names", "").split(";") if name}
    reached = {relative}
    pending = True
    while pending:
        pending = False
        for row in rows:
            source = row["path"].split("#", 1)[0]
            mounts = {p.split("#", 1)[0] for p in row.get("mounted_by", "").split(";")}
            if source in reached or not (mounts & reached):
                continue
            candidate = (root / source).resolve()
            if not candidate.is_relative_to(root) or not candidate.is_file():
                continue
            reached.add(source)
            pending = True
            part = read_page(candidate.read_text(encoding="utf-8"), source)
            for key in ("names", "prefixes", "ids"):
                info[key].update(part[key])


# A component anchor names an Alpine component by the name x-data mounts it
# with (lib/kits/look.js, component()). Whether the page mounts it is the
# rendered page's to say, but whether any such component exists is not: the
# hub's registry lists every name, so a misspelt one is a miss here.
COMPONENT = re.compile(r"^component:([A-Za-z_$][\w$]*)(?:#\d+)?$")


def component_names():
    """Every name a component registers, from the hub's registry beside this
    script; None where no registry is there to ask."""
    reg = Path(__file__).resolve().parent.parent / "docs" / "components.csv"
    if not reg.is_file():
        return None
    with reg.open(newline="", encoding="utf-8") as f:
        return {n for row in csv.DictReader(f) for n in (row.get("names") or "").split(";") if n}


def resolve(info, at):
    """How an anchor resolves against a page's source, or None for a miss."""
    how = resolve_in(info, at)
    return resolve_in(info, at) if how is None and read_fresh(info) else how


def resolve_in(info, at):
    if at.startswith(("text:", "css:")):
        return "unchecked"
    if at.startswith("component:"):
        m = COMPONENT.match(at)
        names = info["components"] if "components" in info else component_names()
        if not m or (names is not None and m.group(1) not in names):
            return None
        return "unchecked"
    if at in info["names"]:
        return "name"
    if any(at.startswith(p) and len(at) > len(p) for p in info["prefixes"]):
        return "prefix"
    if at in info["ids"]:
        return "id"
    # A page that sets names from script, or declares none at all, can only be
    # checked on the rendered page, by the kit.
    if info["scripted"] or not (info["names"] or info["prefixes"]):
        return "unchecked"
    return None


def problems(info):
    """Every declared walkthrough step and every opener that names nothing."""
    out = []
    if info["walkthrough_error"]:
        out.append(info["walkthrough_error"])
    for name, steps in info["walkthroughs"].items():
        if not isinstance(steps, list) or not steps:
            out.append(f"walkthrough {name!r} has no steps")
            continue
        for i, s in enumerate(steps, 1):
            page, at = address((s or {}).get("at", "")) if isinstance(s, dict) else ("", "")
            if page and not on_page(page, info.get("path")):
                continue
            if not at:
                if not (isinstance(s, dict) and str(s.get("say", "")).strip()):
                    out.append(f"walkthrough {name!r} step {i} has neither an anchor nor a message")
            elif resolve(info, at) is None:
                out.append(f"walkthrough {name!r} step {i}: {at!r} is not an anchor on this page")
    for at in info["opens"]:
        if resolve(info, at) is None:
            out.append(f"data-at-open={at!r} names no anchor on this page")
    return out


def encode(steps):
    raw = json.dumps(steps, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def decode(value):
    """The steps a steps= value carries: base64url JSON, or plain JSON."""
    v = value.strip()
    if v.startswith("["):
        return json.loads(v)
    return json.loads(base64.urlsafe_b64decode(v + "=" * (-len(v) % 4)).decode("utf-8"))


def fragment(show=None, tap=None, say=None, walkthrough=None, steps=None, intro=None):
    """The fragment, without '#', in the plainest form that carries the ask."""
    lead = "intro=" + quote(intro, safe="") if intro else ""
    if steps is not None:
        out = "steps=" + encode(steps)
    elif walkthrough is not None:
        out = "walkthrough=" + quote(walkthrough, safe="")
    elif tap is None and show is None:
        return lead
    else:
        key, at = ("tap", tap) if tap is not None else ("show", show)
        out = f"{key}={quote(at, safe=':')}"
        if say:
            out += "&say=" + quote(say, safe="")
    return lead + "&" + out if lead else out


def asked(info, show=None, tap=None, walkthrough=None, steps=None, path=None):
    """The anchors a link asks for that the page does not declare."""
    if walkthrough is not None:
        if walkthrough not in info["walkthroughs"]:
            return [f"the page declares no walkthrough named {walkthrough!r}"]
        return []
    ats = anchors_of(show, tap, steps, path)
    return [x for x in map(miswritten, ats) if x] \
        + [f"{a!r} is not an anchor on this page" for a in ats
           if not miswritten(a) and resolve(info, str(a)) is None]


# A bare selector is read by the kit as a name, so it lands nowhere; a page that
# declares no names would otherwise pass it as unchecked (2026-10-29: four such
# links in one session, each "Not on this page" on the reader's screen). A name
# may carry ':', '/', '.' and '-' (`table:docs/x.csv`), never these.
SELECTOR = re.compile(r"[\[\]=>*~+\s]|^[.#]")


# `anchors` prints a name and its kind side by side, which reads as `id:card`;
# the name alone is the anchor.
PREFIXED_NAME = re.compile(r"(?:id|at):.")


def miswritten(at):
    """What to write in place of an anchor in a form the kit does not define, else ''."""
    at = str(at)
    if looks_like_selector(at):
        return f"{at!r} is a CSS selector; the kit reads it as a name, so write css:{at}"
    if PREFIXED_NAME.match(at):
        return f"{at!r} is not an anchor; write the name or id alone: {at[3:]}"
    return ""


def looks_like_selector(at):
    return not at.startswith(("text:", "css:", "component:")) and bool(SELECTOR.search(at))


def address(at):
    """(page, anchor): the page part before the first '!', when what comes
    before it reads as a page (lib/kits/look.js, address())."""
    at = str(at or "").strip()
    k = at.find("!")
    if k > 0:
        page = at[:k].strip()
        if not re.match(r"(text|css):", page) and re.search(r"[/?]|\.html?(#|$)", page):
            return page, at[k + 1:].strip()
    return "", at


def on_page(page, path):
    """Whether a page part names the file being checked: the same path, read
    from the site root, with an index.html or a query and fragment set aside."""
    if not page:
        return True
    bare = lambda p: re.sub(r"index\.html?$", "", p.lstrip("/"))
    return bare(re.split(r"[?#]", page)[0]) == bare(str(path))


def anchors_of(show=None, tap=None, steps=None, path=None):
    """The anchors a link names on this page; a note step and an intro name
    none, and a stop on another page is not this page's to check."""
    if steps is not None:
        out = []
        for s in steps:
            page, at = address(s.get("at"))
            page = page or s.get("page", "")
            if at and on_page(page, path) if path is not None else at and not page:
                out.append(at)
        return out
    one = tap if tap is not None else show
    return [one] if one is not None else []


def elsewhere(steps, path):
    """The stops a sequence places on another page."""
    return [s.get("at") for s in (steps or [])
            if (address(s.get("at"))[0] or s.get("page"))
            and not on_page(address(s.get("at"))[0] or s.get("page"), path)]


SITE = "https://mehrlander.github.io/web-tools/"
REGISTRY = "mehrlander/web-tools-private"
ID_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789"


def new_id(now=None):
    """<yymmdd>-<six [a-z0-9]>, the day in UTC."""
    now = now or datetime.datetime.now(datetime.timezone.utc)
    return now.strftime("%y%m%d") + "-" + "".join(secrets.choice(ID_CHARS) for _ in range(6))


def store_path(look_id):
    """Where a stored walkthrough lives in the registry: looks/<yyyy>/<mm>/<id>.json."""
    m = re.fullmatch(r"(\d{2})(\d{2})\d{2}-[a-z0-9]{6}", look_id)
    if not m:
        raise ValueError(f"{look_id!r} is not a walkthrough id")
    return f"looks/20{m.group(1)}/{m.group(2)}/{look_id}.json"


def page_link(page, frag):
    """The site address of a page with look keys added to its fragment."""
    page = page.lstrip("/")
    return SITE + page + ("&" if "#" in page else "#") + frag


CLOUD_ID = re.compile(r"^(?:https://claude\.ai/code/)?(?:session_|cse_)?(01[A-Za-z0-9]{18,})$")


def cloud_id(s):
    """A claude.ai session id in its `session_01…` form, from that form, the
    `cse_01…` form, the bare id or its claude.ai link; else ""."""
    m = CLOUD_ID.match(str(s or "").strip())
    return "session_" + m.group(1) if m else ""


def session_ids(given=None, env=None):
    """(session, agent): the local id, whose first eight characters are the record
    short, and the claude.ai id. With nothing given, both are this session's. A
    claude.ai id given for this session is recorded with this session's local id;
    one given for another session stays in `session`, as records saved before
    2026-12-10 hold it, and lib/kits/look.js resolves it through the sessions cache."""
    env = os.environ if env is None else env
    local = env.get("CLAUDE_CODE_SESSION_ID", "")
    here = cloud_id(env.get("CLAUDE_CODE_REMOTE_SESSION_ID", ""))
    if given is None:
        return local, here
    agent = cloud_id(given)
    if not agent:
        return given, here if given and given == local else ""
    return (local if local and agent == here else given), agent


def record(steps, page, intro="", session="", look_id=None, now=None, repo="", branch="", pr=None, agent=""):
    """The stored file's content. `made` finds the turn that saved it (pages/turn.html
    takes #id=<short>&at=<made>); `agent`, the claude.ai id, and `repo`, `branch` and
    `pr`, kept only when known, name the session on claude.ai and the work it shows,
    for the dock's source line (lib/kits/look.js)."""
    now = now or datetime.datetime.now(datetime.timezone.utc)
    look_id = look_id or new_id(now)
    rec = {"id": look_id, "intro": intro or "", "steps": steps, "page": page, "session": session or "",
           "made": now.strftime("%Y-%m-%dT%H:%M:%SZ")}
    if agent:
        rec["agent"] = agent
    if repo and (branch or pr):
        rec["repo"] = repo
        if branch:
            rec["branch"] = branch
        if pr:
            rec["pr"] = int(pr)
    return rec


def working_branch(cwd="."):
    """The checkout's owner/repo and branch, or ("", "") on a default branch, a
    detached head, or no GitHub origin: a walkthrough saved there shows no work."""
    def run(*a):
        try:
            return git(cwd, *a, check=False).stdout.strip()
        except (OSError, RuntimeError):
            return ""
    branch = run("rev-parse", "--abbrev-ref", "HEAD")
    m = re.search(r"github\.com[:/]([\w.-]+/[\w.-]+?)(?:\.git)?/?$", run("remote", "get-url", "origin"))
    if not m or branch in ("", "HEAD", "main", "master"):
        return "", ""
    return m.group(1), branch


def masked(text):
    """`text` with the user part of any address removed: a remote's address can
    hold a token, and git repeats the address in what it says."""
    return re.sub(r"(\w+://)[^/\s@]+@", r"\1", text)


def git(repo, *args, env=None, inp=None, check=True):
    # Bytes in, so Windows does not turn LF into CRLF on the way to hash-object;
    # the output is decoded as text mode would, line endings included.
    try:
        r = subprocess.run(["git", "-C", str(repo), *args], capture_output=True,
                           input=None if inp is None else inp.encode("utf-8"),
                           timeout=120 if args[0] in ("clone", "fetch", "push") else 30,
                           env={**os.environ, "GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "Never", **(env or {})})
    except subprocess.TimeoutExpired:
        raise RuntimeError(f"git {args[0]} timed out") from None
    r.stdout, r.stderr = (b.decode("utf-8").replace("\r\n", "\n").replace("\r", "\n") for b in (r.stdout, r.stderr))
    r.stderr = masked(r.stderr)
    if check and r.returncode:
        raise RuntimeError(f"git {args[0]} failed: {r.stderr.strip()}")
    return r


def checkout(registry=REGISTRY):
    """The registry's selected checkout, in flat or migrated workspace layouts."""
    here = ROOT
    name = registry.split("/")[-1]
    candidates = []
    try:
        from web_tools_workspace_paths import estate_root, resolve_repository
    except ImportError:
        pass  # A standalone copy still finds flat sibling clones below.
    else:
        for source in (here, Path.cwd()):
            roots = [estate_root(source)]
            # Cloud task worktrees can sit in a scratch folder, far from the
            # primary checkout and its sibling registry. Git retains that link.
            try:
                common = git(source, "rev-parse", "--git-common-dir", check=False).stdout.strip()
            except (OSError, RuntimeError):
                common = ""
            if common:
                common = Path(common)
                common = common if common.is_absolute() else source / common
                roots.append(estate_root(common.resolve().parent))
            for root in dict.fromkeys(roots):
                selected = resolve_repository(root, name)
                if selected:
                    candidates.append(selected)
    for base in (here, here.parent, Path.cwd(), Path.cwd().parent):
        try:
            kids = sorted(base.iterdir())
        except OSError:
            continue
        candidates.extend([base, *kids])
    for d in dict.fromkeys(candidates):
        if not (d / ".git").exists():
            continue
        url = git(d, "remote", "get-url", "origin", check=False).stdout.strip()
        if re.search(r"[/:]" + re.escape(registry) + r"(\.git)?/?$", url):
            return d
    return None


def push(repo, path, body, message, attempts=5):
    """Commit one new file onto the registry's main by git plumbing, from a
    one-commit, blobless clone in a temporary directory; a lost race refetches
    and retries.

    The checkout `repo` names the remote and the committer and is otherwise left
    alone. Publishing from it once meant fetching main at a depth equal to its
    own commit count, since `fetch --depth` on a shallow clone also shortens the
    history every other reader of that checkout relies on; that depth grew with
    each merge it pulled in (1767, then 17359 commits on 2026-12-12), outran the
    fetch timeout, and each timeout left .git/shallow.lock behind. The
    temporary clone costs one commit and its trees, and its locks die with it."""
    url = git(repo, "remote", "get-url", "origin").stdout.strip()
    who = {}
    for key, names in (("user.name", ("GIT_AUTHOR_NAME", "GIT_COMMITTER_NAME")),
                       ("user.email", ("GIT_AUTHOR_EMAIL", "GIT_COMMITTER_EMAIL"))):
        v = git(repo, "config", key, check=False).stdout.strip()
        if v:
            who.update({n: v for n in names})
    with tempfile.TemporaryDirectory() as tmp:
        work = os.path.join(tmp, "registry")
        git(tmp, "clone", "-q", "--depth=1", "--filter=blob:none", "--no-checkout",
            "--single-branch", "--branch", "main", url, work)
        for attempt in range(attempts):
            if attempt:
                git(work, "fetch", "-q", "--depth=1", "--filter=blob:none", "origin", "main")
            tip = git(work, "rev-parse", "origin/main").stdout.strip()
            if git(work, "ls-tree", "-z", "--name-only", tip, "--", path).stdout.strip():
                if git(work, "show", f"{tip}:{path}").stdout == body:
                    return
                raise RuntimeError(f"{path} already exists with different content; refusing to replace it")
            blob = git(work, "hash-object", "-w", "--stdin", inp=body).stdout.strip()
            env = {"GIT_INDEX_FILE": os.path.join(tmp, "index")}
            git(work, "read-tree", tip, env=env)
            git(work, "update-index", "--add", "--cacheinfo", f"100644,{blob},{path}", env=env)
            tree = git(work, "write-tree", "--missing-ok", env=env).stdout.strip()
            c = git(work, "commit-tree", tree, "-p", tip, "-m", message, env=who).stdout.strip()
            result = git(work, "push", "-q", "origin", f"{c}:refs/heads/main", check=False)
            if result.returncode == 0:
                return
            if not re.search(r"non-fast-forward|fetch first|\[rejected\]|failed to update ref", result.stderr, re.I):
                raise RuntimeError("git push failed: " + result.stderr.strip())
            time.sleep(2)
    raise RuntimeError("the push to main kept losing the race")


def commit(rec, registry=REGISTRY):
    """Put the record on the registry's main: by git push from a local clone when
    there is one (a cloud session's proxy refuses API writes), else through the
    REST contents API."""
    path = store_path(rec["id"])
    body = json.dumps(rec, ensure_ascii=False, indent=2) + "\n"
    message = f"looks: {rec['id']}" + (f" ({rec['intro'][:60]})" if rec["intro"] else "")
    repo = checkout(registry)
    if repo:
        push(repo, path, body, message)
        return path
    payload = {"message": message, "content": base64.b64encode(body.encode("utf-8")).decode("ascii"), "branch": "main"}
    try:
        r = subprocess.run(["gh", "api", "-X", "PUT", f"repos/{registry}/contents/{path}", "--input", "-"],
                           input=json.dumps(payload), capture_output=True, text=True, encoding="utf-8", timeout=120)
    except subprocess.TimeoutExpired:
        raise RuntimeError("gh api timed out while storing the walkthrough") from None
    if r.returncode != 0:
        raise RuntimeError((r.stderr or r.stdout).strip() or f"gh api exited {r.returncode}")
    return path


def read_steps(source):
    """The steps a save is given: JSON from a file, or stdin for '-' or none."""
    text = sys.stdin.read() if source in (None, "-") else Path(source).read_text(encoding="utf-8")
    return validate_steps(json.loads(text))


# What a stored step may hold. The kit ignores any other key, so a target written
# as `show` drew the note with nothing marked, and the test passed it as a note.
STEP_KEYS = {"at", "say", "page", "mark", "tap"}


def validate_steps(steps):
    """Reject authoring data the runtime would drop, truncate or misinterpret."""
    if not isinstance(steps, list) or not 1 <= len(steps) <= 50:
        raise ValueError("the steps must be a nonempty list of at most 50 objects")
    for i, step in enumerate(steps, 1):
        if not isinstance(step, dict):
            raise ValueError(f"step {i} must be an object with an `at` or a `say`")
        unknown = sorted(set(step) - STEP_KEYS)
        if unknown:
            raise ValueError(f"step {i}: {', '.join(unknown)} is not a step key; a step takes "
                             + ", ".join(sorted(STEP_KEYS)) + ". The target goes in `at`")
        for key in ("at", "say", "page", "mark"):
            if key in step and not isinstance(step[key], str):
                raise ValueError(f"step {i}: {key} must be text")
        if not (step.get("at", "").strip() or step.get("say", "").strip()):
            raise ValueError(f"step {i} needs an `at` or a `say`")
        page, inside = address(step.get("page"))
        if page:
            fixed = {**step, "page": page, "at": step.get("at", "").strip() or inside}
            raise ValueError(f"step {i}: `page` takes a page alone; `<page>!<anchor>` is read only in `at`, and in "
                             f"`page` it opens an address that does not exist. Write "
                             + json.dumps({k: fixed[k] for k in ("page", "at", *step) if fixed[k]}, ensure_ascii=False))
        if len(" ".join(step.get("say", "").split())) > 500:
            raise ValueError(f"step {i}: say exceeds the runtime's 500-character limit")
        # The badge's length as the kit counts it (lib/kits/look.js), in UTF-16 units.
        badge = " ".join(step.get("mark", "").split())
        if len(badge.encode("utf-16-le")) // 2 > 3:
            raise ValueError(f"step {i}: the badge shows three characters of `mark`, so {badge!r} would be cut. "
                             "Leave `mark` out for the step's number, or give an emoji")
        if "tap" in step and not isinstance(step["tap"], (bool, str)):
            raise ValueError(f"step {i}: tap must be true, false or a label")
        if step.get("tap") and not step.get("at", "").strip():
            raise ValueError(f"step {i}: a tap needs an anchor")
    return steps


def site_source(page, root=ROOT):
    """A destination on this deployed site, resolved against this hub checkout."""
    u = urlsplit(page)
    raw = unquote(u.path)
    if u.scheme or u.netloc or "\\" in raw or ":" in raw or ".." in raw.split("/"):
        raise ValueError("--page must be a path from the Web Tools site root, not a URL or parent path")
    path = (root / raw.lstrip("/")).resolve()
    if not path.is_relative_to(root):
        raise ValueError("the page is outside this checkout")
    if path.is_dir():
        path /= "index.html"
    if not path.is_file():
        raise ValueError(f"the page's source is missing: {page}")
    return path


def validates_own_anchors(page):
    """Renderers and framed apps receive anchors from their rendered content."""
    u = urlsplit(page)
    return not (parse_qs(u.query).get("app") or u.path.lstrip("/") in
                ("pages/data-view.html", "pages/toss-render.html"))


def check_saved_steps(page, steps):
    """Check each local destination; explicitly report targets that need a browser."""
    # A helper invoked by absolute path may belong to a different worktree.
    # Prefer the caller's hub checkout; elsewhere use the helper's checkout.
    root = next((p for p in (Path.cwd(), *Path.cwd().parents)
                 if (p / "python/look-link.py").is_file() and (p / "app/index.html").is_file()), ROOT)
    source = site_source(page, root)
    infos = {}
    for i, step in enumerate(steps, 1):
        destination, anchor = address(step.get("at"))
        destination = destination or step.get("page") or page
        if miswritten(anchor):
            raise ValueError(f"step {i}: {miswritten(anchor)}")
        u = urlsplit(destination)
        if u.scheme or u.netloc:
            print(f"note: step {i} is on another site, so it is unchecked here", file=sys.stderr)
            continue
        target = source if destination == page else site_source(destination, root)
        if not validates_own_anchors(destination):
            print(f"note: step {i} targets rendered content, so its anchor is unchecked here", file=sys.stderr)
            continue
        if target not in infos:
            infos[target] = read_source(target)
        if not infos[target]["takes"]:
            raise ValueError(f"step {i}: {destination} does not load the look kit; use a render route")
        if anchor and resolve(infos[target], anchor) is None:
            raise ValueError(f"step {i}: {anchor!r} is not an anchor on {destination}")
        if anchor and resolve(infos[target], anchor) in ("unchecked", "prefix"):
            print(f"note: step {i}'s target resolves only on the rendered page; unchecked here", file=sys.stderr)


def save(o):
    try:
        steps = read_steps(o.steps)
        check_saved_steps(o.page, steps)
    except (OSError, ValueError) as e:
        print(f"! {e}", file=sys.stderr)
        return 2
    session, agent = session_ids(o.session)
    repo, branch = working_branch()
    if o.branch is not None:
        branch = o.branch
    rec = record(steps, o.page, intro=o.intro or "", session=session, agent=agent,
                 repo=repo or ("mehrlander/web-tools" if branch or o.pr else ""), branch=branch, pr=o.pr)
    if not o.dry_run:
        try:
            commit(rec)
        except (OSError, RuntimeError) as e:
            print(f"! not stored: {e}", file=sys.stderr)
            print("Embedded fallback (not stored): " + page_link(o.page, fragment(steps=steps, intro=o.intro)), file=sys.stderr)
            return 1
    print(page_link(o.page, "look=" + rec["id"]))
    print(page_link(o.page, fragment(steps=steps, intro=o.intro)))
    return 0


LOOK_KEY = re.compile(r"(?:[#&]|%23|%26)(?:show|tap|walkthrough|steps|intro|look)=", re.I)


def stored(look_id):
    """A saved walkthrough's record, from the registry's main."""
    path = store_path(look_id)
    try:
        r = subprocess.run(["gh", "api", "-H", "Accept: application/vnd.github.raw+json",
                            f"repos/{REGISTRY}/contents/{path}?ref=main"],
                           capture_output=True, text=True, encoding="utf-8", timeout=60)
    except subprocess.TimeoutExpired:
        raise RuntimeError(f"gh api timed out while reading {path}") from None
    if r.returncode:
        raise RuntimeError(f"no walkthrough {look_id}: {REGISTRY} has no {path}" if "HTTP 404" in r.stderr
                           else (r.stderr or r.stdout).strip() or f"gh api exited {r.returncode}")
    return json.loads(r.stdout)


def test_link(target, read=stored):
    """The link a test opens: a stored id on the page it was saved for, else the
    link itself, whole or from the site root."""
    t = target.strip()
    t = re.sub(r"^#?look=", "", t)
    if re.fullmatch(r"\d{6}-[a-z0-9]{6}", t):
        return page_link(read(t)["page"], "look=" + t)
    if not re.match(r"https?://", t):
        t = SITE + t.lstrip("/")
    if not t.startswith(SITE):
        raise ValueError(f"a look link opens a page under {SITE}")
    if not LOOK_KEY.search(t):
        raise ValueError("that link asks for no walkthrough: its fragment has no look=, steps=, show= or the like")
    return t


def test(o):
    runner = ROOT / "node/render/walkthrough-run.mjs"
    try:
        link = test_link(o.target)
        if not runner.is_file() or not (ROOT / "node_modules/playwright").is_dir():
            raise RuntimeError(f"the browser half is not installed; run `npm run setup` in {ROOT}")
        cmd = ["node", str(runner), link, "--wait", str(o.wait)] + (["--out", str(Path(o.out).resolve())] if o.out else [])
        return subprocess.run(cmd).returncode
    except (OSError, ValueError, KeyError, RuntimeError) as e:
        print(f"! {e}", file=sys.stderr)
        return 2


def parser():
    ap = argparse.ArgumentParser(description="Make a look link for a page and check its anchors.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("anchors", help="list the anchors a page declares")
    a.add_argument("page")
    a.add_argument("--json", action="store_true")
    c = sub.add_parser("check", help="every declared walkthrough step and opener resolves")
    c.add_argument("pages", nargs="+")
    m = sub.add_parser("make", help="print a look fragment for a page",
                       description="Print a fragment only after its source checks pass. A failure leaves stdout empty.")
    m.add_argument("page")
    g = m.add_mutually_exclusive_group()
    g.add_argument("--show")
    g.add_argument("--tap")
    g.add_argument("--walkthrough")
    g.add_argument("--steps", help="a JSON list of {at, say?, tap?}, or {say} for a message with no target")
    m.add_argument("--say")
    m.add_argument("--intro", help="a message card shown first, with no target")
    m.set_defaults(error=m.error)
    v = sub.add_parser("save", help="store a walkthrough in the registry and print its short and long links",
                       description="Check local destinations and store the walkthrough. On failure stdout is empty; "
                       "stderr includes the error and any embedded fallback, which is not a saved reference.")
    v.add_argument("steps", nargs="?", help="a JSON file of steps; '-' or none reads stdin")
    v.add_argument("--page", required=True, help="the start address, from the site root (pages/branch.html, app/?view=map)")
    v.add_argument("--intro", help="a message card shown first, with no target")
    v.add_argument("--session", help="the session that made it, its local or claude.ai id; default $CLAUDE_CODE_SESSION_ID")
    v.add_argument("--branch", help="the branch the walkthrough shows; default this checkout's, unless main")
    v.add_argument("--pr", type=int, help="the pull request the walkthrough shows")
    v.add_argument("--dry-run", action="store_true", help="print both links and commit nothing")
    t = sub.add_parser("test", help="open a walkthrough in a headless phone and report every stop",
                       description="Open a walkthrough as its reader would and report every stop. Exits 0 when all "
                       "pass, 1 when one fails, 2 when nothing could be tested.")
    t.add_argument("target", help="a saved walkthrough's id, or a look link in quotes, a toss of a branch's page included")
    t.add_argument("--out", help="the folder for the pictures and report.json; default node/.preview/walkthrough-<id>")
    t.add_argument("--wait", type=float, default=40, help="the most seconds a stop's page may take to load (40)")
    return ap


def main(argv=None):
    if script_guide:
        script_guide.answer(__file__, argv)
    o = parser().parse_args(argv)

    if o.cmd == "test":
        return test(o)

    if o.cmd == "save":
        return save(o)

    if o.cmd == "anchors":
        info = read_source(o.page, fresh=True)
        if o.json:
            print(json.dumps({k: sorted(v) if isinstance(v, set) else v for k, v in info.items()
                              if k not in ("checkout", "fresh")}, indent=2))
            return 0
        for n in sorted(info["names"]):
            print(f"{n}\tname")
        for p in sorted(info["prefixes"]):
            print(f"{p}*\tprefix")
        for i in sorted(info["ids"] - info["names"]):
            print(f"{i}\tid")
        for w in sorted(info["walkthroughs"]):
            print(f"{w}\twalkthrough")
        if not info["takes"]:
            print("! this page neither boots the web-tools loader nor loads kits/look.js, "
                  "so a look link reaches it only through the toss renderer", file=sys.stderr)
        return 0

    if o.cmd == "check":
        bad = 0
        for page in o.pages:
            for p in problems(read_source(page)):
                print(f"{page}: {p}")
                bad += 1
        return 1 if bad else 0

    if o.show is None and o.tap is None and o.walkthrough is None and o.steps is None and not o.intro:
        o.error("one of --show, --tap, --walkthrough, --steps or --intro is required")
    source = re.split(r"[?#]", o.page)[0]
    try:
        info = read_source(source)
    except (OSError, ValueError) as e:
        print(f"! {e}", file=sys.stderr)
        return 2
    steps = None
    if o.steps is not None:
        try:
            steps = validate_steps(json.loads(o.steps))
        except ValueError as e:
            print(f"! --steps: {e}", file=sys.stderr)
            return 2
    misses = asked(info, show=o.show, tap=o.tap, walkthrough=o.walkthrough, steps=steps, path=source)
    for x in misses:
        print("! " + x, file=sys.stderr)
    ats = [] if o.walkthrough is not None else anchors_of(o.show, o.tap, steps, o.page)
    for at in elsewhere(steps, o.page):
        print(f"note: {at!r} is on another page, so it is unchecked here", file=sys.stderr)
    for at in ats:
        how = resolve(info, str(at))
        if how == "prefix":
            print(f"note: {at!r} matches only a bound prefix; the page makes the rest of the name at run time",
                  file=sys.stderr)
        elif how == "unchecked":
            print(f"note: {at!r} resolves only on the rendered page, so it is unchecked here", file=sys.stderr)
    if not info["takes"]:
        print("! this page neither boots the web-tools loader nor loads kits/look.js, "
              "so the link works only through the toss renderer", file=sys.stderr)
    if misses:
        return 1
    print(fragment(show=o.show, tap=o.tap, say=o.say, walkthrough=o.walkthrough, steps=steps, intro=o.intro))
    return 0


if __name__ == "__main__":
    sys.exit(main())
