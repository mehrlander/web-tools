"""A script's guide: what a session needs to know to run it, kept beside it in
<its name>-guide.csv and printed for --help. The skill card reads the same file.

    script_guide.answer(__file__)      first in a script's main; exits where it answers

    x.py --help             what the script does, and its commands
    x.py <command> --help   that command alone

A script with no commands has every row under *.

Columns: command (* for the whole script), name, required, text. A name is an
argument, with `required` yes or no, or one of does, run, prints, changes and
refuses, with `required` blank.
node/test/script-guides.test.mjs holds each guide to the arguments its script takes.
"""
import csv
import os
import sys

LABELS = {"run": "Run it", "prints": "Prints", "changes": "Changes", "refuses": "Refuses"}


def read(script):
    with open(os.path.splitext(os.path.abspath(script))[0] + "-guide.csv", encoding="utf-8", newline="") as fh:
        return list(csv.DictReader(fh))


def text(script, command="*"):
    rows, name = read(script), os.path.basename(script)
    mine = [r for r in rows if r["command"] == command]
    does = {r["command"]: r["text"] for r in rows if r["name"] == "does" and not r["required"]}
    out = [f"{name} {command}".removesuffix(" *") + ": " + does[command]]
    listed = lambda title, pairs: ["", title, *(f"  {a:<{max(len(x) for x, _ in pairs)}}  {b}" for a, b in pairs)] if pairs else []
    out += listed("Arguments, * required", [(r["name"] + " *" * (r["required"] == "yes"), r["text"]) for r in mine if r["required"]])
    for r in mine:
        if r["name"] in LABELS and not r["required"]:
            out += ["", f"{LABELS[r['name']]}: {r['text']}"]
    if command == "*":
        if others := [(c, t) for c, t in does.items() if c != "*"]:
            out += [*listed("Commands", others), "", f"For one command: {name} <command> --help"]
    return "\n".join(out)


def answer(script, argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if not {"-h", "--help"} & set(argv):
        return
    try:
        known = {r["command"] for r in read(script)}
        words = next((a for a in argv if a in known), "*")
        if words == "*" and known != {"*"} and argv[0] not in ("-h", "--help") and not argv[0].startswith("-"):
            return  # a command the guide does not cover answers for itself
        print(text(script, words))
    except (OSError, KeyError):
        return
    sys.exit(0)
