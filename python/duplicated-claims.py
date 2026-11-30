#!/usr/bin/env python3
"""Advisory scan: near-duplicated prose across the repo's markdown.

The one-owner-per-claim principle (a claim lives in one document; others
link) fails quietly: the same paragraph gets restated across
README layers and the copies age at different rates. This detector is
mechanical, advisory, and never blocking, in the idiom of dead-links.py
and unclaimed-code.py: run it, read the pairs, assign an owner or
shrug. It reports candidates, not findings.

Ported 2026-08-16 from mehrlander/home's tools/duplicated-claims.py
(born there from PR #295's two hand-fixed duplicate rounds), promoted to the
hub because the hub's own doc pairs (APP.md against its page's
commentary, CONVENTIONS.md against its restatements) were being overlap-
checked by hand in docs/text-content.md. Home still runs its copy; when it
next drifts, the fix is to pull this one.

Method: strip fences, frontmatter, and tables; shingle the remaining prose
into overlapping 10-word windows; report file pairs sharing at least
SHARED_MIN shingles, with one sample per pair. Expect false positives
(boilerplate phrasing, quoted text, a contract quoting its own rule).

Exclusions lean on the repo's own registries rather than a hand list where
they can: any file .gitattributes holds `edit=write-once` is out (a record
may legitimately restate what superseded it), as are generated projections and
the plugin's vendored copies of the conventions (byte-identical by a hook,
gated elsewhere, and they would drown the report).

Each pair is also asked whether its shared text STATES A RULE, which is the
duplication worth reviewing first: two files repeating a description can only
go stale, while two files stating a rule can be obeyed differently and both
are binding while they disagree.

The same pass builds a weighted graph and, until 2026-08-31, printed the top
20 edges and dropped it. `--emit` writes the whole thing to docs/themes.csv,
which the Map view's Themes tab reads: clusters of that graph are themes, and
which clusters exist is a function of the weight threshold, so the payload
carries every edge and the reader carries the dial.

Usage:
  python3 python/duplicated-claims.py [PATH]        # default: whole repo
  python3 python/duplicated-claims.py --emit P      # write the graph to P
  python3 python/duplicated-claims.py --emit P --check   # bytes, do not write
  npm run claims-scan
  npm run themes-graph
"""

import argparse
import csv
import io
import json
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

SHINGLE = 10        # words per window
SHARED_MIN = 3      # shared windows before a pair is reported

# .claude/ is harness configuration, task and inquiry files quote the docs they
# scope, and archive/ preserves retired projects whose exports contain copies of their
# own docs by construction (restatement there is the record, not the rot).
# outside/ holds pinned copies of skills other people wrote
# (docs/upstream-skills.csv), so its prose is not the estate's to deduplicate.
# plugins/h/ is generated from docs/house-policies.md, one copy per command.
# research/ keeps what an inquiry tried or gathered (docs/CONSTELLATION.md,
# "Projects and research"): prompts rendered from one template and model files
# written to one method repeat each other by design, as archive/ does.
EXCLUDE_PREFIXES = (
    ".claude/", "tracker/tasks/", "tracker/inquiries/", "archive/", "outside/",
    "plugins/h/", "research/",
)
# Generated projections inherit their sources' text by construction.
EXCLUDE_PATHS = {
    "docs/README.md", "pages/README.md", "tracker/board.md",
}
TOP = 20            # report at most this many pairs
QUOTED = 3          # runs carried per edge in the emitted graph;
                    # `quoted` is docs/text-fields.csv's name for
                    # verbatim source text carried into a row

FENCE = re.compile(r"^(```|~~~)")
TABLE_OR_HR = re.compile(r"^\s*[|\-=+*_ ]+\s*$|^\s*\|")
WORD = re.compile(r"[a-z0-9']+")


def vendored_paths(root: Path) -> set:
    """The plugin's copies of the traveling docs, skills/default/<name>, read
    from VENDORED in node/build/vendor-docs.mjs: the list the copy step and its
    byte check (derived-artifacts.test.mjs) run from, so this cannot drift from
    it. A copy held byte for byte would head every report. The folder is not
    excluded whole, since its SKILL.md is authored."""
    try:
        src = (root / "node" / "build" / "vendor-docs.mjs").read_text(encoding="utf-8")
    except OSError:
        return set()
    m = re.search(r"export const VENDORED = \[([^\]]*)\]", src)
    return {"skills/default/" + n for n in re.findall(r"'([^']+)'", m.group(1))} if m else set()


def record_paths(root: Path) -> set:
    """Records: tracked files whose `edit` attribute is `write-once`, preserved
    moments allowed to restate. Read through `git check-attr`, so the exclusion
    is the set skills/hooks/check-edit-policy.py holds commits to; outside a
    git checkout it excludes nothing."""
    try:
        git = lambda *a, **kw: subprocess.run(["git", "-C", str(root), *a],
                                              capture_output=True, check=True, **kw).stdout
        out = git("check-attr", "--stdin", "-z", "edit", input=git("ls-files", "-z"))
    except (OSError, subprocess.CalledProcessError):
        return set()
    f = out.decode("utf-8").split("\0")
    return {f[i] for i in range(0, len(f) - 2, 3) if f[i + 2] == "write-once"}


def prose(text: str) -> str:
    out, fence, front = [], False, False
    for i, line in enumerate(text.split("\n")):
        if i == 0 and line.strip() == "---":
            front = True
            continue
        if front:
            if line.strip() == "---":
                front = False
            continue
        if FENCE.match(line):
            fence = not fence
            continue
        if fence or TABLE_OR_HR.match(line):
            continue
        out.append(line)
    return " ".join(out)


def runs(shingles):
    """Overlapping windows chained into maximal contiguous stretches.

    Consecutive windows cut from one repeated sentence share nine of ten words,
    so the raw list shows that sentence once per window with the frame slid
    along it. A run is the sentence, which is the unit worth reading and worth
    counting as one repetition.
    """
    words = {s: s.split() for s in shingles}
    nxt, heads = {}, set(shingles)
    for a, wa in words.items():
        tail = " ".join(wa[1:])
        for b, wb in words.items():
            if a != b and tail == " ".join(wb[:-1]):
                nxt[a] = b
                heads.discard(b)
                break
    out, seen = [], set()
    for head in sorted(heads) or sorted(shingles):
        if head in seen:
            continue
        cur, acc = head, words[head][:]
        seen.add(cur)
        while cur in nxt and nxt[cur] not in seen:
            cur = nxt[cur]
            seen.add(cur)
            acc.append(words[cur][-1])
        out.append(" ".join(acc))
    return sorted(out, key=lambda r: -len(r.split()))


# A shared passage that STATES A RULE is the duplication worth reviewing first.
# Two files repeating a description can only go out of date; two files stating a
# rule can be obeyed differently, and both are binding while they disagree. The
# markers are the words a rule is written with, not a topic list, so this stays
# a property of the text rather than a judgment about the subject.
RULE = re.compile(
    r"\b(?:must|never|always|should|shall|cannot|can't|do not|don't|doesn't|"
    r"required|forbidden|prefer|avoid|instead of|rather than|only)\b")


def states_a_rule(quoted):
    return any(RULE.search(q) for q in quoted)


def payload(files, hits):
    """The graph as committed data."""
    edges = []
    for n, (a, b), shs in hits:
        quoted = runs(shs)[:QUOTED]
        edges.append({"a": a, "b": b, "w": n, "quoted": quoted,
                      "rule": states_a_rule(quoted)})
    nodes = sorted({x for e in edges for x in (e["a"], e["b"])})
    return {"shingle": SHINGLE, "floor": SHARED_MIN, "scanned": len(files),
            "nodes": nodes, "edges": edges}


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("scope", nargs="?", default=".", help="path to scan (default: the repo)")
    ap.add_argument("--emit", metavar="PATH", help="write the weighted graph as CSV")
    ap.add_argument("--check", action="store_true",
                    help="with --emit, compare bytes and exit 1 when stale")
    args = ap.parse_args(argv[1:])

    root = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"],
                               capture_output=True, text=True).stdout.strip())
    scope = args.scope
    files = [f for f in subprocess.run(["git", "ls-files", "-z", "--", scope],
                                       capture_output=True, text=True, cwd=root
                                       ).stdout.split("\0") if f]
    records = record_paths(root) | vendored_paths(root)
    files = [f for f in files if f.endswith(".md")
             and not any(f.startswith(p) for p in EXCLUDE_PREFIXES)
             and f not in EXCLUDE_PATHS
             and f not in records]

    index = defaultdict(set)          # shingle -> {file}
    for f in files:
        try:
            words = WORD.findall(prose((root / f).read_text(encoding="utf-8")).lower())
        except (UnicodeDecodeError, OSError):
            continue
        for i in range(len(words) - SHINGLE + 1):
            index[" ".join(words[i:i + SHINGLE])].add(f)

    pairs = defaultdict(list)
    for sh, fs in index.items():
        fs = sorted(fs)
        for a in range(len(fs)):
            for b in range(a + 1, len(fs)):
                pairs[(fs[a], fs[b])].append(sh)

    hits = sorted(((len(v), k, v) for k, v in pairs.items() if len(v) >= SHARED_MIN),
                  reverse=True)

    if args.emit:
        # A fixed column order and row order: the artifact has to be byte-stable
        # or the commit hook writes churn and derived-artifacts.test.mjs cannot
        # hold it to its source. The quoted cell is a list, joined with ";" and
        # escaped the way lib/kits/csv.js Csv.join/Csv.list expect.
        p = payload(files, hits)
        esc = lambda xs: ";".join(x.replace("\\", "\\\\").replace(";", "\\;") for x in xs)
        buf = io.StringIO()
        w = csv.writer(buf, lineterminator="\n")
        w.writerow(["a", "b", "w", "rule", "quoted", "shingle", "scanned"])
        for e in p["edges"]:
            w.writerow([e["a"], e["b"], e["w"], "true" if e["rule"] else "",
                        esc(e["quoted"]), p["shingle"], p["scanned"]])
        # Compare and write bytes: text I/O translates LF to CRLF on Windows,
        # then hides the difference again when --check reads the artifact.
        data = buf.getvalue().encode("utf-8")
        out = Path(args.emit)
        if args.check:
            if not out.exists() or out.read_bytes() != data:
                print(f"{args.emit} is stale; run: npm run themes-graph", file=sys.stderr)
                return 1
            return 0
        out.write_bytes(data)
        print(f"themes-graph: {len(payload(files, hits)['nodes'])} nodes, "
              f"{len(hits)} edges -> {args.emit}")
        return 0

    print(f"duplicated-claims scan: {len(files)} files scanned "
          f"({len(records)} records and vendored copies excluded), "
          f"{len(hits)} pair(s) at >= {SHARED_MIN} shared {SHINGLE}-word windows "
          f"(advisory; expect false positives; top {TOP} shown)")
    for n, (a, b), shs in hits[:TOP]:
        print(f"\n  {n:3} shared  {a}\n             {b}")
        print(f'             e.g. "...{shs[0][:90]}..."')
    if not hits:
        print("  none found in scope")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
