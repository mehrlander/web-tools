#!/usr/bin/env python3
"""A document's class: state it in front matter, and compare the document with its class.

docs/document-classes.csv says what each class of document asks for. `properties`
names the fields, `sections` the second-level headings, and a question mark ends
one that a document may leave out. `other_sections` is `no` for a closed class,
whose documents have no heading outside the list, and `yes` for an open one.

A document states its class in the `class` field of its front matter. Three kinds
of file state none, since the file's name already gives the class and another
program reads the file: SKILL.md, an agent definition, and CLAUDE.md, AGENTS.md
or GEMINI.md. A folder's class is stated once, by the file that opens it. A
Markdown file with no class either way is unclassed.

    doc-class.py check [--root DIR] [PATH ...]   what each classed document lacks,
                                                 or has beyond a closed class;
                                                 exit 1 when there is any
    doc-class.py unclassed [--root DIR]          the tracked Markdown files with no class
    doc-class.py set CLASS PATH ...              write the class, leaving every line
                                                 of the document's text as it was

With no PATH, `check` reads every tracked Markdown file of the checkout at --root.
"""
import argparse
import csv
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
BY_NAME = [
    (re.compile(r"(^|/)SKILL\.md$"), "skill"),
    (re.compile(r"(^|/)agents/[^/]+\.md$"), "agent"),
    (re.compile(r"(^|/)(CLAUDE|AGENTS|GEMINI)\.md$"), "agent-instructions"),
]
FRONT = re.compile(r"\A---\n(.*?)^---[ \t]*(?:\n|\Z)", re.S | re.M)
FENCE = re.compile(r"^(`{3,}|~{3,}).*?^\1`*~*[ \t]*$", re.S | re.M)


def classes():
    with open(HERE / "docs/document-classes.csv", newline="", encoding="utf-8") as f:
        return {r["class"]: r for r in csv.DictReader(f)}


def read(text):
    """A document's front matter, as its top-level fields, and its second-level headings."""
    m = FRONT.match(text)
    fields = {}
    for line in m[1].splitlines() if m else []:
        if k := re.match(r"([\w-]+):[ \t]*(.*)$", line):
            fields[k[1]] = k[2].strip().strip("\"'")
    body = FENCE.sub("", text[m.end():] if m else text)
    return fields, [h.strip().rstrip("#").strip() for h in re.findall(r"^## +(.+)$", body, re.M)]


def class_of(path, fields):
    return next((c for rx, c in BY_NAME if rx.search(path)), None) or fields.get("class", "")


def compare(path, text, table):
    """What the document at `path` lacks or has too much of, a line each."""
    fields, heads = read(text)
    name = class_of(path, fields)
    if not name:
        return []
    if name not in table:
        return [f"no class {name} in docs/document-classes.csv"]
    row, out = table[name], []
    split = lambda s: [x.strip() for x in s.split(";") if x.strip()]
    if row["held_in"] == "front-matter":
        out += [f"no {p} in its front matter" for p in split(row["properties"]) if not p.endswith("?") and p not in fields]
    listed, has = split(row["sections"]), {h.lower() for h in heads}
    out += [f"no section {s}" for s in listed if not s.endswith("?") and s.lower() not in has]
    if row["other_sections"] == "no":
        known = {s.rstrip("?").lower() for s in listed}
        out += [f"section {h} is not one the class lists" for h in heads if h.lower() not in known]
    return out


def with_class(text, name):
    """The text with its class stated, and nothing else changed."""
    m = FRONT.match(text)
    if not m:
        return f"---\nclass: {name}\n---\n\n{text}"
    head = re.sub(r"^class:.*\n", "", m[1], flags=re.M)
    return f"---\nclass: {name}\n{head}{text[m.end(1):]}"


def tracked(root):
    out = subprocess.run(["git", "-C", str(root), "ls-files", "-z", "*.md"], capture_output=True, text=True, check=True).stdout
    return [p for p in out.split("\0") if p]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="command", required=True)
    c = sub.add_parser("check", help="what each classed document lacks, or has beyond a closed class")
    c.add_argument("paths", nargs="*")
    u = sub.add_parser("unclassed", help="the tracked Markdown files with no class")
    for p in (c, u):
        p.add_argument("--root", default=".", type=Path)
    s = sub.add_parser("set", help="write the class into each document's front matter")
    s.add_argument("name")
    s.add_argument("paths", nargs="+")
    a = ap.parse_args()
    table = classes()

    if a.command == "set":
        if a.name not in table:
            sys.exit(f"no class {a.name} in docs/document-classes.csv")
        for p in a.paths:
            if any(rx.search(p) for rx, _ in BY_NAME):
                sys.exit(f"{p}: its name already gives its class")
            f = Path(p)
            f.write_bytes(with_class(f.read_bytes().decode("utf-8"), a.name).encode("utf-8"))
        return
    texts = {p: (a.root / p).read_text(encoding="utf-8") for p in getattr(a, "paths", None) or tracked(a.root) if (a.root / p).is_file()}
    if a.command == "unclassed":
        print(*[p for p, t in texts.items() if not class_of(p, read(t)[0])], sep="\n")
        return
    found = [f"{p}: {line}" for p, t in texts.items() for line in compare(p, t, table)]
    classed = sum(bool(class_of(p, read(t)[0])) for p, t in texts.items())
    print(*found, f"{classed} of {len(texts)} documents have a class; {len(found)} differences", sep="\n")
    sys.exit(bool(found))


if __name__ == "__main__":
    main()
