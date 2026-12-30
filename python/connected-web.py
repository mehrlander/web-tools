#!/usr/bin/env python3
"""The connected web: one derived index of the links the estate's records already hold.

    python3 python/connected-web.py                 # read the checkouts, print counts per field
    python3 python/connected-web.py --write         # and write <private>/state/connected-web/
    python3 python/connected-web.py --repo home=/elsewhere/home --write

The record is web-tools-private inquiries/connected-web-0o5clv.json. Its survey
(materials/connected-web-0o5clv/survey.py) counted every reference field in web-tools,
web-tools-private, home and budget-drs; this script indexes the two tiers the record's
Content position names, and nothing else:

  tier 1  edges that state a reason or a typed relation: an inquiry's ## Related and its
          program, a user call's inquiry_record and materials, a note's about and finding.subjects, a find's
          session and hits, the web-tools code map, the budget-drs lineage pipeline, and the
          path columns of the registries in web-tools docs/registries.csv
  tier 2  hand-written links: Markdown links in files no generator writes, an inquiry's and
          a task's prose links, a proposition an inquiry names by its number or older id,
          and home's thread manifests
  tier 4  a file's place, which nobody wrote: the nearest folder README.md above a file no
          other edge reaches, so the record that describes a folder also reaches its files.
          A repository's root README.md is not used, since it would reach every file

Left out, as the record says: tier 3 (text-similarity rows, code-span paths), links in
generated files, a question's links to its own session, and tracker tags. Fields the
record assigns to no tier (other front matter keys, a user call's session and pr, Markdown
images) are left out too.

Each edge keeps its field, so a view can filter by it, and its resolution: `direct` (the
named file exists where named), `elsewhere` (in the one other estate repository holding
that path), `moved` (through MOVES, a folder that moved), or `missing` (nothing found;
the edge stays in the index and unresolved.csv lists it, as the record asks).

Writes to <private>/state/connected-web/:
  explore.json         Map snapshot with the commit each repository was read at, node
                       labels, numbered links, a thread's introduction where it has one,
                       isolated files, and apart from the links the folder README of each
                       isolated file
  edges.csv            tier, field, source, source_kind, target, target_kind, resolution,
                       reason, clause; one row per occurrence, sorted
  backlinks/inquiry.json  per inquiry id, the records and files that link to it, one entry
                       per source and field with its count, tier, label, clause and address
  backlinks/proposition.json  the same per proposition number
  unresolved.csv       every missing target, with its field, edge count and first sources
  summary.json         the commit each repository was read at, and counts per tier, field and
                       resolution

The output depends only on the checkouts' tracked files, so a rerun at the same commits
writes the same bytes. A repository whose checkout is absent is skipped and named in
summary.json.
"""
import argparse, collections, csv, io, json, os, posixpath, re, subprocess, sys
from urllib.parse import unquote

OWNER = 'mehrlander'
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.append(os.path.join(HERE, 'skills', 'inquiries'))
import inquiry_text  # noqa: E402  (skills/inquiries/inquiry_text.py, a record's Markdown or JSON)
SITE = 'https://mehrlander.github.io/web-tools/'
OUT_REL = 'state/connected-web'
# Folders that moved: an address written before the move still names one file.
MOVES = [('tracker/inquiries/', 'inquiries/'), ('user-calls/', 'user-calls/closed/')]
TIER1 = ['inquiry ## Related', 'inquiry program', 'user-call inquiry_record', 'user-call materials', 'note about',
         'note finding.subjects', 'find session', 'find hits', 'code-map', 'lineage', 'registry']
TIER2 = ['inquiry prose link', 'inquiry names proposition', 'task body link', 'thread manifest link', 'Markdown link']
FOLDER = 'folder README'                        # tier 4, derived in Estate.contained

SCRIPT_EXT = {'py', 'js', 'mjs', 'cjs', 'sh', 'ps1', 'psm1', 'cs', 'm', 'ts', 'bas', 'vba', 'bat', 'cmd'}
IMAGE_EXT = {'png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico'}
LINK = re.compile(r'(!?)\[((?:[^\[\]]|\[[^\]]*\])*)\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+"[^"]*")?\s*\)')
# 'proposition 40', or an older id such as e39dc56a-lenovo-checks.
PROPOSITION = re.compile(r'\b[Pp]roposition (\d+)\b|(?<![\w/-])([0-9a-f]{8}-[a-z0-9]+(?:-[a-z0-9]+)*)(?![\w-])')
PATHISH = re.compile(r'[\w@.-]+(?:/[\w@.-]+)*\.[A-Za-z0-9]{1,5}|[\w.-]+(?:/[\w.-]+)+/?')


def tier_of(field):
    fam = field.split(' ', 1)[0] if field.startswith(('code-map', 'lineage', 'registry')) else field
    return 1 if fam in TIER1 else 2 if fam in TIER2 else 0


def clip(s, n=240):
    s = re.sub(r'\s+', ' ', str(s or '')).strip()
    return s if len(s) <= n else s[:n - 1].rstrip() + '…'


class Estate:
    def __init__(self, repos):
        self.repos = repos                      # name -> checkout path
        self.files, self.folders = {}, {}
        for r, p in repos.items():
            out = subprocess.run(['git', '-C', p, 'ls-files', '-z'], capture_output=True, text=True, check=True).stdout
            fs = set(x for x in out.split('\0') if x)
            if r == 'web-tools-private':        # a record with both forms is its JSON file
                records = {x for x in fs if re.fullmatch(r'inquiries/[^/]+\.(md|json)', x)}
                fs -= records - set(inquiry_text.chosen(records)) - {'inquiries/README.md'}
            self.files[r] = fs
            dirs = set()
            for f in fs:
                d = os.path.dirname(f)
                while d and d not in dirs:
                    dirs.add(d); d = os.path.dirname(d)
            self.folders[r] = dirs
        self.edges = []
        self.unread = 0                         # records whose JSON does not parse
        self.proposition_ids = None
        self.subjects = {}
        self.labels = {}                        # node id -> label

    # ---------- nodes ----------
    def read(self, repo, path):
        try:
            with open(os.path.join(self.repos[repo], path), encoding='utf-8', errors='replace') as fh:
                return fh.read()
        except OSError:
            return ''

    @staticmethod
    def fclass(path):
        name = path.rsplit('/', 1)[-1]
        ext = name.rsplit('.', 1)[-1].lower() if '.' in name else ''
        if ext == 'md': return 'md'
        if ext in ('csv', 'tsv'): return 'csv'
        if ext in ('json', 'jsonl'): return 'json'
        if ext in ('html', 'htm'): return 'html'
        if ext in SCRIPT_EXT: return 'script'
        if ext in IMAGE_EXT: return 'image'
        return 'other'

    def file_kind(self, repo, path):
        if repo == 'web-tools-private':
            if re.fullmatch(r'inquiries/[^/]+\.(md|json)', path) and not path.endswith('README.md'): return 'inquiry'
            if re.fullmatch(r'propositions/\d+\.json', path): return 'proposition'
            if re.fullmatch(r'user-calls/(closed/)?[^/]+\.json', path) and not path.endswith('.answers.json'): return 'user-call'
        if re.search(r'(^|/)tracker/tasks/[^/]+\.md$', path): return 'task'
        if repo == 'home' and re.fullmatch(r'chron/chat-threads/[^/]+\.md', path) and not path.endswith('README.md'): return 'thread'
        return 'file:' + self.fclass(path)

    def node(self, repo, path, resolution='direct'):
        return (f'{repo}:{path}', self.file_kind(repo, path), resolution)

    def locate(self, repo, path):
        """A path named in one repository: that repository's file, else the one other estate
        repository holding it, else the file a folder move names, else missing."""
        if path in self.files.get(repo, ()): return self.node(repo, path)
        others = sorted(r for r in self.files if r != repo and path in self.files[r])
        if len(others) == 1: return self.node(others[0], path, 'elsewhere')
        for a, b in MOVES:
            if path.startswith(a):
                p2 = b + path[len(a):]
                for r in [repo] + sorted(x for x in self.files if x != repo):
                    if p2 in self.files[r]: return self.node(r, p2, 'moved')
        m = inquiry_text.RECORD.match(path)     # a record's Markdown address, once it is data, or the reverse
        if m:
            hit = self.inquiry(m[1])
            if hit[2] != 'missing': return (hit[0], hit[1], 'moved')
        return (f'{repo}:{path}', 'file:' + self.fclass(path), 'missing')

    def folder_or_file(self, repo, path):
        p = path.rstrip('/')
        if p in self.folders.get(repo, ()) and p not in self.files.get(repo, ()):
            return (f'{repo}:{p}/', 'folder', 'direct')
        return self.locate(repo, p)

    def inquiry(self, i):
        for p in (f'inquiries/{i}.json', f'inquiries/{i}.md'):
            if p in self.files.get('web-tools-private', ()): return self.node('web-tools-private', p)
        return (f'web-tools-private:{p}', 'inquiry', 'missing')

    def proposition(self, i):
        """A proposition by its number, one of its documents (40-2), or the id an older
        record had (propositions/ids.json), else None."""
        if self.proposition_ids is None:
            try: self.proposition_ids = json.loads(self.read('web-tools-private', 'propositions/ids.json') or '{}')
            except ValueError: self.proposition_ids = {}; self.unread += 1
        old = self.proposition_ids.get(i)
        n = str((old[0] if isinstance(old, list) else old) if old else i)
        # 40 or its document 40-2. A dated name such as 20261124-sketch is neither.
        if not re.fullmatch(r'\d+(-\d+)*', n): return None
        n = n.split('-')[0]
        p = f'propositions/{n}.json'
        return (f'web-tools-private:{p}', 'proposition', 'direct' if p in self.files.get('web-tools-private', ()) else 'missing')

    def user_call(self, repo, path):
        for cand in (path, path.replace('user-calls/', 'user-calls/closed/', 1)):
            if cand in self.files.get(repo, ()): return self.node(repo, cand, 'direct' if cand == path else 'moved')
        return (f'{repo}:{path}', 'user-call', 'missing')

    def classify(self, url, repo, srcdir):
        """(target id, target kind, resolution) for a link, or None to skip it."""
        u = url.strip().strip('<>')
        if not u or u.startswith('#') or u.startswith('mailto:'): return None
        m = re.match(r'https?://github\.com/([\w.-]+)/([\w.-]+)/(?:blob|tree|raw)/([^/]+)/([^#?]+)', u)
        if m and m[1] == OWNER:
            r, p = m[2], unquote(m[4]).rstrip('/')
            if r in self.files:
                # A branch name can hold a slash (claude/x), which leaves its second
                # part on the path. main and a commit id cannot, so a path missing there
                # is missing.
                parts = [] if re.fullmatch(r'main|HEAD|[0-9a-f]{7,40}', m[3]) else p.split('/')
                for q in ('/'.join(parts[k:]) for k in range(min(2, len(parts)))):
                    if q in self.files[r] or q in self.folders[r]: p = q; break
                hit = self.folder_or_file(r, p)
                # A link to a full commit id reads the file as it was then, so a
                # file since removed is not a missing target.
                if hit[2] == 'missing' and re.fullmatch('[0-9a-f]{40}', m[3]): return (m[0], 'github-other', 'direct')
                return hit
            return (f'{r}:{p}', 'file:other-repo', 'direct')
        m = re.match(r'https?://github\.com/([\w.-]+)/([\w.-]+)/pull/(\d+)', u)
        if m: return (f'{m[2]}#{m[3]}', 'pr', 'direct')
        m = re.match(r'https?://github\.com/([\w.-]+)/([\w.-]+)/(issues|commit|compare|actions)/', u)
        if m: return (u.split('#')[0], 'github-other', 'direct')
        m = re.match(r'https?://github\.com/([\w.-]+)/([\w.-]+)/?$', u)
        if m: return (m[2], 'repo', 'direct')
        m = re.match(r'https?://raw\.githubusercontent\.com/([\w.-]+)/([\w.-]+)/[^/]+/(.+)', u)
        if m and m[1] == OWNER and m[2] in self.files: return self.locate(m[2], unquote(m[3]))
        m = re.match(r'https?://mehrlander\.github\.io/([\w.-]+)/(.*)', u)
        if m:
            site, rest = m[1], m[2]
            path, _, frag = rest.partition('#')
            q = path.split('?', 1)[1] if '?' in path else ''
            path = path.split('?')[0]
            qf = q + '&' + frag
            if path.endswith(('session.html', 'session-brief.html', 'turn.html')):
                mm = re.search(r'id=([0-9a-f]{8})', frag)
                return (f'session:{mm[1]}' if mm else 'session:?', 'session', 'direct')
            if path.endswith('inquiry.html'):
                mm = re.search(r'id=([\w-]+)', frag)
                return self.inquiry(mm[1]) if mm else None
            if path.endswith('matter.html'):
                mm = re.search(r'id=([\w-]+)', frag)
                return self.proposition(mm[1]) if mm else None
            if path.endswith('user-call.html'):
                mm = re.search(r'src=([\w.-]+/)?([\w.-]+):([^&]+)', frag)
                return self.user_call(mm[2], unquote(mm[3])) if mm and mm[2] in self.files else None
            if path.endswith('branch.html'):
                mm = re.search(r'pr=(\d+)', frag); g = re.search(r'gh=([\w.-]+)/([\w.-]+)', frag)
                if mm and g: return (f'{g[2]}#{mm[1]}', 'pr', 'direct')
                return ('branch:' + unquote(frag)[:80], 'branch', 'direct')
            if path.endswith('toss-render.html'):
                mm = re.search(r'gh=([\w.-]+)/([\w.-]+)(?:@[^:]+)?:([^&]+)', frag)
                if mm and mm[2] in self.files: return self.locate(mm[2], unquote(mm[3]))
                return (u[:100], 'page', 'direct')
            if path.startswith('app'):
                if 'view=program' in qf:
                    mm = re.search(r'program=([\w-]+)', qf); return (f'program:{mm[1] if mm else "?"}', 'program', 'direct')
                if 'tab=policy' in qf:
                    mm = re.search(r'h=([\w-]+)', qf); return (f'policy:{mm[1] if mm else "?"}', 'policy', 'direct')
                mm = re.search(r'view=([\w-]+)', qf)
                return (f'app-view:{mm[1] if mm else "home"}', 'app-view', 'direct')
            if site in self.files: return self.locate(site, path or 'index.html')
            return (u[:100], 'page', 'direct')
        m = re.match(r'https?://claude\.ai/code/(session_\w+)', u)
        if m: return (f'session:{m[1]}', 'session', 'direct')
        m = re.match(r'https?://claude\.ai/chat/([\w-]+)', u)
        if m: return (f'chat:{m[1]}', 'chat', 'direct')
        if re.match(r'https?://claude\.ai/.*artifact/', u): return (u, 'artifact', 'direct')
        if re.match(r'[a-z][a-z0-9+.-]*:', u): return (u.split('#')[0][:120], 'external', 'direct')
        p = unquote(u.split('#')[0].split('?')[0])
        if not p: return None
        full = p.lstrip('/') if p.startswith('/') else posixpath.normpath(posixpath.join(srcdir, p))
        return self.folder_or_file(repo, full)

    def subject(self, s):
        """A note's subject address, by the notes skill's grammar."""
        s = s.strip()
        m = re.fullmatch(r'([\w.-]+)/([\w.-]+)#(\d+)', s)
        if m: return (f'{m[2]}#{m[3]}', 'pr', 'direct')
        m = re.fullmatch(r'([\w.-]+)/([\w.-]+)@(\S+)', s)
        if m: return (f'branch:{m[2]}@{m[3]}', 'branch', 'direct')
        m = re.fullmatch(r'([\w.-]+)/([\w.-]+):(.+)', s)
        if m and m[2] in self.files: return self.locate(m[2], m[3].split(':')[0])
        m = re.fullmatch(r'note:(\w+)|(nm\w{11})', s)
        if m: return (f'note:{m[1] or m[2]}', 'note', 'direct')
        m = re.fullmatch(r'(?:task:)?([\w.-]+/[\w.-]+:)?([\w./-]*tasks/)?([\w-]+-[a-z0-9]{6})', s)
        if m: return (f'task:{m[3]}', 'task', 'direct')
        m = re.fullmatch(r'([\w.-]+)/([\w.-]+)', s)
        if m: return (m[2], 'repo', 'direct')
        if s.startswith('http'): return self.classify(s, 'web-tools-private', 'notes')
        return (s[:100], s.split(':', 1)[0] if ':' in s else 'other', 'direct')

    def edge(self, field, src, skind, tgt, reason, clause=''):
        if tgt is None or tgt[0] == src: return
        self.edges.append((tier_of(field), field, src, skind, tgt[0], tgt[1], tgt[2], reason, clip(clause)))

    # ---------- generated Markdown, by the survey's rule ----------
    def generated(self, repo):
        paths = sorted(p for p in self.files[repo] if p.endswith('.md'))
        out = set()
        r = subprocess.run(['git', '-C', self.repos[repo], 'check-attr', '--stdin', 'edit'],
                           input='\n'.join(paths), capture_output=True, text=True).stdout
        for line in r.split('\n'):
            if line.endswith(': edit: regenerated'): out.add(line.split(': edit:')[0])
        for p in paths:
            if re.search(r'(?i)generated (\S+ )?by|do not (hand-)?edit', self.read(repo, p)[:600]): out.add(p)
        return out

    # ---------- the fields ----------
    def markdown(self):
        for repo in sorted(self.repos):
            gen = self.generated(repo)
            for path in sorted(self.files[repo]):
                src, skind, _ = self.node(repo, path)
                if not path.endswith('.md') and skind != 'inquiry' or path in gen: continue
                text = self.read(repo, path)
                if skind == 'inquiry':
                    try: text = inquiry_text.as_markdown(text)
                    except (KeyError, TypeError, ValueError): self.unread += 1; continue
                body = text
                if text.startswith('---\n') and text.find('\n---', 4) > 0:
                    fm_end = text.find('\n---', 4)
                    tm = re.search(r'^title:\s*(.+)$', text[4:fm_end], re.M)
                    if tm: self.labels[src] = tm[1].strip().strip('"\'')
                    body = text[fm_end + 4:]
                    # The program an inquiry belongs to, by the program's charter.
                    pm = skind == 'inquiry' and re.search(r'^program:[ \t]*["\']?([\w-]+)', text[4:fm_end], re.M)
                    if pm: self.edge('inquiry program', src, skind, self.locate(repo, f'programs/{pm[1]}/README.md'), 'none')
                if src not in self.labels:
                    hm = re.search(r'^#\s+(.+)$', body, re.M)
                    if hm: self.labels[src] = hm[1].strip()
                if skind == 'thread':
                    # A short introduction belongs to its thread. Do not infer
                    # subject memberships from words in the introduction.
                    intro = re.sub(r'^# [^\n]*\n', '', body.lstrip()).strip().split('\n\n', 1)[0]
                    if intro and not intro.startswith(('#', '-', '*', '[', '<', '`')):
                        self.subjects[src] = clip(intro, 320)
                srcdir, section, fence = os.path.dirname(path), '', False
                for line in body.split('\n'):
                    if line.lstrip().startswith('```'): fence = not fence; continue
                    if fence: continue
                    h = re.match(r'(#{1,6})\s+(.*)', line)
                    if h: section = h[2].strip(); continue
                    if skind == 'inquiry':
                        # A record names a proposition by its number, or by the id its wording had
                        # before propositions were numbered, more often than it links one.
                        for m in PROPOSITION.finditer(LINK.sub(' ', line)):
                            tgt = self.proposition(m[1] or m[2])
                            if tgt: self.edge('inquiry names proposition', src, skind, tgt, 'context', clip(line.strip(' -*#')))
                    for m in LINK.finditer(line):
                        if m[1]: continue          # an image embeds; it is not a link
                        tgt = self.classify(m[3], repo, srcdir)
                        if tgt is None: continue
                        clause = ''
                        if skind == 'inquiry' and section.lower() == 'related':
                            field = 'inquiry ## Related'
                            rest = line[m.end():].strip()
                            cm = re.match(r'[:—–-]\s*(\S.*)', rest)
                            reason, clause = ('clause', cm[1]) if cm and len(rest) > 3 else ('none', '')
                        elif skind == 'inquiry': field, reason = 'inquiry prose link', 'context'
                        elif skind == 'thread':
                            field, reason = 'thread manifest link', 'none'
                            # Thread authors name chats. A turn label describes only
                            # that reference, not every topic of the session.
                            if tgt[1] == 'chat' and m[2].strip():
                                self.labels.setdefault(tgt[0], clip(m[2]))
                            if tgt[1] == 'session' and m[2].strip():
                                reason, clause = 'context', m[2].strip()
                        elif skind == 'task': field, reason = 'task body link', 'context'
                        else:
                            field, reason = 'Markdown link', 'context'
                            # The author's words describe the link from this page.
                            # A different page may cite the same item for another reason.
                            label = m[2].strip()
                            if label and label not in (m[3], tgt[0], posixpath.basename(tgt[0])):
                                clause = label
                        self.edge(field, src, skind, tgt, reason, clause)

    def user_calls(self):
        if 'web-tools-private' not in self.repos: return
        for path in sorted(self.files['web-tools-private']):
            if self.file_kind('web-tools-private', path) != 'user-call': continue
            try: d = json.loads(self.read('web-tools-private', path))
            except ValueError: self.unread += 1; continue
            if not isinstance(d, dict): continue
            src = f'web-tools-private:{path}'
            self.labels[src] = clip(d.get('name') or d.get('question') or d.get('id') or path, 160)
            rid = ''
            for ir in str(d.get('inquiry_record') or '').replace(';', ',').split(','):
                ir = ir.strip()
                if not ir: continue
                # "id#3,4,5" names three clauses of one inquiry.
                if rid and ir.isdigit(): frag = ir
                else: rid, _, frag = ir.partition('#')
                self.edge('user-call inquiry_record', src, 'user-call', self.inquiry(re.sub(r'\.(md|json)$', '', rid).split('/')[-1]),
                          'clause' if frag else 'none', frag)
            mats = d.get('materials') or []
            for mt in (mats if isinstance(mats, list) else [mats]):
                u = (mt.get('ref') or mt.get('url') or mt.get('href') or mt.get('path')) if isinstance(mt, dict) else mt
                if not isinstance(u, str) or not u: continue
                m2 = re.fullmatch(r'([\w.-]+)/([\w.-]+)(?:@[^:]+)?:([^:#]+)(?::\d+(?:-\d+)?)?', u)
                if m2 and m2[2] in self.files: t = self.locate(m2[2], m2[3])
                elif m2: t = (u, 'file:other-repo', 'direct')
                else:
                    m3 = re.fullmatch(r'([\w.-]+)/([\w.-]+)#(\d+)', u)
                    t = (f'{m3[2]}#{m3[3]}', 'pr', 'direct') if m3 else self.classify(u, 'web-tools-private', 'user-calls')
                why = (mt.get('label') or mt.get('note') or mt.get('why') or '') if isinstance(mt, dict) else ''
                self.edge('user-call materials', src, 'user-call', t, 'clause' if why else 'none', why)

    def notes(self):
        if 'notes/notes.jsonl' not in self.files.get('web-tools-private', ()): return
        for line in self.read('web-tools-private', 'notes/notes.jsonl').split('\n'):
            if not line.strip(): continue
            try: n = json.loads(line)
            except ValueError: self.unread += 1; continue
            src = f'note:{n.get("id")}'
            # The note's text is each edge's clause, so the label names the note instead.
            self.labels[src] = ('Note, ' + str(n.get('at') or '')[:10]).rstrip(', ')
            if n.get('about'): self.edge('note about', src, 'note', self.subject(n['about']), 'clause', n.get('text'))
            f = n.get('finding') or {}
            for s in f.get('subjects') or []:
                if s != n.get('about'):
                    self.edge('note finding.subjects', src, 'note', self.subject(s),
                              'clause' if f.get('why') else 'none', f.get('why') or '')

    def finds(self):
        if 'lists/finds.json' not in self.files.get('web-tools-private', ()): return
        d = json.loads(self.read('web-tools-private', 'lists/finds.json'))
        for it in d.get('items', []):
            src = f'find:{it.get("id")}'
            self.labels[src] = clip(it.get('text') or it.get('cue') or it.get('id'), 160)
            cue = re.sub(r'\*\*', '', it.get('cue') or '')
            if it.get('session'): self.edge('find session', src, 'find', (f'session:{it["session"]}', 'session', 'direct'), 'none')
            for h in it.get('hits') or []:
                u = h.get('url') if isinstance(h, dict) else h
                if not u: continue
                self.edge('find hits', src, 'find', self.classify(u, 'web-tools-private', 'lists'),
                          'clause' if cue else 'none', cue)

    def registries(self):
        if 'docs/registries.csv' not in self.files.get('web-tools', ()): return
        for reg in csv.DictReader(io.StringIO(self.read('web-tools', 'docs/registries.csv'))):
            path = reg['path']
            if path not in self.files['web-tools']: continue
            keycol = reg['key'].split('+')[0]
            rdir = os.path.dirname(path)
            for row in csv.DictReader(io.StringIO(self.read('web-tools', path))):
                key = row.get(keycol) or next(iter(row.values()), '') or ''
                kp = key if key in self.files['web-tools'] else None
                src, skind = (self.node('web-tools', kp)[:2]) if kp else (f'{reg["id"]}:{key}', f'row:{reg["id"]}')
                for col, val in row.items():
                    if col == keycol or not val or not isinstance(val, str): continue
                    for tok in sorted(set(PATHISH.findall(val))):
                        tok2 = tok.rstrip('/')
                        for cand in (tok2, posixpath.normpath(posixpath.join(rdir, tok2))):
                            if cand in self.files['web-tools'] and cand != kp:
                                self.edge(f'registry {reg["id"]}.{col}', src, skind, self.node('web-tools', cand), 'typed'); break

    def code_map(self):
        if 'data/code-map/web-tools.json' not in self.files.get('web-tools', ()): return
        cm = json.loads(self.read('web-tools', 'data/code-map/web-tools.json'))
        for e in cm['edges']:
            s = self.node('web-tools', e['from'])
            t = self.node('web-tools', e['to']) if e['to'] in self.files['web-tools'] else self.locate('web-tools', e['to'])
            self.edge(f'code-map {e["kind"]}', s[0], s[1], t, 'typed')
        for f in cm['files']:
            s = self.node('web-tools', f['path'])
            for r in f.get('reads') or []:
                self.edge('code-map reads', s[0], s[1], self.locate('web-tools', r), 'typed')

    def lineage(self):
        if 'data/design/lineage/pipeline.csv' not in self.files.get('budget-drs', ()): return
        for row in csv.DictReader(io.StringIO(self.read('budget-drs', 'data/design/lineage/pipeline.csv'))):
            s = self.node('budget-drs', row['script'])
            for col in ('inputs', 'outputs'):
                for t in (row.get(col) or '').split(';'):
                    t = t.strip().lstrip('~')
                    if t: self.edge(f'lineage {col}', s[0], s[1], self.folder_or_file('budget-drs', t), 'typed')

    def name_chats(self):
        # A catalog entry can name an existing node. It adds no membership.
        if 'chron/chat-catalog.json' not in self.files.get('home', ()): return
        try:
            rows = json.loads(self.read('home', 'chron/chat-catalog.json'))
        except ValueError:
            self.unread += 1
            return
        if not isinstance(rows, list): return
        wanted = {e[4] for e in self.edges if e[5] == 'chat'} - self.labels.keys()
        for row in rows:
            if not isinstance(row, dict) or not isinstance(row.get('title'), str): continue
            match = re.fullmatch(r'https://claude\.ai/chat/([\w-]+)', str(row.get('url', '')))
            if match and 'chat:' + match[1] in wanted and row['title'].strip():
                self.labels.setdefault('chat:' + match[1], clip(row['title']))

    def build(self):
        self.markdown(); self.user_calls(); self.notes(); self.finds()
        self.registries(); self.code_map(); self.lineage()
        self.name_chats()
        self.edges.sort()
        return self.edges

    def unlinked(self, edges):
        """The files of the five indexed classes that no edge has at either end."""
        linked = {e[2] for e in edges} | {e[4] for e in edges if e[6] != 'missing'}
        return [(repo, path) for repo, files in sorted(self.files.items()) for path in sorted(files)
                if self.fclass(path) in ('md', 'script', 'html', 'csv', 'json')
                and not path.startswith(OUT_REL + '/') and f'{repo}:{path}' not in linked]

    def contained(self, edges):
        """Tier 4: the nearest folder README.md above each unlinked file, short of the root."""
        out = []
        for repo, path in self.unlinked(edges):
            d = os.path.dirname(path)
            if d and os.path.basename(path) == 'README.md': d = os.path.dirname(d)
            while d and f'{d}/README.md' not in self.files[repo]: d = os.path.dirname(d)
            if d:
                src, dst = self.node(repo, f'{d}/README.md'), self.node(repo, path)
                out.append((4, FOLDER, src[0], src[1], dst[0], dst[1], dst[2], 'none', ''))
        return sorted(out)


# ---------- outputs ----------
def url_of(node, kind):
    repo, _, path = node.partition(':')
    if kind == 'inquiry': return SITE + 'pages/inquiry.html#id=' + os.path.splitext(os.path.basename(path))[0]
    if kind == 'user-call': return SITE + f'pages/user-call.html#src={OWNER}/{repo}:{path}'
    if kind.startswith('file:') or kind in ('task', 'thread'):
        return f'https://github.com/{OWNER}/{repo}/blob/main/{path}'
    return ''


def backlinks(edges, labels, kind):
    """Per target id of one kind, the sources that link to it, one entry per source and field."""
    groups = collections.OrderedDict()
    for tier, field, src, skind, tgt, tkind, res, reason, clause in edges:
        if tkind != kind or res == 'missing': continue
        tid = os.path.splitext(os.path.basename(tgt.split(':', 1)[1]))[0] if kind in ('inquiry', 'proposition') else tgt
        if src == tgt: continue
        g = groups.setdefault(tid, collections.OrderedDict())
        k = (src, field)
        if k in g: g[k]['n'] += 1; g[k]['c'] = g[k]['c'] or clause; continue
        g[k] = {'s': src, 'k': skind, 'l': labels.get(src, ''), 'u': url_of(src, skind),
                'f': field, 't': tier, 'c': clause, 'n': 1}
    return {tid: sorted(g.values(), key=lambda e: (e['t'], e['k'], e['l'] or e['s'], e['f']))
            for tid, g in sorted(groups.items())}


def explorer(est, edges, contained, refs, skipped):
    """One atomic read for Map. Integer endpoints keep repeated paths out of link rows."""
    nodes, ids, links = [], {}, []
    def index(key, kind):
        if key not in ids:
            ids[key] = len(nodes)
            nodes.append([key, kind, clip(est.labels.get(key))])
        return ids[key]
    for tier, field, src, sk, dst, dk, resolution, _, clause in edges:
        links.append([index(src, sk), index(dst, dk), tier, field, resolution, clause])
    isolated = [index(*est.node(repo, path)[:2]) for repo, path in est.unlinked(edges)]
    folders = [[index(e[2], e[3]), index(e[4], e[5])] for e in contained]
    dates = {r: subprocess.check_output(['git', '-C', p, 'log', '-1', '--format=%ct'],
                                        text=True).strip() for r, p in sorted(est.repos.items())}
    return dict(schema='connected-web-map/1', refs=refs, skipped=skipped, dates=dates,
                nodes=nodes, links=links, isolated=isolated, folders=folders, subjects=est.subjects)


def write(out, est, edges, contained, refs, skipped):
    snapshot = os.path.join(out, 'explore.json')
    os.makedirs(out, exist_ok=True)
    with open(snapshot, 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(explorer(est, edges, contained, refs, skipped), fh, ensure_ascii=False, separators=(',', ':'))
        fh.write('\n')
    os.makedirs(os.path.join(out, 'backlinks'), exist_ok=True)
    def csv_out(name, header, rows):
        with open(os.path.join(out, name), 'w', newline='', encoding='utf-8') as fh:
            w = csv.writer(fh, lineterminator='\n'); w.writerow(header); w.writerows(rows)
    csv_out('edges.csv', ['tier', 'field', 'source', 'source_kind', 'target', 'target_kind', 'resolution', 'reason', 'clause'], edges + contained)
    miss = collections.OrderedDict()
    for e in edges:
        if e[6] != 'missing': continue
        m = miss.setdefault((e[4], e[1]), [0, []])
        m[0] += 1
        if e[2] not in m[1] and len(m[1]) < 3: m[1].append(e[2])
    csv_out('unresolved.csv', ['target', 'field', 'edges', 'first_sources'],
            [[t, f, n, ';'.join(s)] for (t, f), (n, s) in sorted(miss.items())])
    for kind in ('inquiry', 'proposition'):
        with open(os.path.join(out, 'backlinks', kind + '.json'), 'w', encoding='utf-8') as fh:
            json.dump({'schema': 'connected-web-backlinks/1', 'kind': kind, 'refs': refs, 'targets': backlinks(edges, est.labels, kind)},
                      fh, ensure_ascii=False, separators=(',', ':'), sort_keys=False)
            fh.write('\n')
    with open(os.path.join(out, 'summary.json'), 'w', encoding='utf-8') as fh:
        json.dump(summary(edges + contained, refs, skipped, est.unread), fh, ensure_ascii=False, indent=1)
        fh.write('\n')


def summary(edges, refs, skipped, unread=0):
    """`unread` counts the records left out because their JSON does not parse.
    The workflow publishes the index and then fails on it, so one broken record
    neither passes unseen nor holds back the rest."""
    by_tier = collections.Counter(e[0] for e in edges)
    by_field = collections.Counter((e[0], e[1]) for e in edges)
    res = collections.Counter(e[6] for e in edges)
    return {'schema': 'connected-web-summary/1', 'record': 'inquiries/connected-web-0o5clv.json',
            'refs': refs, 'skipped': skipped, 'unread': unread, 'edges': len(edges),
            'tiers': {str(t): by_tier[t] for t in sorted(by_tier)},
            'resolution': dict(sorted(res.items())),
            'fields': [{'tier': t, 'field': f, 'edges': n} for (t, f), n in sorted(by_field.items())]}


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--repo', action='append', default=[], metavar='NAME=PATH',
                    help='a checkout to read; default: web-tools here, and web-tools-private, home, budget-drs beside it')
    ap.add_argument('--write', action='store_true', help='write the index into web-tools-private')
    ap.add_argument('--out', help=f'write here instead of <web-tools-private>/{OUT_REL}')
    a = ap.parse_args()
    repos = {'web-tools': HERE}
    for name in ('web-tools-private', 'home', 'budget-drs'):
        repos[name] = os.path.join(os.path.dirname(HERE), name)
    repos.update(dict(x.split('=', 1) for x in a.repo))
    skipped = sorted(r for r, p in repos.items() if not os.path.isdir(os.path.join(p, '.git')) and not os.path.isfile(os.path.join(p, '.git')))
    repos = {r: os.path.abspath(p) for r, p in repos.items() if r not in skipped}
    for r in skipped: print(f'connected-web: no checkout for {r}; skipped', file=sys.stderr)
    est = Estate(repos)
    edges = est.build()
    contained = est.contained(edges)
    refs = {r: subprocess.run(['git', '-C', p, 'rev-parse', '--short=9', 'HEAD'], capture_output=True, text=True).stdout.strip()
            for r, p in sorted(repos.items())}
    s = summary(edges + contained, refs, skipped, est.unread)
    if est.unread: print(f'connected-web: {est.unread} record(s) could not be read and are left out', file=sys.stderr)
    print(f"{s['edges']} edges: " + ', '.join(f'tier {t} {n}' for t, n in s['tiers'].items())
          + '; ' + ', '.join(f'{k} {n}' for k, n in s['resolution'].items()))
    for f in s['fields']: print(f"  {f['tier']}  {f['edges']:>6}  {f['field']}")
    if a.write or a.out:
        if not a.out and 'web-tools-private' not in repos: sys.exit('connected-web: --write needs a web-tools-private checkout')
        out = a.out or os.path.join(repos['web-tools-private'], OUT_REL)
        write(out, est, edges, contained, refs, skipped)
        print(f'wrote {out}')


if __name__ == '__main__':
    main()
