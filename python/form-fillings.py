#!/usr/bin/env python3
"""The form fillings: every saved JSON file that a form page opens, listed under that page.

    python3 python/form-fillings.py                 # read the checkouts, print counts per page
    python3 python/form-fillings.py --write         # and write <private>/state/form-fillings.json
    python3 python/form-fillings.py --repo home=/elsewhere/home --write

A filling registers itself: it is a tracked .json file whose format id has a row in
docs/formats.csv naming the page that opens it, by `opens` or by `route`
(docs/routes-routes.csv). A new form joins when its format gets that row. The FAB
sidebar's Other examples section (lib/kits/fab-guide.js) reads the list.

The id is looked for under every key a format may write it in, not only the row's id_key:
half the stored inspection/1 files write `kind` where the row says `schema`. An idea board
writes no id and is known by its fields, as in lib/kits/format-id.js.

Left out: session records and caches, test fixtures and built files (SKIP), and formats
opened by pages/toss-render.html itself, which is a viewer for any data.

`added` is the date in the file's path, else the one the file gives, else the one the last
index gave, else the day this script first saw it. A repository with no checkout, and a
tracked file the checkout does not hold, keep the last index's rows; both are counted.
"""
import argparse, collections, csv, datetime, json, os, re, subprocess
from urllib.parse import quote

OWNER = 'mehrlander'
HUB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_REL = 'state/form-fillings.json'
REPOS = ['web-tools', 'web-tools-private', 'home', 'budget-drs']
SKIP = ('sessions/', 'state/', 'logs/', 'looks/', 'shortcuts/log/', 'node/test/', 'dist/')
KEYS = ('profile', 'schema', 'kind', 'format', 'envelope')
BY_NAME = ('id', 'at')          # pages that take a record's name, as format-id.js has it
DAY = re.compile(r'(?<!\d)(20\d\d-[01]\d-[0-3]\d)(?!\d)')


def table(rel):
    with open(os.path.join(HUB, rel), encoding='utf-8', newline='') as f:
        return list(csv.DictReader(f))


def openers():
    """format id -> (page, the mark and parameter its address goes after)"""
    routes = {r['key']: r['path'] for r in table('docs/routes-routes.csv')}
    out = {}
    for r in table('docs/formats.csv'):
        m = re.fullmatch(r'(pages/[\w./-]+\.html)([#?])([a-z][\w-]*)', r['opens'] or '')
        page = routes.get(r['route'])
        if m: out[r['id']] = m.groups()
        elif page and page != 'pages/toss-render.html': out[r['id']] = (page, '?', 'src')
    return out


def format_of(doc, known):
    if not isinstance(doc, dict): return None
    for where in (doc.get('manifest'), doc):
        for key in KEYS if isinstance(where, dict) else ():
            v = where.get(key)
            if isinstance(v, dict): v = f"{v.get('name')}/{v.get('version')}"
            if isinstance(v, str) and v in known: return v
    if isinstance(doc.get('ideas'), list) and isinstance(doc.get('selection'), dict): return 'idea-board'
    return None


def words(v):
    return ' '.join(v.split()) if isinstance(v, str) else ''


def title_of(doc, path):
    man = doc.get('manifest') if isinstance(doc.get('manifest'), dict) else {}
    got = next((t for t in (words(d.get(k)) for d in (doc, man) for k in ('title', 'name', 'question', 'subject')) if t), '')
    return got[:160] or os.path.basename(path)[:-5]


def day_of(doc, path):
    made = doc.get('made')
    given = [doc.get(k) for k in ('created', 'date', 'generated', 'at')] + ([made.get('read'), made.get('at')] if isinstance(made, dict) else [made])
    for text in [path, *given]:
        m = DAY.search(text) if isinstance(text, str) else None
        if m: return m.group(1)
    return ''


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--repo', action='append', default=[], metavar='NAME=PATH')
    ap.add_argument('--write', action='store_true')
    ap.add_argument('--out', help='write here in place of the private checkout')
    ap.add_argument('--today', default=datetime.date.today().isoformat(), help=argparse.SUPPRESS)
    a = ap.parse_args()
    roots = {r: os.path.join(os.path.dirname(HUB), r) for r in REPOS} | {'web-tools': HUB} | dict(x.split('=', 1) for x in a.repo)
    out = a.out or os.path.join(roots['web-tools-private'], OUT_REL)
    try:
        with open(out, encoding='utf-8') as f: last = json.load(f)['pages']
    except FileNotFoundError: last = {}
    before = {(e['repo'], e['path']): (page, e) for page, rows in last.items() for e in rows}
    known, pages = openers(), collections.defaultdict(list)
    absent, unread = [], 0

    for name, root in roots.items():
        repo = f'{OWNER}/{name}'
        if not os.path.isdir(root):
            absent.append(repo)
            for (r, _), (page, e) in before.items():
                if r == repo: pages[page].append(e)
            continue
        listed = subprocess.run(['git', '-C', root, 'ls-files', '-z', '--', '*.json'], check=True, capture_output=True).stdout.decode('utf-8')
        for path in filter(None, listed.split('\0')):
            if path.startswith(SKIP): continue
            old = before.get((repo, path))
            try:
                with open(os.path.join(root, path), encoding='utf-8-sig') as f: doc = json.load(f)
            except FileNotFoundError:                       # outside a sparse checkout
                unread += 1
                if old: pages[old[0]].append(old[1])
                continue
            except ValueError: continue                     # not JSON, so no page opens it
            fmt = format_of(doc, known)
            if not fmt: continue
            page, mark, param = known[fmt]
            at = os.path.basename(path)[:-5] if param in BY_NAME else f'{repo}:{path}'
            pages[page].append({'repo': repo, 'path': path, 'format': fmt, 'title': title_of(doc, path),
                                'added': day_of(doc, path) or (old[1]['added'] if old else a.today),
                                'open': f'{page}{mark}{param}={quote(at, safe="/:@")}'})
    for rows in pages.values():
        rows.sort(key=lambda e: (e['repo'], e['path']))
        rows.sort(key=lambda e: e['added'], reverse=True)
    if a.write or a.out:
        # One filling a line, so a commit's diff is the fillings that changed.
        body = ',\n'.join(f'  {json.dumps(p)}: [\n' + ',\n'.join('   ' + json.dumps(e, ensure_ascii=False) for e in pages[p]) + '\n  ]' for p in sorted(pages))
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, 'w', encoding='utf-8', newline='\n') as f:
            f.write('{\n "schema": "form-fillings/1",\n "pages": {\n' + body + '\n }\n}\n')
    for p in sorted(pages, key=lambda p: -len(pages[p])): print(f'{len(pages[p]):5}  {p}')
    print(f'{sum(map(len, pages.values()))} fillings; no checkout: {", ".join(absent) or "none"}; tracked files not in a checkout: {unread}')


if __name__ == '__main__':
    main()
