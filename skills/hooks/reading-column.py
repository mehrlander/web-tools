#!/usr/bin/env python3
"""Tailwind classes that narrow text to a reading column (html-style rule 3).

`max-w-3xl` on a paragraph caps it at 768px whatever the window is doing, so a
sentence wider than the cap breaks mid-phrase beside a full-width page.

It ships with the plugin because the class is a model default and arrives in
every repo the same way: the hook that refuses it (reading-column-guard.sh,
beside this file) runs from any project root. `npm run reading-column` runs the
same file.

Three findings, all mechanical:

  reading column   max-w-prose | max-w-2xl | max-w-3xl | max-w-4xl,
                   or `container` with `mx-auto`
  uncapped prose   a `prose` class run with no `!max-w-none`, which is the same
                   cap at 65ch under a different name
  arbitrary cap    max-w-[64ch] or max-w-[920px], the same cap written as a
                   value instead of a name

A `ch` cap is flagged whatever the number, since the unit measures characters.
An absolute cap is flagged only inside the band the named sizes cover, 2xl
(42rem) up to but not including 5xl (64rem): under it is a component, at or
above it a page shell.

Two ways out. `modal-box` in the same class run is daisyUI component sizing, not
a reading measure. A `reading-column-ok` comment on the line, or on the line
above, is the explicit opt-out.

`!max-w-none` undoes `prose` and is never flagged. It needs its exclamation mark:
Typography sets `.prose{max-width:65ch}` outside Tailwind's layers, and an
unlayered rule beats every layered one, so a plain `max-w-none` looks right and
does nothing.

Advisory by default; `--check` makes it a gate. A folder that was named and is
not there, or holds nothing to read, exits 2: nothing was checked.
"""

import argparse
import os
import re
import sys

# The sizes rule 3 names. Held to the skill's text by
# node/test/reading-column.test.mjs.
COLUMN_SIZES = ['prose', '2xl', '3xl', '4xl']

COLUMN = re.compile(r'\bmax-w-(?:' + '|'.join(COLUMN_SIZES) + r')\b')
# A name in a condition's arm follows a quote mark: :class="open ? 'prose' : ''".
EDGE = r"""[\s'"`]"""
PROSE = re.compile(rf'(?:^|{EDGE})prose(?:{EDGE}|$|-)')
OPT_OUT = 'reading-column-ok'

# The same cap written as a value. Only absolute units: a percentage or a
# viewport unit scales with the page and is not a fixed measure, and calc()/
# min() are a layout doing arithmetic rather than a cap on text.
ARBITRARY = re.compile(r'\bmax-w-\[(\d+(?:\.\d+)?)(px|rem|em|ch)\]')
PX_PER = {'px': 1.0, 'rem': 16.0, 'em': 16.0, 'ch': 8.0}
BAND_MIN, BAND_MAX = 672.0, 1024.0      # 2xl and 5xl, in px at a 16px root

# Only a class attribute counts, never a bare quoted string and never the line.
# Both classes of finding name themselves in ordinary prose: `max-w-3xl` appears
# in code comments explaining why a cap was removed, and `prose` is an English
# word, which cost 161 false positives out of 234 on the first run of this
# scanner. The forms are `class="..."`, Alpine `:class="..."` (whose ternary
# arms come along inside the outer quotes), and a JS `{ class: '...' }` or
# `{ innerClass: '...' }`.
CLASS_ATTR = re.compile(
    r'''(?::|\b)class(?:Name)?\s*[=:]\s*(["'`])(.*?)\1'''
    r'''|\b[A-Za-z]+Class\s*:\s*(["'`])(.*?)\3''',
    re.IGNORECASE,
)

SKIP_DIRS = {'.git', 'node_modules', 'dist', 'archive', '.preview', 'thumbs'}
EXTENSIONS = {'.html', '.js', '.mjs'}

MESSAGE = (
    '{cls} narrows text to a reading column and is not allowed '
    '(html-style rule 3): the page\'s own layout sets the width. Note that a '
    'reading column is a common tell for explanatory prose (rule 2), and the '
    'fix is often to improve structural clarity so that the text can be removed.'
)

ARBITRARY_MESSAGE = (
    '{cls} is a reading column written as a value rather than a name '
    '(html-style rule 3), and a size list cannot see it: {why}. The page\'s '
    'own layout sets the width, so take the measure from a grid track or a '
    'flex basis instead of capping the element.'
)

ARBITRARY_CH = 'a `ch` cap measures characters, so it is a text measure whatever the number'
ARBITRARY_BAND = (
    'at {px:.0f}px it falls in the band the named sizes cover, 2xl (672px) up to '
    '5xl (1024px), where a cap is a reading column rather than a component or a '
    'page shell'
)

PROSE_MESSAGE = (
    'a `prose` class run with no `!max-w-none` keeps Tailwind\'s own 65ch '
    'reading column, which is rule 3 in a form no max-w-* grep finds. Add '
    '`!max-w-none`: the plain utility is layered and loses to typography\'s '
    'own unlayered `.prose{max-width:65ch}`, whatever the source order.'
)


def _class_runs(line):
    """Every class-attribute value on the line."""
    runs = []
    for m in CLASS_ATTR.finditer(line):
        # An empty `class=""` makes group 2 falsy but not None, so pick by
        # which branch matched rather than by truthiness.
        runs.append(m.group(2) if m.group(2) is not None else (m.group(4) or ''))
    return runs


def scan_text(text, path):
    """[(path, line_no, class, message)], in line order."""
    out = []
    lines = text.splitlines()
    for i, line in enumerate(lines, 1):
        # On the line, or on the line above, the way a lint disable reads. The
        # line above is not a convenience: markup built inside a JS template
        # literal cannot carry a `//` comment, and an HTML one would render
        # into the page. lib/alpineComponents/viewer.js is that case.
        # Every class attribute names `class`, in any case; most lines do not.
        if 'class' not in line.lower():
            continue
        if OPT_OUT in line or (i > 1 and OPT_OUT in lines[i - 2]):
            continue
        for run in _class_runs(line):
            if 'modal-box' in run:
                continue
            caps = [m.group(0) for m in COLUMN.finditer(run)]
            if {'container', 'mx-auto'} <= set(re.split(EDGE + '+', run)):
                caps.append('container mx-auto')
            for cls in caps:
                out.append((path, i, cls, MESSAGE.format(cls=cls)))
            if PROSE.search(run) and '!max-w-none' not in run:
                out.append((path, i, 'prose', PROSE_MESSAGE))
            for m in ARBITRARY.finditer(run):
                value, unit = float(m.group(1)), m.group(2)
                if unit == 'ch':
                    why = ARBITRARY_CH
                else:
                    px = value * PX_PER[unit]
                    if not (BAND_MIN <= px < BAND_MAX):
                        continue
                    why = ARBITRARY_BAND.format(px=px)
                out.append((path, i, m.group(0),
                            ARBITRARY_MESSAGE.format(cls=m.group(0), why=why)))
    return out


def walk(roots):
    for root in roots:
        if os.path.isfile(root):
            yield root
            continue
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
            for name in sorted(filenames):
                if os.path.splitext(name)[1] in EXTENSIONS:
                    yield os.path.join(dirpath, name)


def unread(name, roots, files):
    """Say that nothing was checked, where a named root is not there or gave no
    file to read; a repository without the default folders is no fault."""
    gone = [r for r in roots if not os.path.exists(r)]
    if gone or roots and not files:
        print(f"{name}: nothing was checked: " + (f"no {', '.join(gone)} here" if gone else f"no page in {', '.join(roots)}"),
              file=sys.stderr)
        return 2
    return 0


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('roots', nargs='*',
                    help='files or directories to scan (default: lib pages app)')
    ap.add_argument('--check', action='store_true',
                    help='exit 1 when anything is found, for a gate')
    ap.add_argument('--quiet', action='store_true',
                    help='print nothing; the exit code is the whole answer')
    args = ap.parse_args(argv[1:])
    roots = args.roots or ['lib', 'pages', 'app']

    found, files = [], 0
    for path in walk(roots):
        try:
            with open(path, encoding='utf-8', errors='replace') as fh:
                text = fh.read()
        except OSError:
            continue
        files += 1
        found.extend(scan_text(text, path))

    if stop := unread('reading-column', args.roots, files):
        return stop
    if args.quiet:
        return 1 if (found and args.check) else 0

    for path, line, cls, _ in sorted(found):
        print(f'{path}:{line}: {cls}')

    if not found:
        print(f'reading-column: none in {files} file(s); no text is narrowed to a reading column')
        return 0

    print(f'\nreading-column: {len(found)} in {len({f for f, _, _, _ in found})} file(s); html-style rule 3')
    return 1 if args.check else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
