#!/usr/bin/env python3
"""Look up candidate names: what each already means, where it is used, since when.

    python3 skills/naming/check-names.py "session pipeline" digest
        [--repo DIR ...] [--web-tools DIR] [--invocations FILE]
        [--hits N] [--since-when] [--json]

For each candidate it reports:

  Glossary     its rows in docs/glossary/terms.csv (as a term, or as another
               term's variant) and senses.csv, a retired sense with what
               replaced it.
  Invocations  the words the owner uses as requests (lists/invocations.json in
               web-tools-private): an entry with that text, or one whose
               patterns match the candidate.
  Taken        a skill, agent, registry, page or app route with that name.
  Files        in each repository, how many tracked files use it, less dist/
               and node_modules/. --hits N quotes a line from N of them.
  First use    with --since-when, the oldest commit that added it, for each
               repository that uses it. It reads history, so it is slow. In a
               shallow clone the oldest commit at hand is not the first use,
               and the report says so. A partial clone's history is not read.

A candidate is matched as whole words in any case. The words of a longer one
may be joined by a space, a hyphen or an underscore. A plural is another
candidate. The script reports what it finds and ranks nothing.

Repositories default to the web-tools checkout and those beside it. The
glossary is read from that checkout: the one this file is in, else one at or
above the working folder. A source that is not found is named, never skipped
in silence. No network, no writes.
"""
import argparse
import csv
import json
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

LEFT_OUT = [":(exclude,glob)dist/**", ":(exclude,glob)**/node_modules/**"]
GLOSSARY = Path("docs/glossary")
# Reading history in a partial clone makes git download each file version it
# lacks. With no protocol allowed, git fails there instead.
OFFLINE = {**os.environ, "GIT_ALLOW_PROTOCOL": "none"}


# ── finding the checkouts ───────────────────────────────────────────────────

def layouts(folder, name):
    """Where a checkout of `name` may sit under a workspace folder."""
    return [folder / name / "main", folder / f"{name}-main", folder / name]


def find_web_tools():
    here, cwd = Path(__file__).resolve(), Path.cwd()
    beside = [p for d in [cwd, *cwd.parents] for p in layouts(d, "web-tools")]
    return next((p for p in [*here.parents, cwd, *cwd.parents, *beside] if (p / GLOSSARY / "terms.csv").is_file()), None)


def workspace(web_tools):
    """The folder that holds the repositories."""
    return web_tools.parent.parent if web_tools.name == "main" or web_tools.parent.name == "worktrees" else web_tools.parent


def is_checkout(p):
    return (p / ".git").exists()


def beside(web_tools):
    found = [web_tools]
    for d in sorted(p for p in workspace(web_tools).iterdir() if p.is_dir()):
        root = next((p for p in (d / "main", d) if is_checkout(p)), None)
        # A second checkout of web-tools would count each of its files twice.
        if root and root != web_tools and label(root) != label(web_tools):
            found.append(root)
    return found


def label(root):
    url = git(root, "remote", "get-url", "origin").strip()
    return re.sub(r"\.git$", "", url.rstrip("/").rsplit("/", 1)[-1]) or root.name


def git(root, *args):
    r = subprocess.run(["git", "-C", str(root), *args], capture_output=True, env=OFFLINE)
    if r.returncode not in (0, 1) and args[0] not in ("remote", "config"):
        raise SystemExit(f"git {args[0]} failed in {root}: {r.stderr.decode('utf-8', 'replace').strip()}")
    return r.stdout.decode("utf-8", "replace")


# ── what a candidate is ─────────────────────────────────────────────────────

def words(name):
    return [w for w in re.split(r"[\s_-]+", name.strip().lower()) if w]


def key(name):
    return "-".join(words(name))


def pattern(name):
    """A POSIX extended expression, for git's grep and its history search."""
    body = "[ _-]+".join(re.sub(r"([][\\.*+?(){}|^$])", r"\\\1", w) for w in words(name))
    return f"(^|[^[:alnum:]]){body}($|[^[:alnum:]])"


# ── the lookups ─────────────────────────────────────────────────────────────

def rows(path):
    with open(path, encoding="utf-8", newline="") as fh:
        return list(csv.DictReader(fh))


def glossary(name, terms, senses):
    k = key(name)
    parents = [t["term"] for t in terms if key(t["term"]) != k and k in {key(v) for v in t["variants"].split(";")}]
    found = [s for s in senses if key(s["term"]) in {k, *map(key, parents)}]
    out = [{"variant_of": p} for p in parents]
    out += [{c: s[c] for c in ("term", "domain", "gloss", "home", "status", "replaced_by")} for s in found]
    if not out and any(key(t["term"]) == k for t in terms):
        out = [{"term": name, "domain": "", "gloss": "", "home": "", "status": "listed, no sense", "replaced_by": ""}]
    return out


def invocations(name, items):
    out = []
    for it in items:
        text = it.get("text") or ""
        exact = (it.get("case") or ("exact" if re.fullmatch(r"[A-Z][A-Z0-9]+", text) else "any")) == "exact"
        if key(text) == key(name):
            out.append({"text": text, "how": "same word"})
        elif any(re.search(p, name, 0 if exact else re.I) for p in it.get("match") or []):
            out.append({"text": text, "how": "its pattern matches"})
    return out


NAMED = [("registry", "docs/registries.csv", ("id",)), ("page", "pages/pages.csv", ("label", "title")),
         ("app route", "docs/app-routes.csv", ("key", "label"))]


def named(web_tools):
    """[(kind, name)] of what is already named."""
    out = [("skill", p.parent.name) for p in web_tools.glob("skills/*/SKILL.md")]
    out += [("agent", p.stem) for p in web_tools.glob("skills/agents/*.md")]
    for kind, rel, cols in NAMED:
        for r in rows(web_tools / rel):
            out += [(kind, r[c]) for c in dict.fromkeys(cols) if r[c]]
    return out


def uses(root, name, hits):
    out = git(root, "grep", "-I", "-i", "-l", "-z", "-E", pattern(name), "--", ".", *LEFT_OUT)
    files = [f for f in out.split("\0") if f]
    quotes = []
    for f in files[:hits]:
        line = git(root, "grep", "-I", "-i", "-n", "-h", "-m1", "-E", pattern(name), "--", f":(literal){f}").rstrip("\n")
        n, _, text = line.partition(":")
        at = re.search(pattern(name).replace("[:alnum:]", "A-Za-z0-9"), text, re.I)
        start = max(0, (at.start() if at else 0) - 60)
        quotes.append({"file": f, "line": int(n), "text": " ".join(text[start:start + 160].split())})
    return {"files": len(files), "quotes": quotes}


def is_set(root, pattern):
    return any(not v.endswith(" false") for v in git(root, "config", "--get-regexp", pattern).splitlines())


def first_use(root, name):
    if is_set(root, r"^remote\..*\.(promisor|partialclonefilter)$"):
        return {"unread": "partial clone: its history is not all here, so it was not read"}
    out = git(root, "log", "--format=%h%x09%cs%x09%s", "-i", "--pickaxe-regex", f"-S{pattern(name)}", "--", ".", *LEFT_OUT)
    lines = out.splitlines()
    if not lines:
        return None
    commit, day, subject = lines[-1].split("\t", 2)
    # A shallow clone's first commit appears to add every file it holds.
    parents = git(root, "rev-list", "--parents", "-1", commit).split()[1:]
    shallow = git(root, "rev-parse", "--is-shallow-repository").strip() == "true"
    if shallow and not parents:
        return {"unread": f"in use before {day}, where this shallow clone's history begins"}
    return {"commit": commit, "date": day, "subject": subject, "shallow": shallow}


# ── the report ──────────────────────────────────────────────────────────────

def cell(text):
    return " ".join(str(text).split()).replace("|", "\\|") or "none"


def sense(s):
    if "variant_of" in s:
        return f"a variant of `{s['variant_of']}`"
    if not s["domain"]:
        return s["status"]
    state = "" if s["status"] == "current" else f" ({s['status']}{', now ' + s['replaced_by'] if s['replaced_by'] else ''})"
    return f"{s['domain']}{state}: {s['gloss']}"


def render(report):
    out = ["| Candidate | Glossary | Invocations | Taken | Files |", "| --- | --- | --- | --- | --- |"]
    for c in report["candidates"]:
        out.append("| " + " | ".join([
            f"**{cell(c['name'])}**",
            cell("; ".join(sense(s) for s in c["glossary"])),
            cell("; ".join(f"{i['text']} ({i['how']})" for i in c["invocations"])) if report["invocations"] else "not read",
            cell("; ".join(f"{k} `{n}`" for k, n in c["taken"])),
            cell(", ".join(f"{r} {u['files']}" for r, u in c["repos"].items() if u["files"])),
        ]) + " |")
    if report["since_when"]:
        out += ["", "| Candidate | Repository | Oldest commit that added it | |", "| --- | --- | --- | --- |"]
        for c in report["candidates"]:
            for r, u in c["repos"].items():
                f = u.get("first_use")
                if f and "unread" in f:
                    out.append(f"| **{cell(c['name'])}** | {r} | not found | {f['unread']} |")
                elif f:
                    out.append(f"| **{cell(c['name'])}** | {r} | {f['date']} `{f['commit']}` {cell(f['subject'])} | "
                               + ("shallow clone: an earlier use may exist" if f["shallow"] else "") + " |")
    quoted = [(c["name"], r, q) for c in report["candidates"] for r, u in c["repos"].items() for q in u["quotes"]]
    if quoted:
        out.append("")
        out += [f"- **{n}**, {r} `{q['file']}:{q['line']}`: {q['text']}" for n, r, q in quoted]
    out += ["", f"Read: the glossary in {report['web_tools']}; "
            + (report["invocations"] or "no Invocations list (web-tools-private's lists/invocations.json was not found)")
            + "; files in " + ", ".join(r + (" (part of it checked out)" if r in report["sparse"] else "") for r in report["repos"]) + "."]
    return "\n".join(out) + "\n"


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("names", nargs="+", metavar="NAME")
    ap.add_argument("--repo", action="append", type=Path, help="a checkout to count uses in, in place of the default set")
    ap.add_argument("--web-tools", type=Path)
    ap.add_argument("--invocations", type=Path)
    ap.add_argument("--hits", type=int, default=0)
    ap.add_argument("--since-when", action="store_true")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    names = [n for n in dict.fromkeys(a.names) if words(n)]
    if len(names) < len(set(a.names)):
        ap.error("a candidate needs at least one letter or digit")
    wt = (a.web_tools or find_web_tools() or ap.error("no web-tools checkout found; name one with --web-tools")).resolve()
    repos = [p.resolve() for p in a.repo] if a.repo else beside(wt)
    for p in repos:
        if not is_checkout(p):
            ap.error(f"{p} is not a git checkout")
    inv = a.invocations or next((p / "lists/invocations.json" for p in layouts(workspace(wt), "web-tools-private")
                                 if (p / "lists/invocations.json").is_file()), None)
    items = json.loads(inv.read_text(encoding="utf-8"))["items"] if inv else []
    terms, senses, taken = rows(wt / GLOSSARY / "terms.csv"), rows(wt / GLOSSARY / "senses.csv"), named(wt)
    labels = {p: label(p) for p in repos}

    def one(name, root):
        u = uses(root, name, a.hits)
        if a.since_when and u["files"]:
            u["first_use"] = first_use(root, name)
        return u

    with ThreadPoolExecutor(4) as pool:
        jobs = {(n, p): pool.submit(one, n, p) for n in names for p in repos}
        report = {
            "web_tools": str(wt), "invocations": str(inv) if inv else "", "repos": list(labels.values()),
            "sparse": [labels[p] for p in repos if is_set(p, r"^core\.sparsecheckout$")],
            "since_when": a.since_when,
            "candidates": [{
                "name": n, "glossary": glossary(n, terms, senses), "invocations": invocations(n, items),
                "taken": sorted({(k, v) for k, v in taken if key(v) == key(n)}),
                "repos": {labels[p]: jobs[n, p].result() for p in repos},
            } for n in names]}
    sys.stdout.write(json.dumps(report, indent=1, ensure_ascii=False) + "\n" if a.json else render(report))


if __name__ == "__main__":
    main()
