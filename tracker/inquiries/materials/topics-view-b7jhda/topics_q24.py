#!/usr/bin/env python3
"""Counts behind questions 2, 3 and 4 of the topics-view-b7jhda inquiry.

Reads, at pinned commits so the counts re-derive:
  web-tools-private background:state/session-topics.json   (the rollup)
  web-tools-private background:sessions/topics/**.json      (the companions)
  web-tools-private main:sessions/2026/**.json             (records, for agent_session only)
  web-tools-private main:lists/snag.json                   (snags)
  this checkout: tracker/inquiries/*.md, tracker/tasks/*.md, .web-tools.json

Usage:
  python3 topics_q24.py [--wtp PATH] [--background SHA] [--wtp-main SHA] [--seed N] [--json OUT]

Prints every count the three materials files cite. The unit "topic" is one
distinct (session, topic name) pair: a topic that owns several agenda stretches
counts once. Standard library only.
"""
import argparse, collections, itertools, json, os, random, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))

ap = argparse.ArgumentParser()
ap.add_argument('--wtp', default=os.path.join(os.path.dirname(REPO), 'web-tools-private'))
ap.add_argument('--background', default='73e852f1d07be098c45b4830d03ad51a14ca89a0')
ap.add_argument('--wtp-main', default='d2aa7cd9280f9547ea429d9064b628b97ca8f9eb')
ap.add_argument('--seed', type=int, default=20261203)
ap.add_argument('--json', default=None)
A = ap.parse_args()


def git(*args, repo=A.wtp):
    return subprocess.run(['git', '-C', repo, *args], capture_output=True, check=True).stdout


def batch(ref, paths):
    p = subprocess.Popen(['git', '-C', A.wtp, 'cat-file', '--batch'], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    out, _ = p.communicate(''.join(f'{ref}:{x}\n' for x in paths).encode())
    res, i = {}, 0
    for x in paths:
        nl = out.index(b'\n', i)
        hdr = out[i:nl].split()
        if hdr[-1] == b'missing':
            i = nl + 1
            continue
        n = int(hdr[2])
        res[x] = json.loads(out[nl + 1:nl + 1 + n])
        i = nl + 1 + n + 1
    return res


# ---------------------------------------------------------------- load
roll = json.loads(git('show', A.background + ':state/session-topics.json'))
S = roll['sessions']
comps = batch(A.background, [v['path'] for v in S.values()])

PR_RE = re.compile(r'([A-Za-z0-9_.-]+)#(\d+)')


def prs_of(strings):
    out = set()
    for s in strings or []:
        for repo, n in PR_RE.findall(s):
            out.add(f'{repo}#{n}')
    return out


topics = []  # one dict per (session, name)
for sid, v in S.items():
    comp = comps.get(v['path'], {})
    facts = {t['turn']: (t.get('facts') or {}) for t in comp.get('turns') or []}
    heads = {t['turn']: t.get('headline') for t in comp.get('turns') or []}
    by = collections.OrderedDict()
    for a in v['agenda']:
        by.setdefault(a['topic'], []).append(a)
    status = {s['topic']: s.get('status') for s in (v.get('topic_status') or [])}
    for name, stretches in by.items():
        turns = sorted({t for a in stretches for t in range(a['turns'][0], a['turns'][1] + 1)})
        prs, files, branches = set(), set(), set()
        prs |= prs_of(p for a in stretches for p in (a.get('prs') or []))
        for t in turns:
            f = facts.get(t, {})
            prs |= prs_of(f.get('prs'))
            files |= set(f.get('edited') or [])
            branches |= set(f.get('pushed') or [])
        last = stretches[-1]
        topics.append(dict(
            sid=sid, name=name, day=v['day'], title=v['title'], summary=v['summary'],
            format=v['format'], kinds=sorted({str(a['kind']) for a in stretches}),
            kind=str(stretches[0]['kind']), area=str(stretches[0]['area']),
            minor=all(a['minor'] for a in stretches), stretches=len(stretches),
            turns=turns, prs=sorted(prs), files=sorted(files), branches=sorted(branches),
            status=status.get(name), closing=(last.get('state') or {}).get('line'),
            headlines=[heads.get(t) for t in turns if heads.get(t)],
        ))

R = {}  # every printed number, also dumped with --json


def out(key, val, label=None):
    R[key] = val
    print(f'{key}: {val}' + (f'   # {label}' if label else ''))


print('== data')
out('rollup_version', roll['version'])
out('sessions', len(S))
out('companions_read', len(comps))
out('stretches', sum(len(v['agenda']) for v in S.values()), 'agenda entries; codebook.md calls these topics')
out('topics', len(topics), 'distinct (session, name) pairs, the unit used here')
out('topics_minor', sum(t['minor'] for t in topics))
out('topics_with_pr', sum(bool(t['prs']) for t in topics))
out('topics_with_file', sum(bool(t['files']) for t in topics))
out('topics_with_branch', sum(bool(t['branches']) for t in topics))
out('topics_mixed_kind', sum(len(t['kinds']) > 1 for t in topics))
names = [t['name'] for t in topics]
out('distinct_names_exact', len(set(names)))

# ---------------------------------------------------------------- Q2 rules
print('\n== Q2 qualification: counting rules over all topics')
EXT = r'(?:md|mjs|js|ts|py|html|json|jsonl|csv|sh|ps1|psm1|yml|yaml|css|svg|txt|xlsx|docx|pdf|png|toml|bas|vba|ics)'
RULES = collections.OrderedDict([
    ('file_ext', re.compile(r'\b[\w.-]+\.' + EXT + r'\b', re.I)),
    ('slash_path', re.compile(r'\S+/\S+')),
    ('pr_or_issue_number', re.compile(r'#\d+|\bPR ?\d+\b|\bPRs? #?\d+', re.I)),
    ('session_short_id', re.compile(r'\b[0-9a-f]{8}\b')),
    ('code_chars', re.compile(r'[_`=]|\w\.\w|--|\(\)')),
    ('camel_or_internal_capital', re.compile(r'\b[A-Za-z]*[a-z][A-Z][A-Za-z]*\b')),
    ('all_caps_acronym', re.compile(r'\b[A-Z]{2,}[0-9]*s?\b')),
    ('hyphen_compound', re.compile(r'\b\w+-\w+')),
])


def capitalized_after_first(name):
    toks = re.findall(r"[A-Za-z][\w'-]*", name)
    return [w for w in toks[1:] if w[0].isupper()]


gloss = []
import csv
with open(os.path.join(REPO, 'docs/glossary/terms.csv'), newline='') as fh:
    for row in csv.DictReader(fh):
        forms = [row['term']] + [x for x in (row.get('variants') or '').split(';') if x]
        gloss.append((row['term'], row['general'], [f.lower() for f in forms]))


def gloss_hits(name):
    low = name.lower()
    return [(t, g) for t, g, forms in gloss if any(re.search(r'\b' + re.escape(f) + r's?\b', low) for f in forms)]


q2 = collections.Counter()
q2ex = collections.defaultdict(list)
wc = collections.Counter()
for t in topics:
    n = t['name']
    hit_any = False
    for k, rx in RULES.items():
        if rx.search(n):
            q2[k] += 1
            q2ex[k].append(n)
            hit_any = True
    if capitalized_after_first(n):
        q2['capitalized_after_first'] += 1
        q2ex['capitalized_after_first'].append(n)
    gh = gloss_hits(n)
    if gh:
        q2['glossary_term'] += 1
        q2ex['glossary_term'].append(n)
        if any(g == 'no' for _, g in gh):
            q2['glossary_term_general_no'] += 1
    w = len(n.split())
    wc[w] += 1
    if any(rx.search(n) for k, rx in RULES.items() if k in ('file_ext', 'slash_path', 'pr_or_issue_number', 'session_short_id', 'code_chars')):
        q2['any_artifact_citation'] += 1
for k in list(RULES) + ['capitalized_after_first', 'glossary_term', 'glossary_term_general_no', 'any_artifact_citation']:
    out('q2_' + k, q2[k])
out('q2_words_le2', sum(c for w, c in wc.items() if w <= 2))
out('q2_words_3', wc[3])
out('q2_words_4to6', sum(c for w, c in wc.items() if 4 <= w <= 6))
out('q2_words_ge7', sum(c for w, c in wc.items() if w >= 7))
out('q2_word_count_dist', dict(sorted(wc.items())))
rng = random.Random(A.seed)
for k in ['file_ext', 'slash_path', 'pr_or_issue_number', 'session_short_id', 'code_chars', 'camel_or_internal_capital', 'all_caps_acronym', 'capitalized_after_first', 'glossary_term']:
    ex = sorted(set(q2ex[k]))
    R['q2_examples_' + k] = rng.sample(ex, min(6, len(ex)))
    print(f'  examples {k}: {R["q2_examples_" + k]}')
caps = collections.Counter(w for t in topics for w in capitalized_after_first(t['name']))
R['q2_top_capitalized_tokens'] = caps.most_common(30)
print('  top capitalized-after-first tokens:', caps.most_common(30))
gl = collections.Counter(term for t in topics for term, _ in gloss_hits(t['name']))
R['q2_glossary_terms'] = gl.most_common()
print('  glossary terms in names:', gl.most_common())

# sample: non-minor topics, 10 per kind, areas spread
print('\n== Q2 sample')
pool = [t for t in topics if not t['minor']]
sample = []
for kind in ['new', 'improve', 'fix', 'explore']:
    cand = sorted([t for t in pool if t['kind'] == kind], key=lambda t: (t['sid'], t['name']))
    random.Random(f'{A.seed}-{kind}').shuffle(cand)
    used = set()
    for t in cand:
        if t['area'] in used:
            continue
        used.add(t['area'])
        sample.append(t)
        if len(used) == 10:
            break
R['q2_sample'] = [dict(sid=t['sid'], name=t['name'], kind=t['kind'], area=t['area']) for t in sample]
for i, t in enumerate(sample, 1):
    print(f'  {i:2} {t["kind"]:8} {t["area"]:32} {t["sid"]} {t["name"]}')

# ---------------------------------------------------------------- Q3 identity
print('\n== Q3 identity')
STOP = set('a an the and or of for in on to with vs via by from into at as its'.split())


def n1(s):
    return ' '.join(re.sub(r'[^a-z0-9]+', ' ', s.lower()).split())


def stem(w):
    for suf in ('ies', 'es', 's'):
        if len(w) > 4 and w.endswith(suf) and not w.endswith('ss'):
            return w[:-len(suf)] + ('y' if suf == 'ies' else '')
    return w


def n2(s):
    return ' '.join(sorted({stem(w) for w in n1(s).split() if w not in STOP}))


def norm(kind, s):
    return {'exact': s, 'casefold': s.casefold().strip(), 'n1': n1(s), 'n2': n2(s)}[kind]


def share(a, b):
    return (bool(set(a['prs']) & set(b['prs'])), bool(set(a['files']) & set(b['files'])),
            bool(set(a['branches']) & set(b['branches'])))


def pair_stats(clusters):
    c = collections.Counter()
    ex = collections.defaultdict(list)
    for key, ts in clusters.items():
        cl_any = False
        for a, b in itertools.combinations(ts, 2):
            if a['sid'] == b['sid']:
                continue
            c['pairs'] += 1
            p, f, br = share(a, b)
            c['pr'] += p
            c['file'] += f
            c['branch'] += br
            anyv = p or f or br
            c['any'] += anyv
            c['both_have_pr'] += bool(a['prs'] and b['prs'])
            c['both_have_file'] += bool(a['files'] and b['files'])
            c['both_have_any'] += bool((a['prs'] or a['files'] or a['branches']) and (b['prs'] or b['files'] or b['branches']))
            if anyv:
                cl_any = True
                ex['shared'].append((key, a, b, p, f, br))
            elif (a['prs'] or a['files']) and (b['prs'] or b['files']):
                ex['wording_only_with_evidence'].append((key, a, b))
            else:
                ex['wording_only_no_evidence'].append((key, a, b))
        c['clusters_any_shared'] += cl_any
    return c, ex


for kind in ['exact', 'casefold', 'n1', 'n2']:
    g = collections.defaultdict(list)
    for t in topics:
        g[norm(kind, t['name'])].append(t)
    clusters = {k: v for k, v in g.items() if len({t['sid'] for t in v}) >= 2}
    c, ex = pair_stats(clusters)
    out(f'q3_{kind}_clusters', len(clusters), 'names (under this normalization) on topics in 2+ sessions')
    out(f'q3_{kind}_topics_in_clusters', sum(len(v) for v in clusters.values()))
    sizes = collections.Counter(len({t['sid'] for t in v}) for v in clusters.values())
    out(f'q3_{kind}_cluster_sessions_dist', dict(sorted(sizes.items())))
    for k2 in ['pairs', 'both_have_any', 'both_have_pr', 'both_have_file', 'any', 'pr', 'file', 'branch', 'clusters_any_shared']:
        out(f'q3_{kind}_{k2}', c[k2])
    if kind == 'n1':
        top = sorted(clusters.items(), key=lambda kv: -len({t['sid'] for t in kv[1]}))[:12]
        R['q3_n1_top'] = [(k, len({t['sid'] for t in v})) for k, v in top]
        print('  largest n1 clusters (sessions):', R['q3_n1_top'])
        r2 = random.Random(A.seed)
        for case in ['shared', 'wording_only_with_evidence', 'wording_only_no_evidence']:
            lst = sorted(ex[case], key=lambda x: (x[0], x[1]['sid'], x[2]['sid']))
            pick = r2.sample(lst, min(6, len(lst)))
            R[f'q3_examples_{case}'] = []
            print(f'  examples {case} ({len(lst)} pairs):')
            for item in pick:
                key, a, b = item[0], item[1], item[2]
                d = dict(name=key, a=[a['sid'], a['day'], a['name'], a['prs'][:4], len(a['files'])],
                         b=[b['sid'], b['day'], b['name'], b['prs'][:4], len(b['files'])])
                if case == 'shared':
                    d['shared_prs'] = sorted(set(a['prs']) & set(b['prs']))
                    d['shared_files'] = sorted(set(a['files']) & set(b['files']))[:4]
                    d['shared_branches'] = sorted(set(a['branches']) & set(b['branches']))
                R[f'q3_examples_{case}'].append(d)
                print('   ', json.dumps(d))
    if kind == 'n2':
        # clusters n2 adds beyond n1: different wording, same token set
        g1 = collections.defaultdict(set)
        for t in topics:
            g1[n2(t['name'])].add(n1(t['name']))
        extra = [(k, sorted(g1[k])) for k in clusters if len(g1[k]) > 1]
        out('q3_n2_clusters_with_variant_wording', len(extra))
        R['q3_n2_variant_examples'] = random.Random(A.seed).sample(sorted(extra), min(6, len(extra)))
        print('  n2 variant examples:', R['q3_n2_variant_examples'])

# reverse direction: shared evidence, different names
print('\n== Q3 evidence without wording')
byPR = collections.defaultdict(list)
for t in topics:
    for p in t['prs']:
        byPR[p].append(t)
pairs = set()
same = 0
for p, ts in byPR.items():
    for a, b in itertools.combinations(ts, 2):
        if a['sid'] == b['sid']:
            continue
        key = tuple(sorted([(a['sid'], a['name']), (b['sid'], b['name'])]))
        if key in pairs:
            continue
        pairs.add(key)
        same += n1(a['name']) == n1(b['name'])
out('q3_crosssession_pairs_sharing_pr', len(pairs))
out('q3_crosssession_pairs_sharing_pr_same_n1_name', same)
out('q3_prs_on_topics_in_2plus_sessions', sum(len({t['sid'] for t in ts}) >= 2 for ts in byPR.values()))
out('q3_distinct_prs_on_topics', len(byPR))
ex = []
r3 = random.Random(A.seed)
pl = sorted(pairs)
for key in r3.sample(pl, min(6, len(pl))):
    ex.append(key)
R['q3_pr_pair_examples'] = ex
print('  examples:', ex)

# base rate: random cross-session pairs in the same area, different n1 names
byArea = collections.defaultdict(list)
for t in topics:
    byArea[t['area']].append(t)
r4 = random.Random(A.seed)
areas = sorted(a for a in byArea if len(byArea[a]) > 1)
c = collections.Counter()
while c['pairs'] < 20000:
    ar = r4.choice(areas)
    a, b = r4.sample(byArea[ar], 2)
    if a['sid'] == b['sid'] or n1(a['name']) == n1(b['name']):
        continue
    c['pairs'] += 1
    p, f, br = share(a, b)
    c['pr'] += p; c['file'] += f; c['branch'] += br; c['any'] += p or f or br
    c['both_have_any'] += bool((a['prs'] or a['files'] or a['branches']) and (b['prs'] or b['files'] or b['branches']))
for k in ['pairs', 'both_have_any', 'any', 'pr', 'file', 'branch']:
    out('q3_baseline_same_area_' + k, c[k])

branchSessions = collections.defaultdict(set)
for t in topics:
    for b in t['branches']:
        branchSessions[b].add(t['sid'])
out('q3_branches_on_topics', len(branchSessions))
out('q3_branches_on_topics_in_2plus_sessions', sum(len(s) > 1 for s in branchSessions.values()))

# one known repeated thread: the session logging setup turn of 2026-11-08 and -09
log = [t for t in topics if t['day'] in ('2026-11-08', '2026-11-09') and 'logging' in n1(t['name'])]
out('q3_logging_topics_nov8_9', len(log))
out('q3_logging_sessions_nov8_9', len({t['sid'] for t in log}))
out('q3_logging_distinct_exact_names', len({t['name'] for t in log}))
out('q3_logging_distinct_n1_names', len({n1(t['name']) for t in log}))
out('q3_logging_distinct_n2_names', len({n2(t['name']) for t in log}))
out('q3_logging_topics_with_any_evidence', sum(bool(t['prs'] or t['files'] or t['branches']) for t in log))
out('q3_logging_turn_count_dist', dict(collections.Counter(S[t['sid']]['turn_count'] for t in log)))

fileSessions = collections.defaultdict(set)
for t in topics:
    for f in t['files']:
        fileSessions[f].add(t['sid'])
top_files = sorted(fileSessions.items(), key=lambda kv: -len(kv[1]))[:10]
R['q3_most_shared_files'] = [(f, len(s)) for f, s in top_files]
print('  files edited in the most sessions:', R['q3_most_shared_files'])

# ---------------------------------------------------------------- Q4 connections
print('\n== Q4 connections')
URL_PR = re.compile(r'github\.com/mehrlander/([\w.-]+)/pull/(\d+)')
CCR = re.compile(r'session_[A-Za-z0-9]{20,}')
SHORT = re.compile(r'session\.html#id=([0-9a-f]{8,16})')

# agent_session -> short id, from the records
amap = {}
raw = git('grep', '-o', '-E', '"agent_session": "[^"]*"', A.wtp_main, '--', 'sessions/2026/*.json').decode()
for line in raw.splitlines():
    path, _, rest = line.partition('.json:')
    short = path.rsplit('-', 1)[-1]
    m = CCR.search(rest)
    if m:
        amap[m.group(0)] = short
out('records_with_agent_session', len(amap))
topics_by_sid = collections.defaultdict(list)
for t in topics:
    topics_by_sid[t['sid']].append(t)
out('rollup_sessions_with_agent_session', sum(1 for s in S if s in set(amap.values())))


def section(text, head):
    m = re.search(r'^## ' + head + r'\s*$(.*?)(?=^## |\Z)', text, re.M | re.S)
    return m.group(1) if m else None


# inquiries
inq = {}
for fn in sorted(os.listdir(os.path.join(REPO, 'tracker/inquiries'))):
    if not fn.endswith('.md') or fn == 'README.md':
        continue
    text = open(os.path.join(REPO, 'tracker/inquiries', fn)).read()
    land = section(text, 'Landing')
    lp = {f'{r}#{n}' for r, n in URL_PR.findall(land or '')} | prs_of(re.findall(r'[\w.-]+#\d+', land or ''))
    lp = {p for p in lp if not p.startswith('#')}
    allp = {f'{r}#{n}' for r, n in URL_PR.findall(text)}
    sess = set(CCR.findall(text))
    shorts = set(SHORT.findall(text)) | {amap[s] for s in sess if s in amap}
    inq[fn[:-3]] = dict(landing=lp, has_landing=land is not None, allprs=allp, ccr=sess, shorts=shorts)
out('inquiries', len(inq))
out('inquiries_with_landing_section', sum(v['has_landing'] for v in inq.values()))
out('inquiries_with_landing_prs', sum(bool(v['landing']) for v in inq.values()))
landing_all = set().union(*[v['landing'] for v in inq.values()])
out('landing_prs_distinct', len(landing_all))
topic_prs_all = set(p for t in topics for p in t['prs'])
out('landing_prs_found_on_some_topic', len(landing_all & topic_prs_all))
recent = set()
for fn in sorted(os.listdir(os.path.join(REPO, 'tracker/inquiries'))):
    if fn.endswith('.md'):
        land = section(open(os.path.join(REPO, 'tracker/inquiries', fn)).read(), 'Landing') or ''
        for line in land.splitlines():
            if re.search(r'[Mm]erged 2026-12-0[12]', line):
                recent |= {f'{r}#{n}' for r, n in URL_PR.findall(line)}
out('landing_prs_on_lines_merged_dec1_or_dec2', len(recent))
out('rollup_sessions_in_december', sum(v['day'] >= '2026-12-01' for v in S.values()))


def join_count(name, pred, examples=4):
    hits = [t for t in topics if pred(t)]
    out(name, len(hits))
    r = random.Random(A.seed)
    hs = sorted(hits, key=lambda t: (t['sid'], t['name']))
    R[name + '_examples'] = [(t['sid'], t['day'], t['name']) for t in r.sample(hs, min(examples, len(hs)))]
    return hits


land_of = collections.defaultdict(set)
for k, v in inq.items():
    for p in v['landing']:
        land_of[p].add(k)
h = join_count('q4_topics_pr_in_landing', lambda t: any(p in land_of for p in t['prs']))
out('q4_inquiries_reached_by_landing_join', len({k for t in h for p in t['prs'] for k in land_of.get(p, ())}))
R['q4_landing_join_examples'] = [(t['sid'], t['name'], sorted({k for p in t['prs'] for k in land_of.get(p, ())}), [p for p in t['prs'] if p in land_of]) for t in random.Random(A.seed).sample(sorted(h, key=lambda t: (t['sid'], t['name'])), min(6, len(h)))]
print('  landing join examples:', R['q4_landing_join_examples'])
any_of = collections.defaultdict(set)
for k, v in inq.items():
    for p in v['allprs']:
        any_of[p].add(k)
join_count('q4_topics_pr_anywhere_in_inquiry', lambda t: any(p in any_of for p in t['prs']))
sess_of = collections.defaultdict(set)
for k, v in inq.items():
    for s in v['shorts']:
        sess_of[s].add(k)
out('q4_inquiry_sessions_resolved_to_rollup', len({s for s in sess_of if s in S}))
out('q4_inquiry_ccr_ids_total', len(set().union(*[v['ccr'] for v in inq.values()])))
out('q4_inquiry_ccr_ids_with_record', len({s for v in inq.values() for s in v['ccr'] if s in amap}))
join_count('q4_topics_in_session_named_by_inquiry', lambda t: t['sid'] in sess_of)

# tracker tasks
tasks = {}
for fn in sorted(os.listdir(os.path.join(REPO, 'tracker/tasks'))):
    if not fn.endswith('.md'):
        continue
    text = open(os.path.join(REPO, 'tracker/tasks', fn)).read()
    fm = re.match(r'---\n(.*?)\n---', text, re.S)
    meta = dict(re.findall(r'^([\w-]+):\s*(.*)$', fm.group(1), re.M)) if fm else {}
    qual = {f'{r}#{n}' for r, n in URL_PR.findall(text)} | {p for p in prs_of(re.findall(r'[\w.-]+#\d+', text)) if not p.startswith('#')}
    unq = {f'web-tools#{n}' for n in re.findall(r'(?<![\w.-])#(\d+)', text)}
    sess = meta.get('session', '')
    tasks[fn[:-3]] = dict(qual=qual, unq=unq - qual, session=sess)
out('tasks', len(tasks))
out('tasks_with_qualified_pr', sum(bool(v['qual']) for v in tasks.values()))
out('tasks_with_unqualified_hash_number', sum(bool(v['unq']) for v in tasks.values()))
out('tasks_with_session_field', sum(bool(v['session']) for v in tasks.values()))
task_q = collections.defaultdict(set)
task_u = collections.defaultdict(set)
task_br = collections.defaultdict(set)
task_sid = collections.defaultdict(set)
for k, v in tasks.items():
    for p in v['qual']:
        task_q[p].add(k)
    for p in v['unq']:
        task_u[p].add(k)
    s = v['session']
    m = CCR.search(s)
    if m and m.group(0) in amap:
        task_sid[amap[m.group(0)]].add(k)
    elif s and not m:
        task_br[s.strip()].add(k)
out('tasks_session_field_is_branch', sum(len(v) for v in task_br.values()))
join_count('q4_topics_pr_in_task_qualified', lambda t: any(p in task_q for p in t['prs']))
join_count('q4_topics_pr_in_task_unqualified_assumed_web_tools', lambda t: any(p in task_u for p in t['prs']))


def branch_names(t):
    return {b.split(' ', 1)[-1] for b in t['branches']}


hb = join_count('q4_topics_branch_is_task_session', lambda t: bool(branch_names(t) & set(task_br)))
out('q4_tasks_reached_by_branch_join', len({k for t in hb for b in branch_names(t) for k in task_br.get(b, ())}))
join_count('q4_topics_session_is_task_session_id', lambda t: t['sid'] in task_sid)

# snags
snags = json.loads(git('show', A.wtp_main + ':lists/snag.json'))['items']
out('snags', len(snags))
out('snags_with_targets', sum(bool(s.get('targets')) for s in snags))
snag_file = collections.defaultdict(set)
snag_sid = collections.defaultdict(set)
snag_pr = collections.defaultdict(set)
for s in snags:
    for tg in s.get('targets') or []:
        repo, _, path = tg.partition(':')
        snag_file[repo.split('/')[-1] + '/' + path].add(s['id'])
    txt = (s.get('text') or '') + ' ' + (s.get('note') or '')
    for sh in re.findall(r'\bsession[s]? ([0-9a-f]{8})\b', txt):
        snag_sid[sh].add(s['id'])
    for p in {f'{r}#{n}' for r, n in URL_PR.findall(txt)} | {p for p in prs_of(re.findall(r'[\w.-]+#\d+', txt)) if not p.startswith('#')}:
        snag_pr[p].add(s['id'])
out('snags_naming_a_session_short_id', len({x for v in snag_sid.values() for x in v}))
out('snags_naming_a_qualified_pr', len({x for v in snag_pr.values() for x in v}))
hf = join_count('q4_topics_edited_a_snag_target', lambda t: any(f in snag_file for f in t['files']))
out('q4_snags_reached_by_file_join', len({x for t in hf for f in t['files'] for x in snag_file.get(f, ())}))
join_count('q4_topics_in_session_named_by_snag', lambda t: t['sid'] in snag_sid)
join_count('q4_topics_pr_named_by_snag', lambda t: any(p in snag_pr for p in t['prs']))

# programs
progs = json.load(open(os.path.join(REPO, '.web-tools.json')))['programs']
prog_sid = {}
for p in progs:
    if p.get('session') in amap:
        prog_sid[amap[p['session']]] = p['name']
out('programs', len(progs))
out('programs_session_with_record', len(prog_sid))


def governed(f):
    if not f.startswith('web-tools/'):
        return set()
    path = f[len('web-tools/'):]
    hit = set()
    for p in progs:
        for g in p.get('governs') or []:
            if path == g or (g.endswith('/') and path.startswith(g)):
                hit.add(p['name'])
    return hit


hg = join_count('q4_topics_edited_program_governed_file', lambda t: any(governed(f) for f in t['files']))
pc = collections.Counter(n for t in hg for n in {n for f in t['files'] for n in governed(f)})
out('q4_program_governed_topic_counts', dict(sorted(pc.items())))
join_count('q4_topics_in_program_standing_session', lambda t: t['sid'] in prog_sid)

# seeds
print('\n== Q4 seeds')


def joined(t):
    return (any(p in land_of or p in any_of or p in task_q or p in task_u or p in snag_pr for p in t['prs'])
            or bool(branch_names(t) & set(task_br)) or t['sid'] in task_sid
            or any(f in snag_file for f in t['files']))


with_pr = [t for t in topics if t['prs']]
seeds = [t for t in with_pr if not joined(t)]
out('q4_topics_with_pr', len(with_pr))
out('q4_topics_with_pr_joining_nothing', len(seeds))
open_seeds = [t for t in seeds if t['status'] == 'open' and not t['minor']]
out('q4_seeds_status_open_nonminor', len(open_seeds))
pick = sorted(open_seeds, key=lambda t: (t['day'], t['sid'], t['name']), reverse=True)[:12]
R['q4_seed_sample'] = [dict(sid=t['sid'], day=t['day'], name=t['name'], area=t['area'], prs=t['prs']) for t in pick]
for d in R['q4_seed_sample']:
    print('  ', json.dumps(d))

if A.json:
    with open(A.json, 'w') as fh:
        json.dump(dict(R=R, sample=[{k: t[k] for k in ('sid', 'name', 'kind', 'area', 'day', 'title', 'summary', 'closing', 'headlines', 'status', 'prs')} for t in sample]), fh, indent=1, default=list)
