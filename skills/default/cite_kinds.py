"""Citation links, from the rows of cite-kinds.csv beside this file.

One row per kind of thing a reply cites: its glyph, its link text where the
kind keeps a name instead (a pull request, a house policy), the id forms it
accepts, and its URL template. python/cite.py is the command over it, and the
plugin's hooks import it from here, since the plugin carries skills/ and
nothing else.

A template fills {name} from the id's named groups, or from `defaults` where a
group is absent. A segment in square brackets is dropped whole when any field
inside it is empty, as `[@{branch}]` is for a bare owner/repo.

Standard library only, and nothing is read until a function is called, so a
hook that runs after every tool call pays for the table only when it links.
"""
import csv
import re
from pathlib import Path

TABLE = Path(__file__).with_name("cite-kinds.csv")
_rows = None


def kinds():
    """The registry's rows, keyed by kind, in file order."""
    global _rows
    if _rows is None:
        with open(TABLE, encoding="utf-8", newline="") as fh:
            _rows = {r["kind"]: r for r in csv.DictReader(fh)}
    return _rows


def row(kind):
    found = kinds().get(kind)
    if not found:
        raise KeyError(f"no citation kind {kind!r}; kinds: {', '.join(kinds())}")
    return found


def defaults(r):
    return dict(pair.split("=", 1) for pair in (r["defaults"] or "").split(";") if "=" in pair)


def parse(kind, ident):
    """The id's fields for this kind, defaults applied; ValueError when the id
    does not have one of the kind's forms."""
    r = row(kind)
    m = re.fullmatch(r["id_form"], ident.strip())
    if not m:
        raise ValueError(f"{kind}: {ident!r} is not in a form this kind takes ({r['gloss']})")
    fields = defaults(r)
    fields.update({k: v for k, v in m.groupdict().items() if v})
    return fields


_SEGMENT = re.compile(r"\[([^\[\]]*)\]")
_FIELD = re.compile(r"\{(\w+)\}")


def fill(template, fields):
    """The template with each {name} filled and each [segment] whose fields
    are not all present dropped."""
    def segment(m):
        names = _FIELD.findall(m.group(1))
        return _FIELD.sub(lambda f: str(fields[f.group(1)]), m.group(1)) if all(fields.get(n) for n in names) else ""
    out = _SEGMENT.sub(segment, template)
    missing = [n for n in _FIELD.findall(out) if not fields.get(n)]
    if missing:
        raise ValueError(f"template {template!r} needs {', '.join(missing)}")
    return _FIELD.sub(lambda f: str(fields[f.group(1)]), out)


def url(kind, ident=None, **fields):
    """The kind's URL, from an id in one of its forms or from fields given by
    name (a hook that already holds them skips the parse)."""
    r = row(kind)
    if ident is not None:
        fields = {**parse(kind, ident), **fields}
    else:
        fields = {**defaults(r), **{k: v for k, v in fields.items() if v}}
    return fill(r["template"], fields)


def text(kind, ident=None, **fields):
    """The default link text: the kind's text template where it keeps a name,
    else its glyph."""
    r = row(kind)
    if not r["text"]:
        return r["glyph"]
    if ident is not None:
        fields = {**parse(kind, ident), **fields}
    return fill(r["text"], {**defaults(r), **fields})


def link(kind, ident, label=None):
    """The Markdown link: [glyph](url) in a sentence, [label](url) when a
    caption is given. A text template that names {label} keeps its own text
    and takes the caption inside it, as the user call's named form does."""
    if label and "{label}" not in row(kind)["text"]:
        return f"[{label}]({url(kind, ident)})"
    return f"[{text(kind, ident, label=label)}]({url(kind, ident)})"
