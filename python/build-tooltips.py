#!/usr/bin/env python3
"""Write docs/tooltips.csv: every tooltip written in lib/, app/, pages/ and userscripts/.

    python3 python/build-tooltips.py           # write the table
    python3 python/build-tooltips.py --check   # exit 1 if the committed table is behind

Modelled on budget-drs's data/design/catalog/tools/build-tooltips.py, with its
columns unchanged: placement, file, line, mechanism, form, text, expression,
words, source.

The rule `tooltips` in docs/commit-rules.csv runs it on main only: refresh-derived.yml
writes the table after each push, since its line numbers move in most commits
that touch lib/. A branch's own copy is not compared with the code.

Scope: every tracked .html, .js and .mjs file under lib/, app/, pages/ and
userscripts/, less vendored code and the outputs docs/commit-rules.csv declares
(generated catalogs and builds). A file a rule both reads and writes, such as
pages/toss-render.html, stays in.

A row is one of these, found across the whole file so an attribute may span lines:

    data-title-tip="..."        :data-title-tip="..."        "title-tip"
    data-title-tip-lead="..."                                "title-tip-lead"
    el.dataset.titleTip = ...   setAttribute('data-title-tip', ...)
    title="..."   :title="..."   el.title = ...              "title"
    data-tip="..."                                           "data-tip"
    { tip: ..., titleTip: ..., tooltip: ... }                "tip-prop": a property
        a view later hands to one of the above; the row does not check that it does
    PanelTip.wire(el, ...)                                   "panel-tip": the panel's
        content is markup, so the row records the element and holds no text

`form` is `literal` (fixed words), `template` (fixed words around a value filled
in at runtime), or `expression` (a computed value: text read from data or code,
or a count or state with no written words). `words` counts a literal's words.
`placement` is the file's folder and stem plus a slug of the words or the
expression; it changes when the words change. `source` is blank: no data cell
is yet listed as a tooltip's source (budget-drs's DATA_CELLS).
"""
import csv
import io
import re
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "tooltips.csv"
RULES = ROOT / "docs" / "commit-rules.csv"
DIRS = ["lib", "app", "pages", "userscripts"]
COLUMNS = ["placement", "file", "line", "mechanism", "form", "text", "expression", "words", "source"]

# An attribute in markup, whether in an .html file or a string of a .js one.
ATTR = re.compile(r"""(?<![\w.:-])(?P<bind>:|x-bind:)?(?P<name>data-title-tip-lead|data-title-tip|data-tip|title)="""
                  r"""(?:"(?P<dq>[^"]*)"|'(?P<sq>[^']*)')""")
# A property of an object literal that carries a tip's words.
PROP = re.compile(r"""(?<![\w.$-])(?P<name>tip|titleTip|tooltip)\s*:\s*""")
# An assignment from script, to an element (a name that reads as one) and not to document.title.
ASSIGN = re.compile(r"""(?<![\w$.])(?P<lhs>(?:this\.)?\$?[\w$.]+?)\.(?P<name>dataset\.titleTip|title)\s*=(?!=)\s*"""
                    r"""|setAttribute\(\s*['"](?P<sname>title|data-title-tip)['"]\s*,\s*""")
ELEMENT = re.compile(r"(?:^|\.)(?:el|node|btn|button|a|b|e|target|link|chip|span|div|icon|cell|anchor|\$el|\w+El|\w+Btn|\$refs\.\w+)$")
WIRE = re.compile(r"""PanelTip\.wire\(\s*(?P<el>[^,)]+)""")
# title= on these names the element and shows nothing on hover.
NOT_A_TOOLTIP = re.compile(r"<(iframe|title|svg|link|meta|abbr-none)\b[^>]*$")
MECH = {"data-title-tip": "title-tip", "data-title-tip-lead": "title-tip-lead", "data-tip": "data-tip",
        "title": "title", "dataset.titleTip": "title-tip", "titleTip": "tip-prop", "tip": "tip-prop",
        "tooltip": "tip-prop"}

QUOTED = re.compile(r"""^\s*(['"`])((?:(?!\1)[^\\]|\\.)*)\1\s*$""", re.S)
STRINGS = re.compile(r"""(['"`])((?:(?!\1)[^\\]|\\.)*?)\1""", re.S)
CONCAT = re.compile(r"""['"]\s*\+|\+\s*['"]""")


def tracked():
    out = subprocess.run(["git", "-C", str(ROOT), "ls-files", "-z", "--", *DIRS],
                         capture_output=True, text=True, check=True).stdout.split("\0")
    generated = set()
    with open(RULES, encoding="utf-8", newline="") as fh:
        for r in csv.DictReader(fh):
            srcs = {s.strip() for s in r["sources"].split(";")}
            generated.update(o.strip() for o in r["outputs"].split(";") if o.strip() and o.strip() not in srcs)
    return [f for f in out if f.endswith((".html", ".js", ".mjs")) and f not in generated
            and not any(p in f.split("/") for p in ("vendor", "node_modules"))]


def js_value(src, i, cap=800):
    """The JS expression starting at src[i]: up to a top-level , ; ) ] } or the cap."""
    depth, j, n = 0, i, min(len(src), i + cap)
    while j < n:
        c = src[j]
        if c in "'\"`":
            k = j + 1
            while k < n and src[k] != c:
                k += 2 if src[k] == "\\" else 1
            j = k + 1
            continue
        if c in "([{":
            depth += 1
        elif c in ")]}":
            if depth == 0:
                break
            depth -= 1
        elif c in ",;" and depth == 0:
            break
        elif c == "\n" and depth == 0 and not re.search(r"[?:+|&(]\s*$", src[i:j]) \
                and not re.match(r"\s*[?:+|&.]", src[j + 1:j + 40]):
            break
        j += 1
    return src[i:j]


def js_comments(src, start=0, end=None):
    """Spans of // and /* */ comments in JS, skipping strings, templates and regex literals."""
    end, spans, i, stack = len(src) if end is None else end, [], start, []   # stack: brace depths inside ${}
    prev = ""                                    # last significant character, to tell a regex from a division
    while i < end:
        c = src[i]
        if stack and stack[-1] == -1:            # inside a template literal's text
            if c == "\\":
                i += 2
                continue
            if c == "`":
                stack.pop()
                prev = "`"
            elif src.startswith("${", i):
                stack.append(0)
                i += 2
                continue
            i += 1
            continue
        if src.startswith("//", i):
            j = src.find("\n", i)
            j = end if j < 0 else j
            spans.append((i, j))
            i = j
            continue
        if src.startswith("/*", i):
            j = src.find("*/", i + 2)
            j = end if j < 0 else j + 2
            spans.append((i, j))
            i = j
            continue
        if c in "'\"":
            j = i + 1
            while j < end and src[j] != c and src[j] != "\n":
                j += 2 if src[j] == "\\" else 1
            i, prev = j + 1, c
            continue
        if c == "`":
            stack.append(-1)
            i += 1
            continue
        if c == "/" and (prev == "" or prev in "(,=:[!&|?{};+-*%<>~^" or re.search(r"\b(return|typeof|case)\s*$", src[max(0, i - 8):i])):
            j, cls = i + 1, False
            while j < end and src[j] != "\n":
                if src[j] == "\\":
                    j += 2
                    continue
                if src[j] == "[":
                    cls = True
                elif src[j] == "]":
                    cls = False
                elif src[j] == "/" and not cls:
                    break
                j += 1
            i, prev = j + 1, "/"
            continue
        if stack:
            if c == "{":
                stack[-1] += 1
            elif c == "}":
                if stack[-1] == 0:
                    stack.pop()          # back into the template's text
                    i += 1
                    continue
                stack[-1] -= 1
        if not c.isspace():
            prev = c if not (c.isalnum() or c in "_$") else "a"
        i += 1
    return spans


def comments(src, js):
    """Spans of comments, where a match is prose about a tip and not a tip."""
    spans = [m.span() for m in re.finditer(r"<!--.*?-->", src, re.S)]
    if js:
        spans += js_comments(src)
    else:
        for m in re.finditer(r"<script\b(?![^>]*\bsrc=)[^>]*>(.*?)</script>", src, re.S | re.I):
            spans += js_comments(src, m.start(1), m.end(1))
    return spans


def flat(s):
    return re.sub(r"\s+", " ", s).strip()


def argument(before):
    """Whether a string that follows `before` is a call's argument or an index, not shown text."""
    b = before.rstrip()
    return b.endswith((",", "[")) or bool(re.search(r"[\w$\])]\s*\($", b))


def skeleton(expr):
    """The fixed words of a template, with each runtime slot shown as {…}."""
    if re.search(r"\?(?![.?])", expr):     # a conditional, not ?. or ??
        return ""
    parts = [m.group(2) for m in STRINGS.finditer(expr) if not argument(expr[:m.start()])]
    if not any(parts):
        return ""
    words = "{…}".join(re.sub(r"\$\{[^}]*\}", "{…}", p) for p in parts if p)
    if not expr.strip().startswith(("'", '"', "`")):
        words = "{…}" + words
    if not expr.strip().endswith(("'", '"', "`")):
        words += "{…}"
    return flat(words)


def classify(how, v):
    """(form, text, expression). A template whose fixed part holds no word is an expression."""
    form, text, expr = _classify(how, v)
    if form == "template" and not re.search(r"[A-Za-z]{2}", text.replace("{…}", "")):
        return "expression", "", flat(expr)
    return form, flat(re.sub(r"\\(['\"`])", r"\1", text)), flat(expr)


def _classify(how, v):
    v = v.strip()
    if how == "attr":
        if "${" in v:
            return "template", re.sub(r"\$\{[^}]*\}", "{…}", v), v
        if CONCAT.search(v):        # the attribute sits in a JS string: its text is outside the quotes
            text = re.sub(r"""(['"])\s*\+.*?\+\s*\1""", "{…}", v)
            text = re.sub(r"""^.*?\+\s*['"]""", "{…}", re.sub(r"""['"]\s*\+.*$""", "{…}", text))
            return "template", text, v
        return "literal", v, ""
    m = QUOTED.match(v)
    if m and "${" not in m.group(2):
        return "literal", m.group(2), ""
    if m and m.group(1) == "`":
        return "template", re.sub(r"\$\{[^}]*\}", "{…}", m.group(2)), v
    if STRINGS.search(v):
        return "template", skeleton(v), v
    return "expression", "", v


def slug(s):
    s = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    return s[:48].rstrip("-") or "tip"


def scan(path):
    src = (ROOT / path).read_text(encoding="utf-8", errors="replace")
    starts = [0] + [m.end() for m in re.finditer("\n", src)]

    def line(pos):
        lo, hi = 0, len(starts) - 1
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if starts[mid] <= pos:
                lo = mid
            else:
                hi = mid - 1
        return lo + 1

    noted = comments(src, path.endswith((".js", ".mjs")))
    rows, taken = [], list(noted)
    script = path.endswith((".js", ".mjs"))

    def add(pos, end, mech, how, v):
        if any(a <= pos < b for a, b in taken):
            return
        if script and how != "js":
            v = v.replace("\\\\", "\\")     # one level of the enclosing string's escapes
        taken.append((pos, end))
        form, text, expr = classify(how, v)
        rows.append((pos, line(pos), mech, form, text, expr))

    for m in ATTR.finditer(src):
        name = m.group("name")
        if name == "title" and NOT_A_TOOLTIP.search(src[max(0, m.start() - 300):m.start()]):
            continue
        v = m.group("dq") if m.group("dq") is not None else m.group("sq")
        add(m.start(), m.end(), MECH[name], "bound" if m.group("bind") else "attr", v)
    for m in ASSIGN.finditer(src):
        name = m.group("name") or m.group("sname")
        if m.group("name") == "title" and not ELEMENT.search(m.group("lhs")):
            continue
        v = js_value(src, m.end())
        add(m.start(), m.end() + len(v), MECH[name], "js", v)
    for m in PROP.finditer(src):
        if not script and not re.search(r"<script\b(?![^>]*\bsrc=)", src[:m.start()]):
            continue
        v = js_value(src, m.end())
        add(m.start(), m.end() + len(v), MECH[m.group("name")], "js", v)
    for m in WIRE.finditer(src):
        if any(a <= m.start() < b for a, b in noted):
            continue
        call = src[m.start():src.find(")", m.end()) + 200]
        if re.search(r"stale\s*:\s*['\"]geometry", call.split(";")[0]):
            continue        # wire() serving a title-tip, not a panel
        rows.append((m.start(), line(m.start()), "panel-tip", "expression", "", flat(m.group("el"))))
    rows.sort()
    return [r[1:] for r in rows]


def build():
    out, seen = [], defaultdict(int)
    for path in tracked():
        p = Path(path)
        stem = f"{p.parent.name}/{p.stem}"
        for ln, mech, form, text, expr in scan(path):
            base = f"{stem}/{slug(text or expr)}"
            seen[base] += 1
            out.append({"placement": base if seen[base] == 1 else f"{base}-{seen[base]}",
                        "file": path, "line": ln, "mechanism": mech, "form": form,
                        "text": text, "expression": expr,
                        "words": len(text.split()) if form == "literal" else "", "source": ""})
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=COLUMNS, lineterminator="\n")
    w.writeheader()
    w.writerows(out)
    return out, buf.getvalue()


def main():
    rows, text = build()
    rel = OUT.relative_to(ROOT)
    if "--check" in sys.argv[1:]:
        current = OUT.read_text(encoding="utf-8") if OUT.exists() else ""
        if current != text:
            print(f"build-tooltips: {rel} is behind the code; run python3 python/build-tooltips.py",
                  file=sys.stderr)
            sys.exit(1)
        return
    OUT.write_text(text, encoding="utf-8")
    forms = Counter(r["form"] for r in rows)
    print(f"build-tooltips: {len(rows)} rows in {len({r['file'] for r in rows})} files -> {rel}: "
          + ", ".join(f"{k} {v}" for k, v in sorted(forms.items())))


if __name__ == "__main__":
    main()
