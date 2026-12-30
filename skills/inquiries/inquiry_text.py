"""inquiry_text.py: an inquiry record's text, whichever form its file takes.

A record is one file in web-tools-private's inquiries/: Markdown, <id>.md, or
data, <id>.json (node/build/inquiry-data.mjs converts one, inquiry.py adds to
one). Every Python reader takes a record's text through as_markdown(), which
returns Markdown as it stands and writes a data record out in the format
skills/inquiries/SKILL.md states, so each reader's own parsing serves both.

    RECORD             matches the repository path of a record's file; group 1 is its id
    chosen(names)      the record files among names or paths, one a record, sorted by
                       id: the .json one where a record has both
    as_markdown(text)  the record as Markdown; ValueError for JSON that does not
                       parse or is no record

It needs only the standard library and nothing beside it, so a hook can import it.
"""
import json
import re

RECORD = re.compile(r"^(?:tracker/)?inquiries/([^/]+)\.(?:md|json)$")
DATE = re.compile(r"\d{4}-\d{2}-\d{2}")
# What a data record holds beside its front matter.
PARTS = ("goal", "intro", "standing", "background", "questions", "positions", "decisions", "landing", "related",
         "other", "log")
LISTS = ("Questions", "Positions", "Decisions", "Landing", "Related", "Progress log")


def chosen(names):
    best = {}
    for name in names:
        stem, _, ext = name.rpartition(".")
        if ext in ("md", "json") and stem.rsplit("/", 1)[-1].upper() != "README" and (ext == "json" or stem not in best):
            best[stem] = name
    return [best[stem] for stem in sorted(best)]


def as_markdown(text):
    if not text.lstrip("\ufeff \t\r\n").startswith("{"):
        return text
    d = json.loads(text.lstrip("\ufeff"))
    if not isinstance(d.get("id"), str):
        raise ValueError("a data record has no id")
    front = "".join(f"{k}: {scalar(v)}\n" for k, v in d.items() if k not in PARTS)
    out = [f"---\n{front}---\n", f"# {d.get('title') or d['id']}\n"]
    if d.get("goal"):
        out.append(f"Goal: {d['goal']}\n")
    if d.get("intro"):
        out.append(d["intro"] + "\n")
    other = d.get("other") or []
    standing = d.get("standing") or {}
    if standing:
        out += plain([{"body": "", **standing}])
    out += plain(x for x in other if x["heading"].startswith("Where things stand"))
    out += section("Questions", map(question, d.get("questions") or []), other)
    out += plain(x for x in other if x["heading"] not in LISTS and not x["heading"].startswith("Where things stand"))
    if d.get("background"):
        out.append(f"## Prior discussion\n\n{d['background']}\n")
    out += section("Positions", map(position, d.get("positions") or []), other)
    out += section("Decisions", map(decision, d.get("decisions") or []), other)
    out += section("Landing", (item("- ", x["text"]) for x in d.get("landing") or []), other)
    out += section("Related", map(related, d.get("related") or []), other)
    out += section("Progress log", map(entry, d.get("log") or []), other)
    return "\n".join(out)


def scalar(v):
    """A front matter value, quoted where a bare one would be read short."""
    v = " ".join(str(v).split())
    return f'"{v}"' if re.search(r"(?:^|\s)#|^[\"']", v) else v


def plain(parts):
    return [f"## {x['heading']}\n\n{x['body']}\n" for x in parts]


def section(heading, items, other):
    """The section as a list of one, or of none where the record has no such part."""
    lead = [x["body"] + "\n" for x in other if x["heading"] == heading]
    items = list(items)
    return ["\n".join([f"## {heading}\n", *lead, *([("\n".join(items)) + "\n"] if items else [])])] if lead or items else []


def item(mark, text):
    """A list item, its further lines under its first."""
    first, *rest = str(text).split("\n")
    return "\n".join([mark + first, *(" " * len(mark) + line if line.strip() else "" for line in rest)])


def numbers(ns):
    return ("question " if len(ns) == 1 else "questions ") + " and ".join(map(str, ns))


def question(q):
    title = q.get("title") or ""
    lead = f"**{title}{'' if title[-1:] in '?!' else '.'}** " if title else ""
    body = [lead + (q.get("text") or ""), *(item(f"- ({o['key']}) ", o["text"]) for o in q.get("options") or []), q.get("after") or ""]
    if q.get("route"):
        body.append(f"Route: {q['route'].get('text') or q['route'].get('kind')}.")
    return item(f"{q['n']}. ", "\n".join(x for x in body if x.strip()))


def when(x):
    return " ".join(filter(None, [x.get("date"), x.get("time") and x["time"] + "Z"]))


def position(p):
    links = [f"[{x['label']}]({x['href']})" for x in p.get("links") or []]
    links = ", ".join([*links, *(f"`{i}`" for i in p.get("sessions") or [] if i not in " ".join(links))])
    lead = ", ".join(filter(None, [(p.get("author") or "") + (f" ({links})" if links else ""), when(p), p.get("note")]))
    body = [*(p.get("general") or []), *(
        item(f"{x['questions'][0]}. ", x["text"]) if len(x["questions"]) == 1 else f"**{numbers(x['questions']).capitalize()}:** {x['text']}"
        for x in p.get("parts") or [])]
    return item("- ", "\n\n".join([f"**{lead}.**", *body]))


def decision(x):
    # A converted entry's text opens as it was written; one inquiry.py added
    # keeps its date, author and questions beside the text.
    said = DATE.search(x["text"])
    if not x.get("date") or said and said.group() == x["date"]:
        return item("- ", x["text"])
    lead = ", ".join(filter(None, [when(x), x.get("author"), x.get("questions") and "on " + numbers(x["questions"])]))
    return item("- ", f"{lead}: {x['text']}")


def related(x):
    href, note = f"{x['id']}.json" if x.get("id") else x.get("href") or "", x.get("note") or ""
    if not href or f"]({href})" in note:
        return item("- ", note or x.get("label") or "")
    return item("- ", f"[{x.get('label') or x.get('id') or href}]({href})" + (f": {note}" if note else ""))


def actor(a):
    return f"the {a['label']} standing session" if a.get("kind") == "program" else a.get("key") or a.get("label") or ""


def entry(x):
    text, step, author = x.get("text") or "", x.get("next") or "", x.get("author") or ""
    if author and author.lower() not in text.lower():
        text = f"{author}: {text}"
    if step:
        # inquiry.py keeps who acts beside the step, which may not name them.
        unnamed = [a for a in x.get("next_by") or [] if re.sub("^the ", "", a.get("key") or a.get("label") or "").lower() not in step.lower()]
        text += " Next: " + " and ".join(map(actor, unnamed)) + (": " if unnamed else "") + step
    # "2026-12-15 (Content): …" keeps its opening.
    mark = "" if text[:1] == "," else " " if text[:1] == "(" else ": "
    return item("- ", when(x) + mark + text if when(x) else text)
