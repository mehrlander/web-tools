#!/usr/bin/env python3
"""Gold set for the Themes tab's similar wording: hand-labelled passage pairs that score a cutoff.

python/doc-overlap.py nominates passage pairs by cosine. What it cannot say is
whether a nominated pair restates, merely shares a subject, or contradicts. This
builds the sample, blinds it, checks what the readers and skeptics return, and
scores cutoffs against their labels. The method is the portable gold-set skill;
the committed record is data/doc-overlap/gold-set/.

    sample    stratified, seeded draw of passage pairs -> run dir: sample.csv, batches
    check     validate a reader (or --skeptic) output file against its batch
    skeptic   prepare a skeptic batch from a checked reader file
    merge     join sample, readers and skeptics into gold.csv, and their text into passages.jsonl
    passages  rebuild passages.jsonl from the files at the commit the offsets are pinned to, or --check it
    score     figures block for the scorecard, from gold.csv

THE LABELS, which the reader prompt quotes from here and nowhere else:

    same       Both passages make the same claim or give the same instruction,
               copied or reworded; either could stand in for the other without
               losing anything the other says.
    summary    One passage states a shorter or partial version of what the other
               says, and nothing in it contradicts the other.
    related    Same subject, but the passages make different claims or give
               different instructions, and they do not conflict.
    conflict   The passages address the same point and disagree: opposite
               instructions, reversed actors or roles, incompatible facts.
    unrelated  The likeness is vocabulary, formatting or boilerplate only; the
               passages are about different things.
    fragment   (permitted) A passage cannot be read on its own: a list stub, a
               heading remnant, a table row, a line whose meaning is elsewhere.

    reading      yes if someone reading one passage would be helped by seeing
                 the other beside it, else no.
    consolidate  yes if one passage could be replaced by a link to the other
                 without losing information; only for same or summary.

Unit: an unordered pair of passages, one row however many directions matched.
Strata: cosine band (0.05 wide from 0.75, last band 0.95+), whether the two
files share 3+ shingles in docs/themes.csv, and whether the shorter passage is
under 20 words. Seats by the square root of cell size, floor one.

THE RECORD is two files. gold.csv holds the labels, and for each passage its
file, its UTF-16 span and line, and the first 12 hex digits of the sha256 of its
text. passages.jsonl holds that text, one {"id", "text"} line per passage keyed
by the full sha256, the shape of home's projects/text/passages.jsonl: a content
id, in docs/locators.md's terms, which no later edit to a doc can break. The
span is pinned to the commit the labels were merged at, where it cut that text;
it records where the passage was cut and is not maintained against later edits.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import math
import random
import re
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GOLD = ROOT / 'data' / 'doc-overlap' / 'gold-set'
PASSAGES = GOLD / 'passages.jsonl'
MACHINE_CUT = 0.80          # the lens's default, the claim the skeptic weighs
RELATIONS = ['same', 'summary', 'related', 'conflict', 'unrelated', 'fragment']
RESTATES = {'same', 'summary'}
BATCH = 40


def cut(path, a, b, at=None, cache={}):
    """UTF-16 offsets into the file, as the lens slices it: the working tree's
    copy, or with `at` the copy in that commit, read with the same newline
    handling as read_text."""
    if (at, path) not in cache:
        text = (io.TextIOWrapper(io.BytesIO(subprocess.run(
                    ['git', '-C', str(ROOT), 'show', f'{at}:{path}'], capture_output=True, check=True).stdout),
                    encoding='utf-8').read()
                if at else (ROOT / path).read_text(encoding='utf-8'))
        cache[(at, path)] = text.encode('utf-16-le')
    return cache[(at, path)][2 * a:2 * b].decode('utf-16-le')


def sha(t):
    return hashlib.sha256(t.encode('utf-8')).hexdigest()


def load_passages():
    """{id: text} from passages.jsonl."""
    return {r['id']: r['text'] for r in load(PASSAGES)} if PASSAGES.exists() else {}


def write_passages(store, rows):
    """passages.jsonl, sorted by id, keeping only the passages a gold row names."""
    named = {u[f'{s}_hash'] for u in rows for s in 'ab'}
    with PASSAGES.open('w', encoding='utf-8', newline='\n') as f:
        for k in sorted(store):
            if k[:12] in named:
                f.write(json.dumps({'id': k, 'text': store[k]}, ensure_ascii=False) + '\n')


def around(path, a, b, n=500):
    """The surrounding text the skeptic gets and the reader did not."""
    return cut(path, max(0, a - n), a), cut(path, b, b + n)


def band(c):
    return min(4, int(round((c - 0.75) * 1000) // 50))


def sample(args):
    rows = list(csv.DictReader(open(ROOT / 'data/doc-overlap/matches.csv', encoding='utf-8')))
    lit = {tuple(sorted((r['a'], r['b']))) for r in csv.DictReader(open(ROOT / 'docs/themes.csv', encoding='utf-8'))}
    pairs = {}
    for r in rows:
        x = (r['source'], int(r['start']), int(r['end']), int(r['line']), int(r['words']))
        y = (r['target'], int(r['target_start']), int(r['target_end']), int(r['target_line']), None)
        a, b = sorted([x, y], key=lambda t: t[:3])
        key = (a[:3], b[:3])
        p = pairs.setdefault(key, dict(a=a, b=b, cosine=0.0, words={}))
        p['cosine'] = max(p['cosine'], float(r['cosine']))
        p['words'][x[:3]] = x[4]
    universe = []
    for (ka, kb), p in sorted(pairs.items()):
        words = [p['words'].get(k) or len(cut(*k).split()) for k in (ka, kb)]
        universe.append(dict(a_path=ka[0], a_start=ka[1], a_end=ka[2], a_line=p['a'][3],
                             b_path=kb[0], b_start=kb[1], b_end=kb[2], b_line=p['b'][3],
                             cosine=f"{p['cosine']:.3f}",
                             literal='yes' if tuple(sorted((ka[0], kb[0]))) in lit else 'no',
                             short='yes' if min(words) < 20 else 'no'))
    if args.long_only:
        # A second sample scores thresholds chosen on the first, over the
        # population the lens now shows by default: both passages 20+ words.
        universe = [u for u in universe if u['short'] == 'no']
    if (GOLD / 'gold.csv').exists():
        # Held out from every earlier sample, by file and passage hash, so a
        # pair whose label informed a choice cannot also score it.
        h = lambda t: sha(t)[:12]
        seen = {frozenset([(g['a_path'], g['a_hash']), (g['b_path'], g['b_hash'])])
                for g in csv.DictReader(open(GOLD / 'gold.csv', encoding='utf-8'))}
        before = len(universe)
        universe = [u for u in universe if frozenset([
            (u['a_path'], h(cut(u['a_path'], u['a_start'], u['a_end']))),
            (u['b_path'], h(cut(u['b_path'], u['b_start'], u['b_end'])))]) not in seen]
        print(f'held out {before - len(universe)} pairs already labelled')
    cells = defaultdict(list)
    for u in universe:
        cells[(band(float(u['cosine'])), u['literal'], u['short'])].append(u)
    rng = random.Random(args.seed)
    weight = {k: math.sqrt(len(v)) for k, v in cells.items()}
    total = sum(weight.values())
    chosen = []
    for k in sorted(cells):
        seats = min(len(cells[k]), max(1, round(args.n * weight[k] / total)))
        pick = rng.sample(cells[k], seats)
        for u in pick:
            u['stratum'] = f'b{k[0]}-lit{k[1]}-short{k[2]}'
            u['stratum_size'] = len(cells[k])
            u['stratum_seats'] = seats
        chosen += pick
    rng.shuffle(chosen)
    for i, u in enumerate(chosen):
        u['id'] = f'{args.prefix}{i:03d}'
        u['seed'] = args.seed
        u['audit'] = 'yes' if rng.random() < 0.1 else 'no'
    run = Path(args.run)
    run.mkdir(parents=True, exist_ok=True)
    cols = ['id', 'seed', 'stratum', 'stratum_size', 'stratum_seats', 'audit', 'cosine', 'literal', 'short',
            'a_path', 'a_start', 'a_end', 'a_line', 'b_path', 'b_start', 'b_end', 'b_line']
    with (run / 'sample.csv').open('w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=cols, lineterminator='\n')
        w.writeheader()
        w.writerows(chosen)
    # The batch file is the blinding: no cosine, no stratum, no shingle flag.
    for bi in range(0, len(chosen), BATCH):
        with (run / f'batch-{bi // BATCH}.jsonl').open('w', encoding='utf-8') as f:
            for u in chosen[bi:bi + BATCH]:
                f.write(json.dumps(dict(id=u['id'], a_path=u['a_path'], a_line=u['a_line'],
                                        a_text=cut(u['a_path'], u['a_start'], u['a_end']),
                                        b_path=u['b_path'], b_line=u['b_line'],
                                        b_text=cut(u['b_path'], u['b_start'], u['b_end'])),
                                   ensure_ascii=False) + '\n')
    print(f'universe {len(universe)} pairs in {len(cells)} cells; sampled {len(chosen)}; '
          f'{sum(u["audit"] == "yes" for u in chosen)} audit; batches {math.ceil(len(chosen) / BATCH)}')


def load(path):
    return [json.loads(l) for l in open(path, encoding='utf-8') if l.strip()]


def check(args):
    ids = [r['id'] for r in load(args.batch)]
    out, bad = load(args.output), []
    seen = Counter(r.get('id') for r in out)
    for i in ids:
        if seen[i] != 1:
            bad.append(f'{i}: appears {seen[i]} times')
    for r in out:
        i = r.get('id')
        if i not in ids:
            bad.append(f'{i}: not in the batch')
            continue
        if args.skeptic:
            if r.get('verdict') not in ('confirm', 'overturn'):
                bad.append(f'{i}: verdict must be confirm or overturn')
            if r.get('relation') not in RELATIONS:
                bad.append(f'{i}: relation must be one of {RELATIONS}')
            reader = next(x for x in load(args.batch) if x['id'] == i)['reader']['relation']
            if r.get('verdict') == 'confirm' and r.get('relation') != reader:
                bad.append(f'{i}: a confirm keeps the reader relation ({reader})')
            if r.get('verdict') == 'overturn' and r.get('relation') == reader:
                bad.append(f'{i}: an overturn changes the relation')
            if '"' not in (r.get('note') or ''):
                bad.append(f'{i}: note must quote the deciding words in double quotes')
        else:
            if r.get('relation') not in RELATIONS:
                bad.append(f'{i}: relation must be one of {RELATIONS}')
            if r.get('confidence') not in ('high', 'medium', 'low'):
                bad.append(f'{i}: confidence must be high, medium or low')
            if not (r.get('rationale') or '').strip():
                bad.append(f'{i}: rationale is empty')
        for k in ('reading', 'consolidate'):
            if r.get(k) not in ('yes', 'no'):
                bad.append(f'{i}: {k} must be yes or no')
        if r.get('consolidate') == 'yes' and r.get('relation') not in RESTATES:
            bad.append(f'{i}: consolidate is yes only for same or summary')
    print('OK' if not bad else '\n'.join(bad))
    sys.exit(1 if bad else 0)


def skeptic(args):
    run = Path(args.run)
    sample_rows = {u['id']: u for u in csv.DictReader(open(run / 'sample.csv', encoding='utf-8'))}
    batch = {r['id']: r for r in load(run / f'batch-{args.batch}.jsonl')}
    reader = {r['id']: r for r in load(run / f'reader-{args.batch}.jsonl')}
    # --rest sends every row the first pass did not, as `review`: used when
    # the audit share overturned enough agreements that reader-only labels
    # could not stand on their own.
    done = {r['id'] for r in load(run / f'skeptic-in-{args.batch}.jsonl')} if args.rest else set()
    out = []
    for i, r in reader.items():
        u = sample_rows[i]
        machine = float(u['cosine']) >= MACHINE_CUT
        says = r['relation'] in RESTATES
        why = ('disagree' if r['relation'] not in ('fragment', 'conflict') and says != machine else
               'conflict' if r['relation'] == 'conflict' else
               'fragment' if r['relation'] == 'fragment' else
               'audit' if u['audit'] == 'yes' else None)
        if args.rest:
            why = None if i in done else 'review'
        elif args.all:
            # Full review from the start: the first-pass reason where there
            # is one, `review` for the rest, in one batch per skeptic.
            why = why or 'review'
        if not why:
            continue
        b = batch[i]
        a_pre, a_post = around(u['a_path'], int(u['a_start']), int(u['a_end']))
        b_pre, b_post = around(u['b_path'], int(u['b_start']), int(u['b_end']))
        out.append(dict(id=i, sent=why, machine='restates' if machine else 'does not restate',
                        reader={k: r[k] for k in ('relation', 'reading', 'consolidate', 'rationale')},
                        a_path=b['a_path'], a_line=b['a_line'], a_text=b['a_text'], a_before=a_pre, a_after=a_post,
                        b_path=b['b_path'], b_line=b['b_line'], b_text=b['b_text'], b_before=b_pre, b_after=b_post))
    name = f'skeptic-in-r{args.batch}.jsonl' if args.rest else f'skeptic-in-{args.batch}.jsonl'
    with (run / name).open('w', encoding='utf-8') as f:
        for o in out:
            f.write(json.dumps(o, ensure_ascii=False) + '\n')
    print(f'batch {args.batch}: {len(out)} rows for the skeptic ({Counter(o["sent"] for o in out)})')


GOLD_COLS = ['id', 'seed', 'stratum', 'stratum_size', 'stratum_seats', 'audit', 'cosine', 'literal', 'short',
             'a_path', 'a_start', 'a_end', 'a_line', 'a_hash', 'b_path', 'b_start', 'b_end', 'b_line', 'b_hash',
             'reader_relation', 'reader_confidence', 'rationale', 'sent', 'verdict', 'note',
             'relation', 'reading', 'consolidate']


def merge(args):
    run = Path(args.run)
    rows = list(csv.DictReader(open(run / 'sample.csv', encoding='utf-8')))
    reader, skep = {}, {}
    for p in sorted(run.glob('reader-*.jsonl')):
        reader.update({r['id']: r for r in load(p)})
    for p in sorted(run.glob('skeptic-in-*.jsonl')):
        sent = {r['id']: r['sent'] for r in load(p)}
        outp = run / p.name.replace('skeptic-in-', 'skeptic-out-')
        for r in load(outp):
            skep[r['id']] = dict(r, sent=sent[r['id']])
    # The text each reader was given. The offsets were measured when the sample
    # was drawn, so a file edited since would be cut in another place.
    read = {r['id']: r for p in run.glob('batch-*.jsonl') for r in load(p)}
    store = load_passages()
    for u in rows:
        r, s = reader[u['id']], skep.get(u['id'])
        for side in 'ab':
            t = cut(u[f'{side}_path'], int(u[f'{side}_start']), int(u[f'{side}_end']))
            if u['id'] in read and read[u['id']][f'{side}_text'] != t:
                sys.exit(f"{u['id']}: {u[f'{side}_path']} changed since the sample was drawn, so its words are not "
                         'the ones the reader labelled; check out the commit it was drawn from. Nothing written.')
            store[sha(t)] = t
            u[f'{side}_hash'] = sha(t)[:12]
        u.update(reader_relation=r['relation'], reader_confidence=r['confidence'], rationale=r['rationale'],
                 sent=s['sent'] if s else '', verdict=s['verdict'] if s else '', note=s['note'] if s else '')
        final = s or r
        u.update(relation=final['relation'], reading=final['reading'], consolidate=final['consolidate'])
    # The file is precious and grows by sample: rows from other seeds are kept
    # exactly as they are, and this run's seed replaces only its own rows.
    seed = rows[0]['seed']
    kept = []
    if (GOLD / 'gold.csv').exists():
        for u in csv.DictReader(open(GOLD / 'gold.csv', encoding='utf-8')):
            u.setdefault('seed', '20260929')
            u['seed'] = u['seed'] or '20260929'
            if u['seed'] != seed:
                kept.append(u)
    twice = sorted({u['id'] for u in kept} & {u['id'] for u in rows})
    if twice:
        sys.exit(f'{len(twice)} id(s) belong to another seed in gold.csv, first {twice[0]}; draw this sample with '
                 'another --prefix. Nothing written.')
    rows = kept + rows
    rows.sort(key=lambda u: u['id'])
    GOLD.mkdir(parents=True, exist_ok=True)
    with (GOLD / 'gold.csv').open('w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=GOLD_COLS, lineterminator='\n')
        w.writeheader()
        w.writerows(rows)
    write_passages(store, rows)
    print(f'gold.csv: {len(rows)} rows, {len(skep)} reviewed by a skeptic; '
          f'commit both files, and name the commit in the README as the one this seed\'s offsets are pinned to')


def passages(args):
    """Cut every passage of the rows asked for from the files at commit `at`,
    check each against its recorded hash, and write the texts to passages.jsonl,
    or with --check report whether the committed file already holds them."""
    rows = list(csv.DictReader(open(GOLD / 'gold.csv', encoding='utf-8')))
    mine = [u for u in rows if not args.seed or u['seed'] == str(args.seed)]
    cuts, bad = {}, []
    for u in mine:
        for side in 'ab':
            try:
                t = cut(u[f'{side}_path'], int(u[f'{side}_start']), int(u[f'{side}_end']), at=args.at)
            except subprocess.CalledProcessError:
                bad.append(f"{u['id']} {side}: {u[f'{side}_path']} is not in {args.at}")
                continue
            if sha(t)[:12] != u[f'{side}_hash']:
                bad.append(f"{u['id']} {side}: {u[f'{side}_path']}")
            cuts[sha(t)] = t
    if bad:
        sys.exit(f'{len(bad)} of {2 * len(mine)} passages do not hash to their record at {args.at}, '
                 f'so the offsets are not pinned to it: ' + '; '.join(bad[:5]))
    store = load_passages()
    if args.check:
        missing = [k for k in cuts if store.get(k) != cuts[k]]
        print(f'passages.jsonl: {len(cuts) - len(missing)} of {len(cuts)} passages held'
              + (f', {len(missing)} missing or different' if missing else ''))
        sys.exit(1 if missing else 0)
    write_passages({**store, **cuts}, rows)
    print(f'passages.jsonl: {len(cuts)} passages from {2 * len(mine)} sides at {args.at}')


def score(args):
    g = list(csv.DictReader(open(GOLD / 'gold.csv', encoding='utf-8')))
    if args.seed:
        g = [u for u in g if u['seed'] == str(args.seed)]
    # Horvitz-Thompson: a row stands for stratum_size / stratum_seats pairs.
    wt = lambda u: int(u['stratum_size']) / int(u['stratum_seats'])
    out = []
    P = lambda s: f'{100 * s:.0f}%'
    total = sum(wt(u) for u in g)
    out.append(f'{len(g)} labelled pairs standing for {total:.0f} (every passage pair at cosine >= 0.75).\n')
    out.append('Weighted share of each relation, by cosine band:\n')
    out.append('| band | pairs | ' + ' | '.join(RELATIONS) + ' | reading | consolidate |')
    out.append('|' + '---|' * (len(RELATIONS) + 4))
    for b in range(5):
        rows = [u for u in g if band(float(u['cosine'])) == b]
        W = sum(wt(u) for u in rows) or 1
        lo = 0.75 + 0.05 * b
        name = f'{lo:.2f}+' if b == 4 else f'{lo:.2f}-{lo + 0.05:.2f}'
        cells = [P(sum(wt(u) for u in rows if u['relation'] == r) / W) for r in RELATIONS]
        out.append(f'| {name} | {len(rows)} (~{W:.0f}) | ' + ' | '.join(cells) +
                   f" | {P(sum(wt(u) for u in rows if u['reading'] == 'yes') / W)}"
                   f" | {P(sum(wt(u) for u in rows if u['consolidate'] == 'yes') / W)} |")
    out.append('\nAt each cutoff, of the pairs it shows (weighted):\n')
    out.append('| cutoff | shown | restates (same/summary) | worth reading | could consolidate | conflict |')
    out.append('|---|---|---|---|---|---|')
    for t in (0.75, 0.78, 0.80, 0.82, 0.85, 0.88, 0.90, 0.95):
        rows = [u for u in g if float(u['cosine']) >= t]
        W = sum(wt(u) for u in rows) or 1
        f = lambda cond: P(sum(wt(u) for u in rows if cond(u)) / W)
        out.append(f'| {t:.2f} | ~{W:.0f} | {f(lambda u: u["relation"] in RESTATES)} | '
                   f'{f(lambda u: u["reading"] == "yes")} | {f(lambda u: u["consolidate"] == "yes")} | '
                   f'{f(lambda u: u["relation"] == "conflict")} |')
    out.append('\nBy whether the two files also share 3+ shingles (weighted):\n')
    out.append('| literal | pairs | restates | worth reading | could consolidate |')
    out.append('|---|---|---|---|---|')
    for L in ('yes', 'no'):
        rows = [u for u in g if u['literal'] == L]
        W = sum(wt(u) for u in rows) or 1
        f = lambda cond: P(sum(wt(u) for u in rows if cond(u)) / W)
        out.append(f'| {L} | {len(rows)} | {f(lambda u: u["relation"] in RESTATES)} | '
                   f'{f(lambda u: u["reading"] == "yes")} | {f(lambda u: u["consolidate"] == "yes")} |')
    out.append('\nBy whether the shorter passage is under 20 words (weighted):\n')
    out.append('| short | pairs | restates | unrelated | worth reading |')
    out.append('|---|---|---|---|---|')
    for S in ('yes', 'no'):
        rows = [u for u in g if u['short'] == S]
        W = sum(wt(u) for u in rows) or 1
        f = lambda cond: P(sum(wt(u) for u in rows if cond(u)) / W)
        out.append(f'| {S} | {len(rows)} | {f(lambda u: u["relation"] in RESTATES)} | '
                   f'{f(lambda u: u["relation"] == "unrelated")} | {f(lambda u: u["reading"] == "yes")} |')
    rev = [u for u in g if u['verdict']]
    by = defaultdict(lambda: [0, 0])
    for u in rev:
        by[u['sent']][0] += 1
        by[u['sent']][1] += u['verdict'] == 'overturn'
    out.append(f'\nSkeptic: {len(rev)} rows reviewed, {sum(v[1] for v in by.values())} overturned. '
               + '; '.join(f'{k} {v[1]}/{v[0]}' for k, v in sorted(by.items())) + '.')
    trans = Counter((u['reader_relation'], u['relation']) for u in rev if u['verdict'] == 'overturn')
    if trans:
        out.append('Overturns, reader -> final: ' + ', '.join(f'{a} -> {b} ({n})' for (a, b), n in trans.most_common()) + '.')
    print('\n'.join(out))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    s = sub.add_parser('sample'); s.add_argument('--run', required=True); s.add_argument('--n', type=int, default=160)
    s.add_argument('--seed', type=int, default=20260929)
    s.add_argument('--prefix', default='g', help='id prefix, one per sample')
    s.add_argument('--long-only', action='store_true', help='only pairs whose passages are both 20+ words')
    c = sub.add_parser('check'); c.add_argument('batch'); c.add_argument('output'); c.add_argument('--skeptic', action='store_true')
    k = sub.add_parser('skeptic'); k.add_argument('--run', required=True); k.add_argument('--batch', type=int, required=True)
    k.add_argument('--rest', action='store_true')
    k.add_argument('--all', action='store_true', help='send every row, first-pass reason kept')
    m = sub.add_parser('merge'); m.add_argument('--run', required=True)
    q = sub.add_parser('passages'); q.add_argument('--at', required=True, help='the commit the offsets are pinned to')
    q.add_argument('--seed', type=int, help='only this sample\'s rows')
    q.add_argument('--check', action='store_true', help='exit 1 unless passages.jsonl already holds them')
    o = sub.add_parser('score'); o.add_argument('--seed', type=int, help='score one sample only')
    args = ap.parse_args()
    dict(sample=sample, check=check, skeptic=skeptic, merge=merge, passages=passages, score=score)[args.cmd](args)


if __name__ == '__main__':
    main()
