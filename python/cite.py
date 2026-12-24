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

By default the link text is the glyph, the in-sentence form of
docs/CONVERSATION.md "Reference is a link"; --text gives the caption form.
--json prints {kind, text, url, link}. Exit 2 on an unknown kind or an id in no
form the kind takes, with the reason on stderr.
"""
import argparse
import importlib.util
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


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


def main(argv=None):
    ap = argparse.ArgumentParser(description="Print the Markdown citation link for one cited thing.")
    ap.add_argument("kind", nargs="?")
    ap.add_argument("id", nargs="?")
    ap.add_argument("--text", help="link text for the caption form, in place of the glyph")
    ap.add_argument("--json", action="store_true", help="print kind, text, url and link as JSON")
    ap.add_argument("--list", action="store_true", help="print the kinds")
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
        ident = resolve(args.kind, args.id)
        url = ck.url(args.kind, ident)
        text = args.text
        if not text and args.kind in ("session", "turn"):
            text = standing_emoji(ident[:8])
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
