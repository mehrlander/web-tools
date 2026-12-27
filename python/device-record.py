#!/usr/bin/env python3
"""What the reader's own browsers met: slow openings and what they waited on, and failures.

    python3 python/device-record.py                  # the last 7 days that have a file
    python3 python/device-record.py --days 30 --top 25
    python3 python/device-record.py --store <dir>    # another copy of logs/load-timing

Reads the files the app writes once a day per browser (lib/kits/traffic-log.js,
fileTiming) from logs/load-timing/<day>/<browser>.json, in a web-tools-private
checkout beside this one. It asks no network, so pull that checkout first.

A file with `v` 1, from before the browser kept these, holds counts and averages alone. Its
worst paint and view are listed among the openings, with no word of what they
waited on, and it says nothing about failures.
"""
import argparse
import datetime
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
STORE = HERE.parent / 'web-tools-private' / 'logs' / 'load-timing'
VISITS = {'first': 'first visit', 'again': 'a later visit', 'refresh': 'after a refresh'}


def read(store, days):
    """The files of the last `days` days that have one, each with its day and browser."""
    out, broken = [], []
    for day in sorted(p for p in store.iterdir() if re.fullmatch(r'\d{4}-\d\d-\d\d', p.name))[-days:]:
        for path in sorted(day.glob('*.json')):
            try:
                doc = json.loads(path.read_text(encoding='utf-8'))
                doc['who'] = ' '.join(filter(None, [doc.get('browserNote') or doc.get('browser') or doc.get('device'), path.stem]))
                doc['day'] = day.name
                out.append(doc)
            except (ValueError, TypeError, OSError) as e:
                broken.append(f'{day.name}/{path.name}: {e}')
    return out, broken


def many(n, noun):
    return f'{n:,} {noun}' + ('' if n == 1 else 's')


def secs(ms):
    return f'{ms / 1000:.1f} s' if isinstance(ms, (int, float)) else str(ms)


def when(doc, t):
    """A moment in the browser's own local time."""
    at = datetime.datetime.fromtimestamp(t / 1000 - doc.get('offset', 0) * 60, datetime.timezone.utc)
    return at.strftime('%Y-%m-%d %H:%M')


def size(n):
    return f'{n / 1048576:.1f} MB' if isinstance(n, (int, float)) and n >= 1048576 else f'{n / 1024:.0f} KB' if isinstance(n, (int, float)) else ''


def openings(doc):
    """(ms, when, what, what it waited on) for each slow opening in one file."""
    for x in doc.get('loads', []):
        lib, on = x.get('library') or {}, x.get('on')
        waits = ', '.join(f'{k} {secs(v)}' for k, v in x['waits'].items())
        came = {'network': 'from the network', 'cache': "from the browser's cache", 'checked': 'a kept copy, checked'}.get(lib.get('from'), 'network or cache not known')
        yield (x['ms'], when(doc, x['t']), f"page load, {x['page']} ({x.get('view', '')}), {VISITS.get(x.get('visit'), '')}",
               [f"longest: {x['longest']} {secs(x['waits'][x['longest']])}" + (f", with {on['file']} under way {secs(on['ms'])}" if on else ''),
                waits, 'library: ' + ', '.join(filter(None, [came, size(lib.get('bytes')), many(lib['files'], 'file') if lib.get('files') else '']))])
    for x in doc.get('openings', []):
        reads = x.get('reads')
        yield (x['ms'], when(doc, x['t']), f"{x['view']}{'' if x.get('outcome') == 'content' else ', ' + str(x.get('outcome'))}, {VISITS.get(x.get('visit'), '')}",
               [f"{many(reads, 'read')} under way for {secs(x['readMs'])} of it" if reads else 'no read under way'])
    if doc.get('v', 1) < 2:
        for name, s in doc.get('paint', {}).items():
            yield s['max'], doc['day'], {'lcp': 'largest paint', 'fcp': 'first paint'}.get(name, name) + f", worst of {s['n']}", ['not recorded']
        for kind, views in doc.get('views', {}).items():
            for view, sides in views.items():
                for side, s in sides.items():
                    yield s['max'], doc['day'], f"{view} {kind}, {'page load' if side == 'cold' else 'opened in the page'}, worst of {s['n']}", ['not recorded']


def failures(docs):
    """Each different failure once, as lib/gh-boot.js folds them, over every day and browser."""
    out = {}
    for doc in docs:
        for f in doc.get('failures', []):
            key = (f['where'], f['why'], re.sub(r'\d+', '#', f['message']))
            x = out.setdefault(key, {**f, 'count': 0, 'days': set(), 'who': set(), 'in': set(), 'on': {}, 'last': ''})
            x['count'] += f['count']
            x['days'].add(doc['day'])
            x['who'].add(doc['who'])
            x['in'].update(f.get('views', []))
            x['last'] = max(x['last'], when(doc, f['last']))
            for k, n in f.get('visits', {}).items():
                x['on'][k] = x['on'].get(k, 0) + n
    return sorted(out.values(), key=lambda x: (-len(x['days']), -len(x['who']), -x['count'], x['why']))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--days', type=int, default=7)
    ap.add_argument('--top', type=int, default=15, help='how many openings, and how many failures, to list')
    ap.add_argument('--store', type=Path, default=STORE)
    a = ap.parse_args()
    if not a.store.is_dir():
        sys.exit(f'No {a.store}: a web-tools-private checkout is read from beside this one, or name the folder with --store.')
    docs, broken = read(a.store, a.days)
    for b in broken:
        print('Not read: ' + b, file=sys.stderr)
    if not docs:
        sys.exit(f'No files under {a.store}.')
    old = sum(d.get('v', 1) < 2 for d in docs)
    print(f"{docs[0]['day']} to {docs[-1]['day']}: {many(len(docs), 'file')} from {many(len({d['who'] for d in docs}), 'browser')}"
          + (f'; {old} in the earlier format, with no failures and no waits' if old else ''))

    slow = sorted(((*o, d['who']) for d in docs for o in openings(d)), key=lambda o: -o[0])
    print(f'\nSLOWEST OPENINGS, {min(a.top, len(slow))} of {len(slow)} listed in the files')
    for ms, at, what, waited, who in slow[:a.top]:
        print(f'\n{secs(ms):>7}  {what}\n         {at}  {who}')
        for line in waited:
            print('         ' + line)

    met, left = failures(docs), sum(d.get('leftOut', 0) for d in docs)
    print(f'\n\nFAILURES, {min(a.top, len(met))} of {len(met)} different ones'
          + (f'; {left} more times one was met past the number a day lists' if left else ''))
    for x in met[:a.top]:
        print(f"\n{many(len(x['days']), 'day')}, {many(len(x['who']), 'browser')}, {many(x['count'], 'time')}: {x['why'] or x['where']}")
        print(f"         {x['message']}")
        print('         ' + '; '.join(filter(None, [
            f"where: {x['where']}", x.get('job') and f"job: {x['job']}", x['in'] and 'view: ' + ', '.join(sorted(x['in'])),
            ', '.join(f'{VISITS.get(k, k)} {n}' for k, n in x['on'].items()), f"last {x['last']}"])))


if __name__ == '__main__':
    main()
