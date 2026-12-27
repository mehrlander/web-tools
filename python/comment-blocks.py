#!/usr/bin/env python3
"""Every comment block and docstring in a repository's code, as one payload.

The Map's Docs > Comments tab reads it to look up the comments that name a
document or mention a topic. Blocks are found by python/embedded-prose.py's
lexers: one HTML comment, one `/* */`, a run of consecutive `//` or `#` lines,
or a docstring. That script counts a docstring from twelve words; one of any
length is a block here.

Each block gets a kind:

    header     a Python module docstring, or the first comment of a file
               that only a wrapper line, a doctype or `'use strict'` precedes
    docstring  a Python function or class docstring
    comment    every other block

and the documents it names: each `.md` path, and each `.csv` under `docs/`,
resolved against the tracked tree (as written, beside the file, then by a
basename only one tracked file has). A name that resolves nowhere is kept
apart as `gone`.

The payload holds the code files sorted by path, and each file's blocks in
line order as [kind, text, refs, gone], a text of several lines as a list:

    {"files": [
    ["lib/kits/look.js", [
    ["header", [
    "look markers: ...",
    "..."
    ], ["docs/..."], []],

    ["comment", "...", [], []]
    ]],
    ...
    ]}

Each line of a comment is a line here and a blank line parts two blocks, so a
diff shows the lines that changed. No line number is kept: one would move for
every block below an edit, and no reader needs one, since kits/comment-view.js
finds the blocks in the file itself.

Generated files and the paths content.csv marks supplied or mechanical are
left out, as embedded-prose.py leaves them out.

Usage:
    python3 python/comment-blocks.py [ROOT] [--skip PREFIX ...] [--emit PATH]

    --skip    a path prefix to leave out (repeatable)
    --emit    write the payload to PATH instead of stdout
"""
import argparse
import ast
import hashlib
import importlib.util
import inspect
import json
import os
import posixpath
import re
import subprocess
import sys
from urllib.parse import urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("embedded_prose", os.path.join(HERE, "embedded-prose.py"))
ep = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ep)

DOC_REF = re.compile(r"(?<![\w/.@:-])((?:\.{1,2}/)*[\w@.-]+(?:/[\w@.-]+)*\.md|docs/(?:[\w.-]+/)*[\w.-]+\.csv)\b")
SHEBANG = re.compile(r"^(!|-\*-|(vim?|coding)[:=])")
PRELUDE = re.compile(
    r"""^\s*(#!.*|['"]use strict['"];?|<!doctype[^>]*>|</?(html|head|body)\b[^>]*>|<meta\b[^>]*>"""
    r"""|\(\s*(async\s*)?(function\b.*|\(\)\s*=>)\s*\{|\{)\s*$""",
    re.I,
)


def clean(body, docstring=False):
    """The block's words as written, without its delimiters or common indent."""
    if docstring:
        return inspect.cleandoc(body)
    lines = body.split("\n")
    if len(lines) > 1 and all(not l.strip() or l.lstrip().startswith("*") for l in lines[1:]):
        lines = [lines[0]] + [re.sub(r"^\s*\*( ?)", "", l) for l in lines[1:]]
    text = "\n".join(l.rstrip() for l in lines).strip("\n")
    return inspect.cleandoc(text)


def py_kinds(src):
    """Line numbers of the module docstring and of each def or class docstring."""
    try:
        tree = ast.parse(src)
    except (SyntaxError, ValueError):
        return None, set()
    module = None
    body = tree.body
    if body and isinstance(body[0], ast.Expr) and isinstance(getattr(body[0], "value", None), ast.Constant) \
            and isinstance(body[0].value.value, str):
        module = body[0].lineno
    defs = set()
    for n in ast.walk(tree):
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and n.body:
            first = n.body[0]
            if isinstance(first, ast.Expr) and isinstance(getattr(first, "value", None), ast.Constant) \
                    and isinstance(first.value.value, str):
                defs.add(first.lineno)
    return module, defs


def blocks_of(rel, src):
    """[(line, kind, text)] for one file, in line order."""
    lines = src.split("\n")
    found = sorted((b for b in ep.comment_blocks(rel, src) if not (b[0] <= 2 and SHEBANG.match(b[1].strip()))),
                   key=lambda b: b[0])
    out = []
    if rel.endswith(".py"):
        module, defs = py_kinds(src)
        found = [b for b in found if _from_hash(lines, b) or b[0] == module or b[0] in defs]
        found = sorted(found + _short_docstrings(src, {b[0] for b in found}, defs | {module}), key=lambda b: b[0])
        for i, (line, body, _n) in enumerate(found):
            quoted = not _from_hash(lines, (line, body, _n))
            if quoted:
                if line == module:
                    kind = "header"
                elif line in defs:
                    kind = "docstring"
                else:
                    continue  # a long string literal is content, not commentary
            else:
                kind = "header" if module is None and i == 0 and _only_prelude(lines, line) else "comment"
            out.append((line, kind, clean(body, docstring=quoted)))
        return out
    body_at = next((k for k, l in enumerate(lines, 1) if "<body" in l.lower()), 0) if rel.endswith(".html") else 0
    for i, (line, body, _n) in enumerate(found):
        first = i == 0 and (_only_prelude(lines, line) or (body_at and line < body_at))
        out.append((line, "header" if first else "comment", clean(body)))
    return out


def _short_docstrings(src, have, at):
    """The docstrings embedded-prose.py leaves out as too short to be prose, which are docstrings here."""
    out = []
    for a, z, kind in ep.py_spans(src):
        line = src.count("\n", 0, a) + 1
        if kind == "string" and line in at and line not in have and src[a:a + 3] in ep.TRIPLES and src[a + 3:z - 3].strip():
            out.append((line, src[a + 3:z - 3], 0))
    return out


def _from_hash(lines, block):
    """True when a block is a `#` run rather than a triple-quoted string."""
    line, body = block[0], block[1]
    first = body.split("\n")[0]
    return 0 < line <= len(lines) and ("#" + first) in lines[line - 1]


def _only_prelude(lines, line):
    """True when nothing but blank lines and wrapper lines sit above `line`."""
    return all(not l.strip() or PRELUDE.match(l) for l in lines[: line - 1])


def resolver(tracked, own=""):
    by_base = {}
    for p in tracked:
        if p.endswith(".md") or (p.startswith("docs/") and p.endswith(".csv")):
            by_base.setdefault(posixpath.basename(p), []).append(p)
    known = set(tracked)

    def resolve(rel, name):
        """(path, None) when found, (None, name) when nothing has it, (None, None) when several might."""
        name = name.rstrip(".")
        if own and name.startswith(own + "/"):
            name = name[len(own) + 1:]
        bare = "/" not in name
        hits = by_base.get(posixpath.basename(name), [])
        if name in known and not (bare and len(hits) > 1):
            return name, None
        d = posixpath.dirname(rel)
        while d:
            near = posixpath.normpath(posixpath.join(d, name))
            if near in known:
                return near, None
            d = posixpath.dirname(d)
        if not bare:
            return (name, None) if name in known else (None, name)
        if len(hits) == 1:
            return hits[0], None
        in_docs = [h for h in hits if h.startswith("docs/")]
        if len(in_docs) == 1:
            return in_docs[0], None
        return (None, None) if hits else (None, name)

    return resolve


def repository_name(root):
    """Use the origin's project name even when a working folder has another name."""
    try:
        remote = subprocess.run(["git", "-C", root, "remote", "get-url", "origin"],
                                capture_output=True, text=True, timeout=20)
        name = posixpath.basename(urlsplit(remote.stdout.strip()).path.rstrip("/")).removesuffix(".git")
        if remote.returncode == 0 and re.fullmatch(r"[\w.-]+", name):
            return name
    except (OSError, ValueError, subprocess.TimeoutExpired):
        pass
    return os.path.basename(os.path.abspath(root))


def _cache_path(root):
    """A per-checkout cache under .git, which a commit never carries."""
    try:
        out = subprocess.run(["git", "-C", root, "rev-parse", "--git-path", "web-tools-cache/comment-blocks.json"],
                             capture_output=True, text=True, timeout=20)
        rel = out.stdout.strip()
        return os.path.join(root, rel) if out.returncode == 0 and rel else None
    except (OSError, subprocess.TimeoutExpired):
        return None


def _code_version():
    """The lexers' own source: a change to either script empties the cache."""
    h = hashlib.sha1()
    for name in ("comment-blocks.py", "embedded-prose.py"):
        with open(os.path.join(HERE, name), "rb") as fh:
            h.update(fh.read())
    return h.hexdigest()


def _load_cache(path, version):
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        return data["files"] if data.get("version") == version else {}
    except (OSError, ValueError, KeyError, TypeError):
        return {}


def _save_cache(path, version, files):
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = f"{path}.{os.getpid()}.tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump({"version": version, "files": files}, fh, ensure_ascii=False, separators=(",", ":"))
        os.replace(tmp, path)
    except OSError:
        pass


def build(root, skips):
    every = _all_tracked(root)
    tracked = [f for f in every if f.endswith(ep.EXTS)]
    resolve = resolver(every, repository_name(root))
    reg = ep.content_registry(root)
    # Lexing is most of the cost, and a file's blocks depend on its path and
    # bytes alone, so they are kept by content hash between runs.
    cache_at = _cache_path(root)
    version = _code_version()
    cached = _load_cache(cache_at, version) if cache_at else {}
    kept = {}
    files = []
    for rel in sorted(tracked):
        if any(rel.startswith(s) for s in skips) or rel.split("/")[0] in ep.SKIP_DIRS:
            continue
        try:
            with open(os.path.join(root, rel), encoding="utf-8", errors="replace") as fh:
                src = fh.read()
        except OSError:
            continue
        if ep.is_generated(src) or ep.declared_mode(reg, rel) in ("supplied", "mechanical"):
            continue
        digest = hashlib.sha1(src.encode("utf-8", "surrogatepass")).hexdigest()
        hit = cached.get(rel)
        blocks = hit[1] if hit and hit[0] == digest else [list(b) for b in blocks_of(rel, src)]
        kept[rel] = [digest, blocks]
        rows = []
        for _line, kind, text in blocks:
            refs, gone = [], []
            # Every reference ends in .md or .csv; most blocks name neither.
            names = DOC_REF.finditer(text) if ".md" in text or ".csv" in text else ()
            for name in dict.fromkeys(m.group(1) for m in names):
                hit, miss = resolve(rel, name)
                if hit and hit not in refs:
                    refs.append(hit)
                elif miss and miss not in gone:
                    gone.append(miss)
            rows.append([kind, text, refs, gone])
        if rows:
            files.append([rel, rows])
    if cache_at and kept != cached:
        _save_cache(cache_at, version, kept)
    return files


def _all_tracked(root):
    r = subprocess.run(["git", "-C", root, "ls-files", "-z"], capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(f"comment-blocks: git could not list {root}: {r.stderr.strip()}")
    out = r.stdout
    return [f for f in out.split("\0") if f]


def render(files):
    def dump(value):
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))

    def block(row):
        kind, text, *rest = row
        if "\n" not in text:
            return dump(row)
        held = ",\n".join(map(dump, text.split("\n")))
        return "[" + dump(kind) + ",[\n" + held + "\n]," + ",".join(map(dump, rest)) + "]"
    body = ",\n".join("[" + dump(rel) + ",[\n" + ",\n\n".join(map(block, rows)) + "\n]]" for rel, rows in files)
    return '{"files":[\n' + body + "\n]}\n"


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("root", nargs="?", default=".")
    ap.add_argument("--skip", action="append", default=[])
    ap.add_argument("--emit")
    a = ap.parse_args(argv)
    root, skips, emit = a.root, a.skip, a.emit
    files = build(root, skips)
    if not files:
        raise SystemExit(f"comment-blocks: no comment found under {root}, so nothing is written")
    text = render(files)
    if not emit:
        sys.stdout.write(text)
        return 0
    path = os.path.join(root, emit)
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp = f"{path}.{os.getpid()}.tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(text)
    os.replace(tmp, path)
    held = json.loads(text)["files"]
    print(f"comment-blocks: {sum(len(f[1]) for f in held)} blocks in {len(held)} files -> {emit}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
