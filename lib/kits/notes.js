// Notes: short, signed, dated observations addressed to a subject.
//
// One JSON line per note in the registry's notes/notes.jsonl:
//
//   {"id":"n…","at":"<UTC ISO>","author":"…","about":"<locator>","text":"…"}
//
// plus an optional `anchor` ({exact, prefix, suffix}) for a note about a
// passage; an optional `kind`, 'run' on the record a program run leaves on
// its charter, which the program view lists under Log rather than as talk;
// and an optional `vote` on a note about a user call: 'up' or 'down' on its
// recommendation, '' to withdraw. An author's latest vote counts, as in
// the Text collection's reviews (kits/text-collection.js). A reply is a note
// whose `about` is `note:<id>`. Notes are never
// edited or deleted. The skill and the command-line writer are
// skills/notes/ (SKILL.md, note.py); this is the browser's half, and the
// two agree on the record, the locator grammar and the store.
//
// append() goes through gh-store.js's, which adds to the file as it stands at
// each try, so a note that landed in between is kept.
//
// A read seconds after a write can be served the version that write replaced,
// and kits/last-write.js then gives the one append() wrote.
//
// Attaches window.Notes, loaded via gh.load('kits/notes.js').
(() => {
  const PATH = 'notes/notes.jsonl';
  // A note's subject, with no whitespace anywhere (findings.js parse() reads
  // one the same way). Two forms are the notes' own: another note, and a pull
  // request. The rest is RepoAddress's grammar, read by its parse() (a file,
  // owner/repo[@ref]:path, a #fragment riding in the path) and parseRepo() (a
  // repo or a branch). skills/notes/note.py carries the same four as patterns;
  // node/test/notes-kit.test.mjs holds the two to one answer.
  const NOTE_RE = /^note:n[0-9a-z]+$/;
  const PULL_RE = /^[\w.-]+\/[\w.-]+#\d+$/;
  function isLocator(about) {
    const s = String(about == null ? '' : about);
    if (!s || /\s/.test(s)) return false;
    const A = window.RepoAddress;
    return NOTE_RE.test(s) || PULL_RE.test(s) || !!A.parse(s) || !!A.parseRepo(s);
  }
  // What a locator names, read off its shape alone. KINDS is every answer,
  // each with the label and icon a list of notes draws it with.
  //
  // A list item is a record of a registry list (lists/<file>.json#<id>) or a
  // snag at the address it had while snags were a Markdown log
  // (docs/SNAGS.md#<id>): notes are never edited, so the older ones still
  // name it there. findings.js parse() reads the same shapes for a finding's
  // subjects; node/test/notes-kit.test.mjs holds the two to one answer.
  const KINDS = {
    session: { label: 'Session', icon: 'ph-terminal-window' },
    call:    { label: 'User call', icon: 'ph-tray' },
    list:    { label: 'List item', icon: 'ph-list-bullets' },
    pull:    { label: 'Pull request', icon: 'ph-git-pull-request' },
    branch:  { label: 'Branch', icon: 'ph-git-branch' },
    file:    { label: 'File', icon: 'ph-file-text' },
    repo:    { label: 'Repo', icon: 'ph-folder' },
    note:    { label: 'Note', icon: 'ph-chat-circle-text' },
  };
  // { kind, … } with the pieces a link to the thing is built from: repo, and
  // by kind a number, a ref, or a path with its fragment. A session adds the
  // record's name and short id, a user call its name, a list item its list
  // and id. kind is '' for a string that is not a locator.
  function subject(about) {
    const s = String(about == null ? '' : about);
    const none = { kind: '' };
    if (!s || /\s/.test(s)) return none;
    if (NOTE_RE.test(s)) return { kind: 'note', id: s.slice(5) };
    if (PULL_RE.test(s)) {
      const cut = s.lastIndexOf('#');
      return { kind: 'pull', repo: s.slice(0, cut), number: +s.slice(cut + 1) };
    }
    const A = window.RepoAddress;
    const bare = A.parseRepo(s);
    if (bare) return bare.ref ? { kind: 'branch', repo: bare.repo, ref: bare.ref } : { kind: 'repo', repo: bare.repo };
    const a = A.parse(s);
    const cut = a ? a.path.indexOf('#') : -1;
    const path = a ? (cut < 0 ? a.path : a.path.slice(0, cut)) : '';
    if (!path) return none;
    const at = { repo: a.repo, ref: a.ref, path: path.replace(/%20/g, ' '), fragment: cut < 0 ? '' : a.path.slice(cut + 1) };
    let m = /^sessions\/\d{4}\/\d{2}\/([\w-]+)\.json$/.exec(path);
    if (m) return { kind: 'session', ...at, name: m[1], short: m[1].split('-').pop() };
    m = /^user-calls\/(?:closed\/)?([\w.-]+)\.json$/.exec(path);
    if (m) return { kind: 'call', ...at, name: m[1] };
    m = at.fragment && /^lists\/([\w.-]+)\.json$/.exec(path);
    if (m) return { kind: 'list', ...at, list: m[1], id: at.fragment };
    if (at.fragment && /(^|\/)SNAGS\.md$/.test(path)) return { kind: 'list', ...at, list: 'snag', id: at.fragment };
    return { kind: 'file', ...at };
  }
  const kind = (about) => subject(about).kind;

  // A note has only its text, so the title a list shows for it is derived and
  // never stored: the first sentence of the first line that holds a word (a
  // code fence's own line is not one), without Markdown's marks, cut at a
  // word when it runs past `max`. Text with no word in it, an emoji or a row
  // of marks, is its own title.
  //
  // A full stop inside a file name or a number ends no sentence, since no
  // space follows it. Nor does one NOT_END matches, read with a NUL standing
  // where the stop ends: after an abbreviation, in a dotted run (e.g., U.S.),
  // after "No" before a number, and after an initial beside another (H. W.
  // Fowler). A lone capital does end a sentence ("plan B. We go on."), so a
  // lone initial before a surname cuts its title short ("by J").
  const WORD = /[\p{L}\p{N}]/u, FENCE = /^(?:```|~~~)/;
  const NOT_END = /(?:^|[\s(\[])(?:(?:vs|cf|approx|Dr|Mrs?|Ms|Prof)\.\0|(?:[A-Za-z]\.){2,}\0|No\.\0 \d|[A-Z]\.\0 [A-Z]\.|[A-Z]\. [A-Z]\.\0)/;
  // A character as a reader counts one: an emoji built of several code
  // points, or a letter with its combining mark, is never cut in two.
  let segmenter;
  const characters = (s) => {
    if (segmenter === undefined) segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
    return segmenter ? Array.from(segmenter.segment(s), g => g.segment) : Array.from(s);
  };
  // `s` whole when it fits in `max` characters, else cut at a word.
  function clip(s, max) {
    if (s.length <= max) return s;
    const all = characters(s);
    if (all.length <= max) return s;
    const head = all.slice(0, max - 1).join(''), space = head.lastIndexOf(' ');
    return (space > max / 2 ? head.slice(0, space) : head).replace(/[\s,;:.([\-]+$/, '') + '…';
  }
  function title(text, max = 90) {
    const lines = String(text == null ? '' : text).split('\n').map(l => l.trim()).filter(Boolean);
    const line = lines.find(l => WORD.test(l) && !FENCE.test(l));
    if (line === undefined) return clip(lines.join(' ').replace(/\s+/g, ' '), max);
    const s = line.replace(/^(?:#{1,6}|[-*+>]|\d{1,3}[.)])\s+/, '')
      .replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').replace(/\*\*|`/g, '').replace(/\s+/g, ' ').trim();
    let end = s.length;
    // A sentence's end in Latin, Arabic and Devanagari script wants a space
    // or the line's end after it; a CJK one stands against the next sentence.
    const stop = /[.!?؟।]+["'”’)\]]*(?=\s|$)|[。！？]+/g;
    for (let m; (m = stop.exec(s));) {
      if (m[0][0] === '.' && NOT_END.test(s.slice(0, m.index + 1) + '\0' + s.slice(m.index + 1, m.index + 4))) continue;
      end = m.index + m[0].length;
      break;
    }
    // A title carries no closing full stop; a question or an exclamation keeps its mark.
    return clip(s.slice(0, end).replace(/([^.])[.。।]$/, '$1'), max);
  }

  const VOTES = ['up', 'down'];
  const KINDS_OF_NOTE = ['run'];
  const last = async () => {
    if (!window.LastWrite && window.gh?.load) await window.gh.load('kits/last-write.js').catch(() => {});
    return window.LastWrite;
  };

  const parse = (text) => String(text || '').split('\n').flatMap(l => {
    if (!l.trim()) return [];
    try { return [JSON.parse(l)]; } catch { return []; }
  });

  const newId = () => 'n' + Date.now().toString(36)
    + Array.from({ length: 4 }, () => '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 36)]).join('');

  function make({ about, text, author, anchor, vote, kind }) {
    about = String(about || '').trim();
    text = String(text || '').trim();
    if (!isLocator(about)) throw new Error('not a locator: ' + about);
    if (!text) throw new Error('a note needs text');
    if (!author) throw new Error('a note needs an author');
    const n = { id: newId(), at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), author, about, text };
    if (anchor && anchor.exact) n.anchor = { exact: anchor.exact, prefix: anchor.prefix || '', suffix: anchor.suffix || '' };
    if (kind !== undefined && kind !== '') {
      if (!KINDS_OF_NOTE.includes(kind)) throw new Error('a note\'s kind is run, or none');
      n.kind = kind;
    }
    if (vote !== undefined) {
      if (vote !== '' && !VOTES.includes(vote)) throw new Error('a vote is up, down, or empty to withdraw one');
      n.vote = vote;
    }
    return n;
  }

  // The notes under each subject, oldest first. Grouped in one pass, since a
  // search of every note for each one's replies held a page for half a second.
  const bySubject = (notes) => {
    const by = new Map();
    for (const n of [...notes].sort((a, b) => a.at.localeCompare(b.at))) by.set(n.about, by.get(n.about) || []).get(n.about).push(n);
    return by;
  };
  const nest = (by, about) => (by.get(about) || []).map(n => ({ ...n, replies: nest(by, 'note:' + n.id) }));

  // Notes about `about`, oldest first, each with its replies nested the same way.
  const thread = (notes, about) => nest(bySubject(notes), about);

  // Top-level notes whose subject passes `test`, newest first, threaded.
  function threads(notes, test) {
    const by = bySubject(notes);
    return notes.filter(n => !n.about.startsWith('note:') && test(n.about))
      .sort((a, b) => b.at.localeCompare(a.at))
      .map(n => ({ ...n, replies: nest(by, 'note:' + n.id) }));
  }

  // How many notes sit in a subject's threads, replies included.
  const count = (ts) => ts.reduce((s, t) => s + 1 + count(t.replies), 0);

  // The locator of a record inside a registry list: lists/<file>.json#<id>.
  const listItem = (repo, path, id) => `${repo}:${path}#${id}`;

  // A page's locator, from a GitHub blob URL or anything RepoAddress reads (a
  // toss link, a bare address). The ref is dropped: a note is about the file. In
  // a blob URL a branch with an assistant's prefix takes two segments and any
  // other ref one, as in kits/link-route.js. A space in the path stays %20,
  // since a locator holds none; subject() gives it back.
  function fromUrl(url) {
    const s = String(url || '');
    const blob = s.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/blob\/([^?#]+)/);
    if (blob) {
      const segs = blob[2].split('/'), path = segs.slice(segs.length > 2 && window.AssistantMark?.PREFIX_RE.test(segs[0] + '/') ? 2 : 1).join('/');
      let plain = path;
      try { plain = decodeURIComponent(path); } catch { /* a bare percent sign is part of the name */ }
      return path && blob[1] + ':' + plain.replace(/\s/g, encodeURIComponent);
    }
    const a = window.RepoAddress && window.RepoAddress.fromPaste(s);
    return a ? a.repo + ':' + a.path : '';
  }

  async function read(gh) {
    let got = { text: '', sha: null };
    try { const f = await gh.get(PATH, window.GH.FRESH); got = { text: f.text, sha: f.sha }; }
    catch (e) { if (!e || e.status !== 404) throw e; }
    const mine = (await last())?.ours(gh.repo, PATH, got.sha, gh.ref);
    return mine?.text != null ? mine : got;
  }

  // Every read and write is announced, so each view on the page holding this
  // store's notes (Lists, Activity, Tending) shows the same ones.
  const publish = (gh, text) => {
    const notes = parse(text), lost = String(text || '').split('\n').filter(l => l.trim()).length - notes.length;
    if (lost) window.__note?.(new Error(window.plural(lost, 'line is', 'lines are') + ' not JSON'), { where: 'kits/notes.js', why: 'Not every line of ' + PATH + ' is shown as a note' });
    const E = window.CustomEvent;
    if (E && window.dispatchEvent) window.dispatchEvent(new E('notes:changed', { detail: { repo: gh.repo, notes } }));
    return notes;
  };

  async function load(gh) { return publish(gh, (await read(gh)).text); }

  // Append one note, or several as one commit; returns every note on main after
  // the write. Several go together because each write carries the whole file
  // (330 KB on 2026-10-22, read and then written back): seven notes sent one at
  // a time from a walkthrough took seven of those trips.
  async function append(gh, note) {
    const list = Array.isArray(note) ? note : [note];
    if (!list.length) return load(gh);
    if (typeof gh.append !== 'function' && window.gh?.load) await window.gh.load('gh-store.js');
    const message = list.length === 1 ? `note: ${list[0].about}\n\n${list[0].text.slice(0, 200)}`
      : `notes: ${list.length}\n\n` + list.map(n => `${n.about}: ${n.text.split('\n')[0].slice(0, 80)}`).join('\n');
    const text = await gh.append(PATH, (was) => (was && !was.endsWith('\n') ? was + '\n' : was) + list.map(n => JSON.stringify(n) + '\n').join(''), message);
    return publish(gh, text);
  }

  // The signed-in login, asked once per page.
  let me = null;
  const author = async (gh) => me || (me = (await window.GH.job('Notes: who is signed in', () => gh.req('/user'))).login);

  window.Notes = { PATH, isLocator, KINDS, subject, kind, title, VOTES, parse, make, thread, threads, count, listItem, fromUrl, load, append, author };
})();
