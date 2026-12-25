#!/usr/bin/env python3
"""Stop hook: sends a reply back, once, when its closing line presents a call
(⚖️) without the recommendation docs/CONVERSATION.md gives that line, or when this
turn's commits changed a page and the reply gives no render link. Both checks
are code; no model is called.

HISTORY. web-tools #1006 (2026-10-20) ran a prompt hook: Haiku read each reply
against twelve peeves and wrote the send-back, and its limits were
instructions Haiku followed some of the time, so sessions were sent back up to
five times in one turn. #1008 replaced it with this script and kept one Haiku
question, whether a reply that waits on the owner puts a decision to them.
That question went once CONVERSATION.md gave a call its own closing marker with
a fixed recommendation clause, which code can check.

THE MARKERS. ⚖️ Choice needed presents a call and carries the clause. A
question the session has not yet assessed closes on ❇️ Ready to assess, which
carries none. 🪧 Direction needed held that case until 2026-11-19, when
CONVERSATION.md retired it. 🆚, which ⚖️ replaced on 2026-10-20, is checked as
a call, for a session on the earlier conventions. A closing state whose whole
lead is a link opens with `[`, so the check reads past it.

THE TWO CHECKS.
  Recommendation: the reply's last line starts with ⚖️ or 🆚, or with a link
  whose text does, and has no "Recommended:" clause.
  Render link: a commit of this session's, made since the owner's last message,
  on the current branch of the working directory's checkout or of a checkout one
  level below it, added or changed an .html file, and neither the reply nor any reply
  written after the newest such commit has one of 🥏, 🔷, 📦,
  "No render link", or a look link, known by its address (`look=`, `steps=`,
  `show=`, `tap=` or `walkthrough=` in the fragment). Until 2026-12-25 a look
  link did not count, though CONVERSATION.md asks for one, and a session that
  gave only those was sent back on every wake for a link already given.

  Why after the newest commit, not this reply alone. A PR event or a finished
  job wakes the session with an entry that is not the owner's, so the window
  stays open from the owner's last message, and the wake's reply is one line
  by convention (CONVERSATION.md, "Wakes"). Read alone, that line
  was sent back for a link the reply before it had already given (web-tools
  #1036, 2026-10-21). Read back to the newest page commit, a link already
  given counts, and a wake that commits to a page again still owes a new one.

  Whose commit. A pull brings in other sessions' commits, and on 2026-12-24
  this check twice sent a reply back for pages other sessions had committed to
  web-tools-private's main. The Claude-Session trailer names a commit's
  session, and CLAUDE_CODE_REMOTE_SESSION_ID names this one. Where either is
  missing, a commit counts when this checkout's reflog shows it was made here
  and not fetched. A subagent's commits carry its parent's trailer, so they
  count in a checkout this check reads.

WHAT PASSES. A reply this hook already sent back in the same turn
(stop_hook_active), and any run where something fails.
"""
import json
import importlib.util
import os
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path

RECOMMENDED = re.compile(r'\bRecommended:', re.I)
CALLS = ('⚖', '🆚')
RENDER = ('🥏', '🔷', '📦', 'No render link')
LOOK_LINK = re.compile(r'https?://[^\s)]*[#&](?:look|steps|show|tap|walkthrough)=')


def has_link(text):
    """Whether a reply gives a render link, a look link, or says there is none."""
    return any(m in text for m in RENDER) or bool(LOOK_LINK.search(text))


def turn_start(transcript):
    """The timestamp of the owner's last message: a user entry that is not a
    tool result, an injected note or a compaction summary."""
    last = None
    with open(transcript, encoding='utf-8') as f:
        for line in f:
            try:
                r = json.loads(line)
            except ValueError:
                continue
            if r.get('type') != 'user' or r.get('isMeta') or r.get('isCompactSummary'):
                continue
            if (r.get('origin') or {}).get('kind', 'human') != 'human':
                continue
            c = (r.get('message') or {}).get('content')
            if isinstance(c, list) and any(isinstance(b, dict) and b.get('type') == 'tool_result' for b in c):
                continue
            last = r.get('timestamp') or last
    return last


def workspace_checkouts(root):
    helper = Path(__file__).resolve().parents[2] / 'python/web_tools_workspace_paths.py'
    if helper.is_file():
        spec = importlib.util.spec_from_file_location('_web_tools_reply_workspace_paths', helper)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module.discover_checkouts(root)
    # Installed hooks are portable and can run without the public checkout.
    # Inspect metadata only, stopping at a checkout instead of entering it.
    import stat
    def plain(path):
        try:
            return all(stat.S_ISDIR(v.st_mode) and not stat.S_ISLNK(v.st_mode)
                       and not getattr(v, 'st_file_attributes', 0) & 0x400
                       for v in (p.lstat() for p in (path, *path.parents)))
        except OSError:
            return False
    def marker(path):
        try:
            v = (path / '.git').lstat()
            return (stat.S_ISDIR(v.st_mode) or stat.S_ISREG(v.st_mode)) and not (
                stat.S_ISLNK(v.st_mode) or getattr(v, 'st_file_attributes', 0) & 0x400)
        except OSError:
            return False
    def children(path):
        try:
            with os.scandir(path) as entries:
                paths = []
                for index, entry in enumerate(entries):
                    if index >= 4096:
                        return []
                    if entry.name.casefold() != '_archive' and not entry.name.startswith('.workspace-migration-'):
                        paths.append(Path(entry.path))
                return sorted(paths)
        except OSError:
            return []
    found = []
    for top in children(root):
        if not plain(top):
            continue
        if marker(top):
            found.append(top)
        else:
            if plain(top / 'main') and marker(top / 'main'):
                found.append(top / 'main')
            tasks = top / 'worktrees'
            if plain(tasks) and not marker(tasks):
                found.extend(p for p in children(tasks) if plain(p) and marker(p))
        if len(found) > 256:
            return []
    return found


def checkouts(cwd):
    root = Path(cwd)
    top = subprocess.run(['git', '-C', cwd, 'rev-parse', '--show-toplevel'],
                         capture_output=True, text=True, timeout=10).stdout.strip()
    found = [Path(top)] if top else []
    found += workspace_checkouts(root)
    return list(dict.fromkeys(found))


TRAILER = re.compile(r'^Claude-Session:.*?(?:session_|cse_)([A-Za-z0-9]+)\s*$', re.M)
MADE_HERE = re.compile(r'^(?:commit|cherry-pick|revert|am)\b|\((?:pick|reword|edit|squash|fixup|continue)\)')


def running_session(environ=None):
    """This session's claude.ai id, less its cse_ or session_ prefix, or ""."""
    raw = str((os.environ if environ is None else environ).get('CLAUDE_CODE_REMOTE_SESSION_ID') or '')
    return re.sub(r'^(?:cse_|session_)', '', raw.strip())


def made_here(repo):
    """The commits this checkout made, by its reflog: not one a pull, fetch or
    checkout brought in."""
    out = subprocess.run(['git', '-C', str(repo), 'reflog', 'show', '--format=%H%x1f%gs', 'HEAD'],
                         capture_output=True, text=True, timeout=10).stdout
    return {sha for sha, _, what in (line.partition('\x1f') for line in out.splitlines()) if MADE_HERE.search(what)}


def pages_changed(cwd, since, session=None):
    """The pages this session's commits changed since `since`, and the commit
    time of the newest that changed one, in epoch seconds."""
    session = running_session() if session is None else session
    pages, newest = [], 0
    for repo in checkouts(cwd):
        out = subprocess.run(['git', '-C', str(repo), 'log', '--first-parent', '--no-merges', '--diff-filter=d',
                              f'--since={since}', '--name-only', '-z', '--format=%x1e%ct%x1f%H%x1f%B%x1f', 'HEAD'],
                             capture_output=True, text=True, timeout=10).stdout
        here = None
        for entry in out.split('\x1e')[1:]:
            at, sha, message, names = entry.split('\x1f')
            changed = [n for n in names.replace('\0\n', '\0', 1).split('\0') if n.endswith('.html')]
            if not changed:
                continue
            named = TRAILER.findall(message)
            if named and session:
                mine = session in named
            else:
                here = made_here(repo) if here is None else here
                mine = sha in here
            if mine:
                pages += [f'{repo.name}/{n}' for n in changed]
                newest = max(newest, int(at))
    return sorted(set(pages)), newest


def linked_since(transcript, epoch):
    """Whether a reply written at or after `epoch` carried a render link."""
    with open(transcript, encoding='utf-8') as f:
        for line in f:
            try:
                r = json.loads(line)
                if r.get('type') != 'assistant':
                    continue
                if datetime.fromisoformat(r['timestamp'].replace('Z', '+00:00')).timestamp() < epoch:
                    continue
            except (ValueError, KeyError, AttributeError):
                continue
            text = ' '.join(b.get('text', '') for b in (r.get('message') or {}).get('content') or []
                            if isinstance(b, dict) and b.get('type') == 'text')
            if has_link(text):
                return True
    return False


def main():
    hook = json.load(sys.stdin)
    reply = hook.get('last_assistant_message') or ''
    lines = [l for l in reply.splitlines() if l.strip()]
    if hook.get('stop_hook_active') or not lines:
        return
    reasons = []
    since = hook.get('transcript_path') and turn_start(hook['transcript_path'])
    if since and not has_link(reply):
        pages, newest = pages_changed(hook.get('cwd') or os.getcwd(), since)
        if pages and not linked_since(hook['transcript_path'], newest):
            reasons.append(f'This session\'s commits since the owner\'s last message changed {", ".join(pages)}, and the reply has '
                           'no render link. Give the session-render-links output for them, or a "No render link:" line saying why '
                           'none reaches them.')
    last = lines[-1].lstrip().lstrip('[')
    if last.startswith(CALLS) and not RECOMMENDED.search(last.replace('*', '')):
        reasons.append(f'The closing {last[0]} call has no "Recommended:" clause. If the question has been '
                       'assessed, give that line again with `Recommended: <answer>, because <reason>.`; '
                       'if not, close on ❇️ Ready to assess instead, offering to assess it.')
    if reasons:
        print(json.dumps({'decision': 'block', 'reason': 'Reply check. ' + ' '.join(reasons) +
                          ' Write only that, ending with the closing-state line; do not repeat the rest of the reply.'}))


if __name__ == '__main__':
    try:
        main()
    except Exception:
        pass
