#!/usr/bin/env python3
"""Which sessions opened each Markdown file, by day, from the session records,
as one JSON data file for the Map's Docs → Growth tab.

Reads every record under `sessions/` in the private session store (at a git
ref, through `git cat-file`, so the store's working tree is never touched) and
counts, for each Markdown file of each named repo, the sessions that OPENED it
and, apart, the sessions it was IN CONTEXT for at startup. The two are never
added: a CLAUDE.md loaded into every session has not been read by each.

A session opened a file when one of its calls, its subagents' included, did,
or, for a record that kept no calls, when its own `files` tally marks it read:

    tool    the Read tool, a GitHub MCP file read, or a WebFetch of the file
    shell   a command that reads it: cat, head, tail, sed (not sed -i), awk,
            less, more, nl, grep, egrep, rg, diff, bat or git show, never a
            search pattern or a redirect's target
    skill   the Skill tool, which loads a skill's SKILL.md without a file tool

    python3 python/doc-reads.py ../web-tools-private --ref origin/main \\
        --repo mehrlander/web-tools=. --repo mehrlander/home=../home \\
        -o ../web-tools-private/state/doc-reads.json

A path is found however the session reached it: a checkout (`/home/user/<repo>/`),
raw.githubusercontent.com or a GitHub blob link, the plugin marketplace's clone,
or the plugin cache, which a repo carrying `.claude-plugin/marketplace.json`
maps back through each plugin's `source`. A copy a build writes from a source
(`node/build/vendor-docs.mjs`'s VENDORED) counts for its source. History follows
renames, so a read of `docs/SURFACING.md` counts for `docs/CONVERSATION.md`. A
relative path counts when the command's own `cd` or `git -C` places it, or when
exactly one repo has ever held that path; otherwise it is not attributed.

Per repository and file, `opened` and `context` each hold one day per session,
as days after `from`, the first record's day: the day the session first opened
the file, or the session's day for context. `via` counts the opening sessions by
route and `basis` the context sessions by how the record knows (`receipt` or
`reconstructed`).

Records are archived out of the store, so counting its records alone lowers the
past. With `--keep REF`, the run reads its last output at that ref, and beside
it `measure-sessions/doc-reads.json`, which holds:

    sessions   what each session opened and had in context. A session still in
               the store is recounted; one that has left keeps its last entry
    totals     whole outputs written before `sessions` existed. Their counts
               name no session, so a file's day takes the larger of the total
               and the recount, never their sum

A file that takes a day from a total carries `kept`, and its counts are floors:
a session recorded after the total was written may be missing. Where a total
cannot say how such a file's sessions opened it, `via` counts them as `unknown`.
The output's own `kept` says how much of it rests on totals. The updated
`measure-sessions/doc-reads.json` is written beside the output. `--restore
COMMIT` adds the output at COMMIT to `totals` and rewrites both files from what
they hold, reading no records; without `--repo`, a file renamed since stays
under both names until the next run. Paths are POSIX throughout, since the records are, whatever
platform runs this. The output is private by construction, since it is derived
from the records, so it belongs in the store, never in a public repo; the
Lenovo daemon refreshes it there daily (web-tools-private
sessions/tools/doc_reads.py).
"""
import argparse, hashlib, json, os, posixpath, re, shlex, shutil, subprocess, sys, threading, time
from collections import Counter, defaultdict
from datetime import date, timedelta

RECORD = re.compile(r'^sessions/\d{4}/\d{2}/[^/]+\.json$')
READERS = {'cat', 'head', 'tail', 'sed', 'awk', 'less', 'more', 'nl', 'grep', 'egrep', 'rg', 'diff', 'bat'}
# Readers whose first argument is a pattern or a script, not a file.
SCRIPTED = {'sed', 'awk', 'grep', 'egrep', 'rg'}
SEGMENT = re.compile(r'&&|\|\||;|\||\n')
HEREDOC = re.compile(r'''<<-?\s*(['"]?)(\w+)\1[^\n]*\n.*?\n\s*\2\s*(?=\n|$)''', re.S)
MD = re.compile(r'''[^\s'"`<>|;&(){}=]+\.md\b''')

NO_WINDOW = getattr(subprocess, 'CREATE_NO_WINDOW', 0)
_SUBPROCESS_KW = {'creationflags': NO_WINDOW} if os.name == 'nt' and NO_WINDOW else {}
GIT_RETRIES = 3
GIT_RETRY_DELAY = 1.0


def _find_git_bin():
    """Prefer mingw64/mingw32 git.exe on Windows to bypass the cmd/git.exe shim."""
    if os.name == 'nt':
        candidates = [r'C:\Program Files\Git\mingw64\bin\git.exe']
        which = shutil.which('git')
        if which:
            base = os.path.dirname(os.path.dirname(os.path.realpath(which)))
            candidates.extend([
                os.path.join(base, 'mingw64', 'bin', 'git.exe'),
                os.path.join(base, 'mingw32', 'bin', 'git.exe'),
            ])
        for cand in candidates:
            if os.path.isfile(cand):
                return cand
    return 'git'


GIT_BIN = _find_git_bin()
GIT_PREFIX = [GIT_BIN, '--no-optional-locks', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false']


def _format_returncode(rc):
    """Format an exit code, appending 32-bit unsigned hex for negative or NTSTATUS values."""
    if rc < 0 or rc > 0xFFFF:
        return f'{rc} (0x{rc & 0xFFFFFFFF:08X})'
    return str(rc)


def git(repo, *args):
    """Run a read-only Git command, retrying transient failures and reporting exit codes."""
    cmd = [*GIT_PREFIX, '-C', repo, *args]
    for attempt in range(1, GIT_RETRIES + 1):
        r = subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True, **_SUBPROCESS_KW)
        if r.returncode == 0:
            return r.stdout.decode('utf-8', 'replace')
        if attempt < GIT_RETRIES:
            time.sleep(GIT_RETRY_DELAY * attempt)
    err = r.stderr.decode('utf-8', 'replace').strip()
    detail = err[:400] if err else '(empty stderr)'
    sys.exit(f"git -C {repo} {' '.join(args)} (rc={_format_returncode(r.returncode)}): {detail}")


def shown(repo, ref, path):
    """One file's text at a ref, or None where the ref has no such file."""
    r = subprocess.run([*GIT_PREFIX, '-C', repo, 'show', f'{ref}:{path}'],
                       stdin=subprocess.DEVNULL, capture_output=True, **_SUBPROCESS_KW)
    return r.stdout.decode('utf-8', 'replace') if r.returncode == 0 else None


class Repo:
    """One repo's Markdown as it has ever been named, and the ways a session
    can spell a path inside it."""

    def __init__(self, full, clone, branch):
        self.full, self.short = full, full.split('/')[-1]
        owner = full.split('/')[0]
        self.alias, self.ever = {}, set()
        # Newest first, as python/doc-growth.py reads it: a rename is met
        # before the commits that used the old path, so `alias` maps every
        # earlier path to the file's current one.
        fields = iter(git(clone, 'log', '--format=', '--name-status', '-z', '-M', branch).split('\0'))
        for how in fields:
            if not how:
                continue
            old = new = next(fields)
            if how.startswith('R'):
                new = next(fields)
                if new.endswith('.md'):
                    self.alias[old] = self.alias.get(new, new)
                    self.ever.update((old, new))
            elif new.endswith('.md'):
                self.ever.add(new)
        self.ever.update(p for p in git(clone, 'ls-tree', '-r', '-z', '--name-only', branch).split('\0')
                         if p.endswith('.md'))
        self.copies = {}
        vendored = shown(clone, branch, 'node/build/vendor-docs.mjs') or ''
        m = re.search(r'VENDORED\s*=\s*\[([^\]]*)\]', vendored)
        for name in re.findall(r"'([^']+)'", m.group(1) if m else ''):
            self.copies[f'skills/default/{name}'] = f'docs/{name}'
        e = re.escape
        self.roots = [(re.compile(e(f'/home/user/{self.short}/')), ''),
                      (re.compile(e(f'raw.githubusercontent.com/{owner}/{self.short}/') + r'[^/\s]+/'), ''),
                      (re.compile(e(f'github.com/{owner}/{self.short}/blob/') + r'[^/\s]+/'), '')]
        self.plugins = {}
        try:
            market = json.loads(shown(clone, branch, '.claude-plugin/marketplace.json') or '')
            name = market['name']
            self.roots.append((re.compile(e(f'.claude/plugins/marketplaces/{name}/')), ''))
            for p in market.get('plugins', []):
                src = p['source'].removeprefix('./').rstrip('/')
                pre = src + '/' if src and src != '.' else ''
                self.plugins[p['name']] = pre
                self.roots.append((re.compile(e(f'.claude/plugins/cache/{name}/{p["name"]}/') + r'[^/\s]+/'), pre))
        except (KeyError, ValueError):
            pass

    def canon(self, rel):
        """The file's current path, or None for a path this repo never held."""
        rel = posixpath.normpath(rel).lstrip('/') if rel else ''
        if rel not in self.ever:
            return None
        rel = self.alias.get(rel, rel)
        return self.copies.get(rel, rel)

    def locate(self, text):
        """The repo path an absolute path or URL names, if it is in this repo."""
        for pat, pre in self.roots:
            m = pat.search(text)
            if m:
                return self.canon(pre + text[m.end():].split('#')[0].split('?')[0])
        return None


def resolve(repos, token, base):
    """(repo, path) for one path as a command or tool spelled it."""
    if token.startswith('~/'):
        token = '/root/' + token[2:]
    if not token.startswith('/') and '://' not in token and base:
        token = posixpath.normpath(posixpath.join(base, token))
    for r in repos:
        p = r.locate(token)
        if p:
            return r, p
    if token.startswith('/') or '://' in token:
        return None
    hits = [(r, r.canon(token)) for r in repos if r.canon(token)]
    return hits[0] if len(hits) == 1 else None


def shell_reads(repos, cmd):
    """The files a shell command reads: segment by segment, a segment led by a
    reading command, each path not written by a redirect, against the
    directory the command's own `cd` or `git -C` names."""
    out, base = [], None
    # A heredoc's body is a file being written or a script being run; its
    # lines are not commands.
    cmd = HEREDOC.sub('', cmd)
    for seg in SEGMENT.split(cmd):
        try:
            words = shlex.split(seg)
        except ValueError:
            words = seg.strip().split()
        while words and (re.match(r'^\w+=', words[0]) or words[0] in ('sudo', 'command', 'nohup')):
            words = words[1:]
        if not words:
            continue
        if words[0] in ('cd', 'pushd') and len(words) > 1:
            d = words[1].strip('\'"')
            base = d if d.startswith('/') else posixpath.normpath(posixpath.join(base, d)) if base else None
            continue
        here = base
        if words[0] == 'git':
            if '-C' in words[:-1]:
                d = words[words.index('-C') + 1].strip('\'"')
                here = d if d.startswith('/') else here
            if 'show' not in words:
                continue
            for w in words:
                if ':' in w and w.endswith('.md') and not w.startswith('/'):
                    out.append((w.split(':', 1)[1], here))
            continue
        if words[0] not in READERS or (words[0] == 'sed' and any(w.startswith('-i') for w in words)):
            continue
        # `skip` drops the word after a redirect (a file written) or after
        # -e or -f (a pattern given as an option, so no positional one follows).
        skip = False
        script = words[0] in SCRIPTED and not any(w in ('-e', '-f', '--regexp', '--file') for w in words)
        for w in words[1:]:
            if w in ('>', '>>', '-e', '-f', '--regexp', '--file') or w.startswith('>'):
                skip = True
                continue
            if skip:
                skip = False
                continue
            if script and not w.startswith('-'):
                script = False
                continue
            for m in MD.finditer(w):
                tok = m.group(0)
                if '*' not in tok:
                    out.append((tok, here))
    return out


def skill_file(repos, name):
    """The SKILL.md a Skill call loaded: `plugin:name` from that plugin's
    source; a bare name from a repo's own .claude/skills, else from the one
    plugin that carries it, since a plugin skill and its local twin count as one."""
    if ':' in name:
        plugin, n = name.split(':', 1)
        for r in repos:
            if plugin in r.plugins:
                p = r.canon(f'{r.plugins[plugin]}{n}/SKILL.md')
                if p:
                    return r, p
        return None
    local = [(r, r.canon(f'.claude/skills/{name}/SKILL.md')) for r in repos]
    local = [x for x in local if x[1]]
    if len(local) == 1:
        return local[0]
    for r in repos:
        for pre in r.plugins.values():
            p = r.canon(f'{pre}{name}/SKILL.md')
            if p:
                return r, p
    return None


def opened(repos, rec):
    """{(repo, path): (channel, day)} for one record: the first call that
    opened each file, and how."""
    seen = {}
    day0 = rec.get('day') or (rec.get('started') or '')[:10]

    def hit(found, how, at):
        if found and found not in seen:
            seen[found] = (how, (at or day0)[:10])

    for c in rec.get('calls') or []:
        n, a, at = c.get('name') or '', c.get('arg') or '', c.get('at')
        inp = c.get('input') if isinstance(c.get('input'), dict) else {}
        if n == 'Read':
            hit(resolve(repos, inp.get('file_path') or a, None), 'tool', at)
        elif n == 'WebFetch':
            hit(resolve(repos, inp.get('url') or a, None), 'tool', at)
        elif n.endswith('get_file_contents'):
            full = inp.get('owner', '') + '/' + inp.get('repo', '') if inp.get('repo') else ''
            path = inp.get('path') or a
            if not path.endswith('.md'):
                continue
            if full:
                r = next((r for r in repos if r.full == full), None)
                hit(r and r.canon(path) and (r, r.canon(path)), 'tool', at)
            else:
                hit(resolve(repos, path, None), 'tool', at)
        elif n == 'Bash':
            for tok, base in shell_reads(repos, inp.get('command') or a):
                hit(resolve(repos, tok, base), 'shell', at)
        elif n == 'Skill':
            m = re.search(r'"skill"\s*:\s*"([^"]+)"', a)
            name = inp.get('skill') or (m.group(1) if m else a.strip())
            if name:
                hit(skill_file(repos, name), 'skill', at)
    # The record's own file tally covers a record whose calls were not kept.
    for key, use in (rec.get('files') or {}).items():
        if isinstance(use, dict) and use.get('read'):
            short, _, rel = key.partition('/')
            r = next((r for r in repos if r.short == short), None)
            hit(r and r.canon(rel) and (r, r.canon(rel)), 'tool', None)
    return seen


def in_context(repos, rec):
    """{(repo, path): basis} for the repo files in context before the session's
    first turn. The basis says how the record knows: `receipt` when the hook
    that injected the file stated what it supplied, `reconstructed` when a
    walk of the filesystem stands in for a loader nothing observes."""
    out = {}
    for e in rec.get('startup_context') or []:
        short, _, rel = str(e.get('path', '') if isinstance(e, dict) else e).partition('/')
        r = next((r for r in repos if r.short == short), None)
        if r and r.canon(rel):
            out.setdefault((r, r.canon(rel)), (e.get('basis') if isinstance(e, dict) else None) or 'reconstructed')
    return out


class ShardError(Exception):
    pass


def splice(rows, at, n, new, what):
    if at < 0 or n < 0 or at + n > len(rows):
        raise ShardError(f'op out of range on {what}: at {at} del {n} of {len(rows)}')
    rows[at:at + n] = new


def patched(row, patch, what):
    """A new row: `row` with a patch op's `patch` applied."""
    if not set(patch) <= {'drop', 'set', 'lists', 'keys'}:
        raise ShardError(f"unknown patch on {what}: {', '.join(sorted(patch))}")
    out = dict(row)
    for k in patch.get('drop', ()):
        if k not in out:
            raise ShardError(f'patch on {what} drops {k}, which the row lacks')
        del out[k]
    out.update(patch.get('set', {}))
    for k, ops in patch.get('lists', {}).items():
        if not isinstance(out.get(k, []), list):
            raise ShardError(f'patch on {what} edits {k}, which is not a list')
        out[k] = list(out.get(k, []))
        for at, n, new in ops:
            splice(out[k], at, n, new, f'{what}.{k}')
    if 'keys' in patch:
        if sorted(patch['keys']) != sorted(out):
            raise ShardError(f'patch on {what} orders keys the row does not have')
        out = {k: out[k] for k in patch['keys']}
    return out


def apply_op(rows, op, field):
    if set(op) == {'at', 'del', 'rows'}:
        splice(rows, op['at'], op['del'], op['rows'], field)
    elif set(op) == {'at', 'id', 'patch'}:
        at = op['at']
        if not 0 <= at < len(rows) or rows[at].get('id') != op['id']:
            raise ShardError(f"patch on {field} at {at} of {len(rows)} does not find row {op['id']}")
        rows[at] = patched(rows[at], op['patch'], f"{field} {op['id']}")
    else:
        raise ShardError(f"unknown op on {field}: {', '.join(sorted(op))}")


def assemble(head, read):
    """The full record of a sharded head (format "sharded/1"), its shards read
    through `read(path)` -> bytes or None; any other record as read. Mirrors
    web-tools-private sessions/tools/shards.py (assemble_state, apply_ops,
    patched, full_record), which owns the format."""
    if not (isinstance(head, dict) and head.get('format') == 'sharded/1'
            and isinstance(head.get('shards'), list)):
        return head
    state = {}
    for entry in head['shards']:
        raw = read(entry['path'])
        if raw is None:
            raise ShardError(f"missing shard {entry['path']}")
        if hashlib.sha256(raw).hexdigest() != entry['sha256']:
            raise ShardError(f"shard {entry['path']} does not match its sha256")
        for field, ops in json.loads(raw.decode('utf-8'))['ops'].items():
            rows = state.setdefault(field, [])
            for op in ops:
                apply_op(rows, op, field)
    return {k: head[k] if k in head else state.get(k, []) for k in head['keys']}


def shard_reader(store, ref):
    """Paths at `ref` through a second `cat-file --batch`, opened on first use:
    the records' batch is already fed in one stream."""
    proc = None

    def read(path):
        nonlocal proc
        if proc is None:
            proc = subprocess.Popen([*GIT_PREFIX, '-C', store, 'cat-file', '--batch'],
                                    stdin=subprocess.PIPE, stdout=subprocess.PIPE, **_SUBPROCESS_KW)
        proc.stdin.write(f'{ref}:{path}\n'.encode())
        proc.stdin.flush()
        header = proc.stdout.readline()
        if header.endswith(b'missing\n'):
            return None
        body = proc.stdout.read(int(header.split()[2]))
        proc.stdout.read(1)
        return body
    read.close = lambda: proc and (proc.stdin.close(), proc.wait())
    return read


def records(store, ref, skipped):
    """Every record at `ref`; the path of one that cannot be read goes on `skipped`."""
    paths = [p for p in git(store, 'ls-tree', '-r', '-z', '--name-only', ref, 'sessions').split('\0')
             if RECORD.match(p)]
    proc = subprocess.Popen([*GIT_PREFIX, '-C', store, 'cat-file', '--batch'],
                            stdin=subprocess.PIPE, stdout=subprocess.PIPE, **_SUBPROCESS_KW)

    # Fed from a thread, as python/doc-growth.py does: the batch outgrows a
    # pipe buffer long before it ends.
    def feed():
        proc.stdin.write(''.join(f'{ref}:{p}\n' for p in paths).encode())
        proc.stdin.close()
    threading.Thread(target=feed, daemon=True).start()
    shards = shard_reader(store, ref)
    for p in paths:
        header = proc.stdout.readline().split()
        body = proc.stdout.read(int(header[2]))
        proc.stdout.read(1)
        try:
            rec = assemble(json.loads(body), shards)
        except (ValueError, ShardError) as e:
            print(f'skipped unreadable record {p}: {e}', file=sys.stderr)
            skipped.append(p)
            continue
        yield rec
    proc.wait()
    shards.close()


OUTPUT, LEDGER = 'state/doc-reads.json', 'state/measure-sessions/doc-reads.json'


def kept_at(store, ref):
    """The sessions and totals kept at `ref`. A store that has no
    measure-sessions file yet has its last output as the one total."""
    has = git(store, 'ls-tree', '-z', '--name-only', ref, '--', OUTPUT, LEDGER).split('\0')
    if LEDGER in has:
        return json.loads(git(store, 'show', f'{ref}:{LEDGER}'))
    return {'sessions': {}, 'totals': [json.loads(git(store, 'show', f'{ref}:{OUTPUT}'))] if OUTPUT in has else []}


def contribution(repos, rec, day):
    """What one session adds: {day, opened: {repo:path: [day, route]},
    context: {repo:path: basis}}."""
    return {'day': day,
            'opened': {f'{r.full}:{p}': [d, how] for (r, p), (how, d) in opened(repos, rec).items()},
            'context': {f'{r.full}:{p}': basis for (r, p), basis in in_context(repos, rec).items()}}


def merge_sessions(now, before, counted):
    """(every session, how many have left the store). A session's files in a
    repo this run does not count stay as they were."""
    gone = {k: v for k, v in before.items() if k not in now}
    for sid in now.keys() & before.keys():
        for part in ('opened', 'context'):
            for key, v in before[sid][part].items():
                if key.split(':', 1)[0] not in counted:
                    now[sid][part].setdefault(key, v)
    return {**gone, **now}, len(gone)


class Tally:
    """One file's sessions by day: `known` by route or basis, `bare` those taken
    from a total, whose routes `pool` holds without their days."""

    def __init__(self):
        self.known, self.bare, self.pool, self.kept = defaultdict(Counter), Counter(), Counter(), False

    def days(self):
        return Counter({d: sum(c.values()) for d, c in self.known.items()}) + self.bare

    def raise_to(self, was, pool, as_of):
        """Take the larger count of each day up to `as_of`, when the total `was`
        is larger on any."""
        mine = self.days()
        if all(mine[d] >= n for d, n in was.items()):
            return
        for d in {d for d in mine if d <= as_of} | set(was):
            self.known.pop(d, None)
            self.bare[d] = max(mine[d], was[d])
        self.pool, self.kept = Counter(pool), True

    def routes(self):
        out = sum(self.known.values(), Counter()) + self.pool
        out['unknown'] += sum(self.bare.values()) - sum(self.pool.values())
        return {k: n for k, n in sorted(out.items()) if n > 0}


def output(repos, sessions, totals, gone):
    """The data file, from each session's entry and the totals. `repos` maps
    each repo's name to its Repo, or to None where only a total knows it."""
    def place(full, p):
        return full, repos[full] and repos[full].canon(p) or p

    files = defaultdict(lambda: {'opened': Tally(), 'context': Tally()})
    for each in sessions.values():
        seen = defaultdict(dict)
        for part in ('opened', 'context'):
            for key, v in each[part].items():
                full, p = key.split(':', 1)
                if full in repos:
                    seen[part].setdefault(place(full, p), v)
        for key, (d, how) in seen['opened'].items():
            files[key]['opened'].known[d][how] += 1
        for key, basis in seen['context'].items():
            files[key]['context'].known[each['day']][basis] += 1

    # Sessions by day, and the largest total standing in for those before it.
    by_day, base = Counter(each['day'] for each in sessions.values()), 0
    for t in sorted(totals, key=lambda t: t['generated'], reverse=True):
        as_of = max(t['generated'], t['to'])
        day = lambda n: (date.fromisoformat(t['from']) + timedelta(days=n)).isoformat()
        for full, rows in t['repos'].items():
            if full not in repos:
                continue
            for p, row in rows.items():
                for part, how in (('opened', 'via'), ('context', 'basis')):
                    files[place(full, p)][part].raise_to(Counter(map(day, row[part])), row.get(how) or {}, as_of)
        if base + sum(n for d, n in by_day.items() if d <= as_of) < t['sessions']:
            base = t['sessions']
            by_day = Counter({d: n for d, n in by_day.items() if d > as_of})

    first = min([t['from'] for t in totals] + [each['day'] for each in sessions.values()])
    last = max([t['to'] for t in totals] + [each['day'] for each in sessions.values()])
    off = lambda c: sorted((date.fromisoformat(d) - date.fromisoformat(first)).days for d in c.elements())
    out, held = {full: {} for full in repos}, 0
    for (full, p), f in sorted(files.items()):
        row = {part: off(f[part].days()) for part in ('opened', 'context')}
        if not any(row.values()):
            continue
        for part, how in (('opened', 'via'), ('context', 'basis')):
            if row[part]:
                row[how] = f[part].routes()
        if f['opened'].kept or f['context'].kept:
            row['kept'] = True
            held += 1
        out[full][p] = row
    doc = {'generated': time.strftime('%Y-%m-%d'), 'from': first, 'to': last,
           'sessions': base + sum(by_day.values()), 'repos': out}
    if held or base or gone:
        doc['kept'] = {'sessions_off_main': gone, 'files': held, 'sessions_exact': not base,
                       'as_of': sorted({t['generated'] for t in totals}) if held or base else []}
    return doc


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('store', help='a checkout of the session store')
    ap.add_argument('--ref', default='HEAD', help='the store ref to read records at')
    ap.add_argument('--repo', action='append', default=[], metavar='OWNER/NAME=CLONE')
    ap.add_argument('--branch', default='main', help='the branch each clone is read at')
    ap.add_argument('-o', '--out', required=True)
    ap.add_argument('--keep', metavar='REF', help='the store ref holding the last output, whose past this run keeps')
    ap.add_argument('--restore', metavar='COMMIT', help='with --keep, bring back the past of the output at COMMIT')
    a = ap.parse_args()
    if a.restore and not a.keep:
        ap.error('--restore needs --keep')
    if not a.repo and not a.restore:
        ap.error('--repo is required')
    repos = [Repo(full, clone, a.branch) for full, clone in (x.split('=', 1) for x in a.repo)]

    skipped = []
    past = kept_at(a.store, a.keep) if a.keep else {'sessions': {}, 'totals': []}
    if a.restore:
        old = json.loads(git(a.store, 'show', f'{a.restore}:{OUTPUT}'))
        past['totals'] = [old] + [t for t in past['totals'] if t != old]
        sessions, gone = past['sessions'], 0
        names = list(dict.fromkeys([*(r for t in past['totals'] for r in t['repos']), *(r.full for r in repos)]))
    else:
        now = {}
        for rec in records(a.store, a.ref, skipped):
            sid = rec.get('session_id') or rec.get('short')
            day = rec.get('day') or (rec.get('started') or '')[:10]
            if sid and day and sid not in now:
                now[sid] = contribution(repos, rec, day)
        if not now:
            sys.exit(f'no session records at {a.ref} in {a.store}, so nothing is written')
        sessions, gone = merge_sessions(now, past['sessions'], {r.full for r in repos})
        names = [r.full for r in repos]
    doc = output({r: next((x for x in repos if x.full == r), None) for r in names}, sessions, past['totals'], gone)
    if skipped:
        doc['skipped'] = len(skipped)
    with open(a.out, 'w') as f:
        json.dump(doc, f, separators=(',', ':'))
        f.write('\n')
    if a.keep:
        beside = os.path.join(os.path.dirname(os.path.abspath(a.out)), 'measure-sessions', 'doc-reads.json')
        os.makedirs(os.path.dirname(beside), exist_ok=True)
        with open(beside, 'w') as f:
            json.dump({'generated': doc['generated'], 'totals': past['totals'],
                       'sessions': {k: sessions[k] for k in sorted(sessions)}}, f, separators=(',', ':'))
            f.write('\n')
    for full, rows in doc['repos'].items():
        print(f'{full}: {sum(1 for v in rows.values() if v["opened"])} files opened, '
              f'{sum(1 for v in rows.values() if v["context"])} in context')
    print(f"{a.out}: {doc['sessions']} sessions, {doc['from']}..{doc['to']}")
    if skipped:
        print(f'{len(skipped)} record(s) could not be read and are left out')


if __name__ == '__main__':
    main()
