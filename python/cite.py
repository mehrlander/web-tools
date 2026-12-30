#!/usr/bin/env python3
"""Print the Markdown citation link for one thing a reply cites.

    cite.py <kind> <id> [--text T] [--json]
    cite.py --list [--json]

The kinds, their glyphs, the id forms each accepts and the URL templates are the
rows of skills/default/cite-kinds.csv, read through skills/default/cite_kinds.py,
the module the plugin's hooks import. This file adds only the command line and
one lookup a template cannot hold: a session named by its cloud id (session_ or
cse_) is resolved to its short id through state/sessions.json in a
web-tools-private checkout beside this one. That checkout's .web-tools.json
also names the standing sessions (`standing`, and `programs` with a `session`):
one of them is cited with its own emoji, and by its name as well as its id.

An inquiry, a user call and a proposition are cited in one form: the glyph and
then the name in italics, both inside the link. The name is read from the
record, on the main branch of its repository on GitHub (`gh api`), since a
checkout can be days old, and where that fails from a checkout beside this one,
with a line on stderr that gives the date of its copy. --text gives the name of
an inquiry or a user call without a read, and where neither can be read the
link is the glyph alone, with the reason on stderr.

A proposition's glyph is its own animal, and its document count and tags follow
the link; skills/documentation/propositions.py composes the caption, and --text
does not apply to it. Its id is its number, or an old doc hold's or matter's
id. The link opens its page, which shows its reason, its edits and Approve, and
the count its documents in the Props view; a closed one, which the Props view
does not list, links to its page twice.

For any other kind the link text is by default the glyph, the in-sentence form of
docs/CONVERSATION.md "Reference is a link"; --text gives the caption form.
--json prints {kind, text, url, link}. Exit 2 on an unknown kind, an id in no
form the kind takes, or a proposition that cannot be read, with the reason on
stderr.
"""
import argparse
import importlib.util
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.append(str(ROOT / "skills" / "inquiries"))
import inquiry_text  # noqa: E402  (skills/inquiries/inquiry_text.py, a record's Markdown or JSON)
sys.path.append(str(ROOT / "skills" / "hooks"))
try:
    import script_guide  # noqa: E402
except ImportError:
    script_guide = None  # copied without skills/hooks, --help is argparse's


def module():
    spec = importlib.util.spec_from_file_location("cite_kinds", ROOT / "skills" / "default" / "cite_kinds.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def private_checkouts():
    """web-tools-private checkouts near this one, nearest first."""
    for up in (ROOT.parent, ROOT.parent.parent):
        for name in ("web-tools-private", "web-tools-private/main", "web-tools-private-main"):
            yield up / name


def short_from_cloud(ident):
    """The short id a sessions index pairs with a cloud id, or None."""
    cloud = re.sub(r"^(?:https://claude\.ai/code/)?(?:session_|cse_)", "", ident)
    for repo in private_checkouts():
        index = repo / "state" / "sessions.json"
        if not index.is_file():
            continue
        try:
            rows = json.loads(index.read_text(encoding="utf-8")).get("rows") or []
        except (OSError, ValueError):
            continue
        for r in rows:
            if str(r.get("agent") or "").endswith("session_" + cloud):
                return r.get("id")
    return None


def standing_module():
    spec = importlib.util.spec_from_file_location("standing_sessions", ROOT / "skills" / "hooks" / "standing-sessions.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def standing_sessions():
    """The standing sessions a web-tools-private checkout declares
    (skills/hooks/standing-sessions.py)."""
    for repo in private_checkouts():
        if (repo / ".web-tools.json").is_file():
            return [r for r in standing_module().read(repo) if r["emoji"]]
    return []


def standing_emoji(short):
    """The emoji of the standing session with this short id, or None."""
    return next((r["emoji"] for r in standing_sessions() if short_from_cloud(r["session"]) == short), None)


def resolve(kind, ident):
    """The id as the registry's forms take it, after the lookups."""
    if kind in ("session", "turn"):
        head, sep, at = ident.partition("@")
        named = standing_module().find(standing_sessions(), head)
        ident = (named["session"] if named else head) + sep + at
    if kind in ("session", "turn") and re.match(r"(?:https://claude\.ai/code/)?(?:session_|cse_)", ident):
        head, _, at = ident.partition("@")
        short = short_from_cloud(head)
        if not short:
            raise ValueError(f"{kind}: no sessions index in a web-tools-private checkout names {head}; "
                             "give the short id, or cite the session as https://claude.ai/code/<id>")
        return short + ("@" + at if at else "")
    return ident


REGISTRY = "mehrlander/web-tools-private"
PROPOSITION_DOCS = "https://mehrlander.github.io/web-tools/app/?view=props&group=matter&matter={n}"


def run(args, wait, **env):
    """(stdout, "") of a command, or (None, why it gave none)."""
    try:
        got = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", timeout=wait, env={**os.environ, **env})
    except FileNotFoundError:
        return None, f"{args[0]} is not installed"
    except subprocess.TimeoutExpired:
        return None, f"no answer in {wait} seconds"
    except OSError as e:
        return None, f"{args[0]} did not start: {e.strerror or e}"
    return (got.stdout, "") if got.returncode == 0 else (None, (got.stderr.strip().splitlines() or ["it failed"])[-1][:200])


def store_sources(repo_name=REGISTRY):
    """(name, read) for each place a record can be read, best first;
    read(path) gives (text, "") or (None, why)."""
    yield "GitHub", lambda f: run(["gh", "api", f"repos/{repo_name}/contents/{f}?ref=main",
                                   "-H", "Accept: application/vnd.github.raw"], 15)
    if repo_name != REGISTRY:
        return
    for repo in private_checkouts():
        if (repo / ".git").exists():
            # Without the lazy fetch a partial clone would try GitHub again.
            yield str(repo), lambda f, repo=repo: run(["git", "-C", str(repo), "show", f"origin/main:{f}"], 15, GIT_NO_LAZY_FETCH="1")


def copied(name, why):
    """The note that a record came from the checkout `name`, and its date."""
    at = run(["git", "-C", name, "log", "-1", "--format=%cI", "origin/main"], 5)[0]
    return f"read from {name} as of {(at or 'an unknown date').strip()}, since {why}"


def record_name(ck, kind, ident):
    """(name, note): the title of an inquiry or the question of a user call as
    its record has it; the name None where the record cannot be read."""
    f = ck.parse(kind, ident)
    repo, paths = (REGISTRY, [f"inquiries/{f['id']}.json", f"inquiries/{f['id']}.md"]) if kind == "inquiry" else (f["repo"], [f["path"]])
    why = []
    for name, read in store_sources(repo):
        for path in paths:
            text, bad = read(path)
            if text is not None:
                break
        if text is None:
            why.append(f"{name}: {bad}")
            continue
        try:
            found = (re.search(r"^title:[ \t]*(.+)$", inquiry_text.as_markdown(text), re.M) or [None, ""])[1] if kind == "inquiry" else json.loads(text).get("question")
        except (KeyError, TypeError, ValueError):
            found = ""
        found = " ".join(str(found or "").strip().strip("\"'").split())
        if found:
            return found, "" if name == "GitHub" else copied(name, why[0])
        why.append(f"{name}: {path} states no {'title' if kind == 'inquiry' else 'question'}")
    return None, f"{kind}: could not read the name of {ident}, so its glyph stands alone. " + "; ".join(why)


def proposition(ident):
    """(record, note): the proposition an id names, the note saying which copy
    was read where that is not GitHub's main. ValueError where none has it."""
    ident = ident.strip().lstrip("#")
    m = re.fullmatch(r"([1-9]\d*)(?:-[1-9]\d*)?", ident)
    if not m and not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", ident):
        raise ValueError(f"proposition: {ident!r} is not a number, or an old doc hold's or matter's id")
    why = []
    for name, read in store_sources():
        n = m and m.group(1)
        if not n:
            text, bad = read("propositions/ids.json")
            if text is None:
                why.append(f"{name}: {bad}")
                continue
            n = json.loads(text).get(ident)
            if n is None:
                why.append(f"{name}: ids.json has no {ident} (an old id closed before the conversion of 2026-12-24 has no number)")
                continue
            if isinstance(n, list):
                raise ValueError(f"proposition: {ident} was split among {', '.join(map(str, n))}; give one of those numbers")
        text, bad = read(f"propositions/{n}.json")
        if text is None:
            why.append(f"{name}: {bad}")
            continue
        if name == "GitHub":
            return json.loads(text), ""
        return json.loads(text), copied(name, why[0])
    raise ValueError(f"proposition: could not read {ident}. " + "; ".join(why)
                     + (f"; no {REGISTRY} checkout beside this one" if len(why) < 2 else ""))


def proposition_module():
    spec = importlib.util.spec_from_file_location("propositions", ROOT / "skills" / "documentation" / "propositions.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def cite_proposition(ck, ident, as_json):
    p, note = proposition(ident)
    url = ck.url("proposition", str(p["n"]))
    documents = PROPOSITION_DOCS.format(n=p["n"]) if p.get("status") == "open" else url
    mark = p.get("animal") or ck.row("proposition")["glyph"]
    md = proposition_module().caption(p, url, documents, mark)
    if note:
        print(f"cite: {note}", file=sys.stderr)
    if not p.get("animal"):
        print(f"cite: proposition {p['n']} has no animal, so {mark} stands in", file=sys.stderr)
    print(json.dumps({"kind": "proposition", "text": md[1:md.index("](")], "url": url, "link": md}, ensure_ascii=False) if as_json else md)


def parser():
    ap = argparse.ArgumentParser(description="Print the Markdown citation link for one cited thing.")
    ap.add_argument("kind", nargs="?")
    ap.add_argument("id", nargs="?")
    ap.add_argument("--text", help="link text for the caption form, in place of the glyph")
    ap.add_argument("--json", action="store_true", help="print kind, text, url and link as JSON")
    ap.add_argument("--list", action="store_true", help="print the kinds")
    return ap


def main(argv=None):
    if script_guide:
        script_guide.answer(__file__, argv)
    ap = parser()
    args = ap.parse_args(argv)
    ck = module()

    if args.list:
        rows = list(ck.kinds().values())
        if args.json:
            print(json.dumps([{k: r[k] for k in ("kind", "glyph", "text", "template", "example", "gloss")}
                              for r in rows], ensure_ascii=False, indent=2))
        else:
            width = max(len(r["kind"]) for r in rows)
            for r in rows:
                print(f"{r['kind']:<{width}}  {r['glyph'] or r['text']:<8}  {r['example']}")
        return 0
    if not (args.kind and args.id):
        ap.error("give a kind and an id, or --list")
    try:
        if args.kind == "proposition":
            if args.text:
                raise ValueError("proposition: its caption is fixed, so --text does not apply")
            cite_proposition(ck, args.id, args.json)
            return 0
        ident = resolve(args.kind, args.id)
        url = ck.url(args.kind, ident)
        text = args.text
        if not text and args.kind in ("session", "turn"):
            text = standing_emoji(ident[:8])
        if args.kind in ("inquiry", "user-call"):
            if not text:
                text, note = record_name(ck, args.kind, ident)
                if note:
                    print(f"cite: {note}", file=sys.stderr)
            text = text and proposition_module().plain(text)
        md = ck.link(args.kind, ident, text)
    except (KeyError, ValueError) as e:
        print(f"cite: {e.args[0]}", file=sys.stderr)
        return 2
    if args.json:
        text = md[1:md.index("](")]
        print(json.dumps({"kind": args.kind, "text": text, "url": url, "link": md}, ensure_ascii=False))
    else:
        print(md)
    return 0


if __name__ == "__main__":
    sys.exit(main())
