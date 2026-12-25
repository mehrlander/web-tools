// Lists: the registry's and the hub's lists/ folders, read and written as one
// kind of file.
//
// Every list is one JSON document in one of those folders: an `items` array
// beside whatever top-level keys describe the list. Four are built in
// and carry behavior the Lists pane implements for them alone (To-do, Jot,
// Pin and Snag, below). Any other file there whose top level has a `title` and an
// `items` array is a list someone created in the pane, and it describes itself:
//
//   { "title": "Aphorisms", "icon": "quotes", "capabilities": ["done"],
//     "items": [ { "id": "l…", "text": "…", "note": "…", "created_at": "…" } ] }
//
// `icon` is a Phosphor icon name without its `ph-` prefix. `note` is an item's
// optional second line. A key nothing here reads survives every write, the
// rule the built-in savers already followed for item fields.
//
// A FILE WITH NO TITLE IS NOT A LIST. lists/autocorrect.json shares the folder
// (the dictate page's find-and-replace table) and has `items` too, so the title
// is the mark that a file was made to be read as a list.
//
// CAPABILITIES ARE CLOSED; LISTS ARE OPEN. The rule the estate settled for a
// jot's kind on 2026-08-26: a set is closed where code has to switch on its
// values, and open where only a reader acts on it. Each capability below is
// behavior the pane has to implement, so the vocabulary is declared here and
// nowhere else; which lists exist is the folder's business. OPEN names the
// capabilities a created list can turn on today. The rest are implemented for
// the built-in list that has them, and join OPEN when a created list needs one.
//
// EVERY WRITE IS A FRESH READ, THEN THE CHANGE, THEN THE SAVE, and only a
// missing file (404) reads as empty. A writer that saved its own copy lost
// whatever landed in between, and one that read every failure as "empty" (the
// sidebar finder's jot until this kit) turned a dropped connection into a pile
// holding only the newest jot.
//
// ONE WRITE AT A TIME PER FILE, AND A LAGGING READ IS NOT BELIEVED. GitHub's
// contents API is read-after-write eventual (kits/last-write.js), so two quick
// gestures on one list could each read before the other's commit showed and the
// second save would drop the first. Writes from this page to one file therefore
// queue behind each other, and a read that answers with a sha one of them
// replaced (or a 404 for a file this page just created) gives way to the page's
// own copy (LastWrite.ours).
//
// Attaches window.Lists, loaded via gh.load('kits/lists.js').
(() => {
  const DIR = 'lists';
  const FRESH = () => (window.GH && window.GH.FRESH) || { cache: 'no-store' };
  const DEFAULT_ICON = 'list-bullets';

  const CAPABILITIES = {
    done:  { label: 'Check off', fields: ['done', 'done_at'],
             gloss: 'Each item has a checkbox; a checked item moves below the open ones.' },
    due:   { label: 'Due date', fields: ['due', 'urgent'],
             gloss: 'An item can carry a date and an urgent flag, and the hot ones sort first.' },
    kind:  { label: 'Kind', fields: ['kind'],
             gloss: 'An item can carry one tag from an open vocabulary, offered as chips. A created list seeds the chips from its header\'s `kinds`.' },
    link:  { label: 'Link', fields: ['target', 'targets'],
             gloss: 'An item names a file or folder in a repo (a pin one, a snag any number), and tapping one opens it.' },
    group: { label: 'Groups', fields: ['group'],
             gloss: 'Items render under headings by their group.' },
    seen:  { label: 'Seen', fields: ['seen'],
             gloss: 'An item keeps every date it happened, and the count is how many.' },
    // Implemented by the floor panel's Finds page, not the Lists pane, for the
    // one list that has it (ELSEWHERE below).
    asked: { label: 'Asked', fields: ['session', 'asked', 'ask'],
             gloss: 'An item records an ask: the session it was asked in and the words asked.' },
  };
  const OPEN = ['done', 'kind'];

  // LISTS THAT LIVE IN THE FOLDER BUT ARE READ ELSEWHERE. Finds is a list by
  // shape (a title and items), and the floor panel draws it as its Finds page,
  // so the Lists view leaves it out of the created lists rather than drawing
  // it a second time. The value names the view that reads it.
  const ELSEWHERE = { 'lists/finds.json': 'floor:finds' };

  // The built-in lists, described in the shape a created list describes
  // itself. Their files carry no header: the pane's markup for them predates
  // this kit, and these records are what keeps the descriptions in one place.
  //
  // Each file is named for its list, as a created list's file is.
  //
  // Snag was a Markdown log, docs/SNAGS.md in web-tools, until 2026-10-20. Its
  // entries became items here, each naming the `repo` the trip belongs to, so
  // one list holds every repo's snags. An item's `id` is the slug the log's
  // heading carried, which is what citations elsewhere still name, and read
  // as words it is the short name the item's row is titled by (itemName).
  const BUILT_IN = [
    { path: 'lists/to-do.json', title: 'To-do', icon: 'list-checks',     capabilities: ['done', 'due'] },
    { path: 'lists/jot.json',   title: 'Jot',   icon: 'lightbulb',       capabilities: ['kind'] },
    { path: 'lists/pin.json',   title: 'Pin',   icon: 'push-pin',        capabilities: ['link', 'group'] },
    { path: 'lists/snag.json',  title: 'Snag',  icon: 'warning-diamond', capabilities: ['seen', 'link'] },
  ];
  const builtIn = (path) => BUILT_IN.find(b => b.path === path);
  const isBuiltIn = (path) => !!builtIn(path);

  const icon = (s) => {
    const v = String(s || '').trim().toLowerCase().replace(/^ph-/, '');
    return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v) && v.length <= 40 ? v : DEFAULT_ICON;
  };
  const slug = (s) => String(s || '').trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  const pathFor = (title) => { const s = slug(title); return s ? DIR + '/' + s + '.json' : ''; };
  const newId = (prefix = 'l') => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // An item's short name, for a row that has one line to title it in: its
  // own `name` where it carries one, otherwise its id read as words. A slug
  // id is already a handle (a snag's is what a citation names), where the
  // item's `text` is a statement.
  const itemName = (it) => {
    const own = it && typeof it.name === 'string' ? it.name.trim() : '';
    if (own) return own;
    const words = String((it && it.id) ?? '').replace(/-+/g, ' ').trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
  };

  // A NAME AN ITEM DID NOT GIVE ITSELF. The laptop's Gemini process names the
  // jots too long to title themselves (web-tools-private
  // sessions/tools/list_names.py) and writes the names beside the lists, on
  // the registry's `background` branch: {lists: {jot: {<id>: {name, key}}}}.
  // `key` is the hash of the text the name was written for, which textKey
  // computes as that script does (FNV-1a, 32 bits, over the trimmed text's
  // UTF-8 bytes). A name is given only while its key matches the item, so an
  // edited item goes back to its own words until it is named again. An item's
  // own `name` comes first.
  const NAMES_PATH = 'state/list-names.json', NAMES_REF = 'background';
  const textKey = (text) => {
    let h = 0x811c9dc5;
    for (const b of new TextEncoder().encode(String(text ?? '').trim())) h = Math.imul(h ^ b, 0x01000193) >>> 0;
    return h.toString(16).padStart(8, '0');
  };
  const givenName = (doc, list, it) => {
    const own = it && typeof it.name === 'string' ? it.name.trim() : '';
    if (own) return own;
    const row = it && doc && doc.lists && doc.lists[list] && doc.lists[list][it.id];
    return row && typeof row.name === 'string' && row.key === textKey(it.text) ? row.name.trim() : '';
  };

  // An item's flair: one small icon for each facet value worth marking, with
  // the word a key names it by and the few words its tip shows. A snag declares
  // its `kind` and its `origin`, and one value of each is drawn: `technical`
  // (something broke) and `owner` (the owner asked for the snag to be logged).
  // The other two are left unmarked: `session`, a session logging the snag
  // unasked, is the usual origin, and `behavior`, a session doing something
  // unwanted, mostly coincides with `owner`. A facet the item does not
  // declare, or declares with a value this table lacks, draws nothing.
  const FLAIR = {
    kind: {
      technical: { icon: 'ph-bug', label: 'Technical', tip: 'Technical: something broke' },
    },
    origin: {
      owner: { icon: 'ph-user', label: 'Requested', tip: 'Logged at the owner’s request' },
    },
  };
  const flair = (it) => Object.entries(FLAIR)
    .map(([facet, values]) => (it && Object.hasOwn(values, it[facet]) ? { facet, ...values[it[facet]] } : null)).filter(Boolean);

  // AN ASK AND WHERE ITS ANSWER STANDS (the `asked` capability; Finds in the
  // registry is the list it was made for, drawn by the floor panel's Finds
  // page, lib/alpineComponents/fab.js). An item names the session it was
  // asked in by short id (`session`), the owner's words (`ask`), and `asked`:
  // what the row shows of that session, resolved once when the item is
  // written so the row needs no second fetch, `{ title, standing }`, the
  // session's topic title and, for a standing session, its seat's name.
  // An older item may carry `found`, where the thing sought stood when it was
  // logged (landed, open, chat, dropped, none). It is no longer written or
  // drawn (the owner, 2026-12-15), and readers ignore it.
  const SESSION_PAGE = 'https://mehrlander.github.io/web-tools/pages/session.html#id=';
  // The asking session as a row names it: a standing session by its seat, an
  // armchair beside it as in the Inquiries view; any other by its topic title,
  // which the closed row leaves for the open one, since a title runs to most
  // of a phone's line.
  const askedIn = (it) => {
    const short = String((it && it.session) || '').trim();
    if (!short) return null;
    const a = (it && it.asked && typeof it.asked === 'object') ? it.asked : {};
    const standing = String(a.standing || '').trim();
    const title = String(a.title || '').trim();
    return { short, standing, title, href: SESSION_PAGE + encodeURIComponent(short),
             icon: standing ? 'ph-armchair' : 'ph-user-circle',
             full: standing ? standing + ' standing session' + (title ? ': ' + title : '') : (title || 'Session ' + short) };
  };

  // A SESSION'S EMOJI when it is not a standing session, which takes its
  // own emoji instead: ⛺ for every one (the owner, 2026-12-22). `key` is the
  // session's record short or its claude.ai key; without one there is no
  // session to mark. ⛺ does not tell two sessions apart, so a caller gives
  // the session's title beside the mark or in its tip, and links the session.
  // The floor panel, the Inquiries view and a walkthrough's source line
  // (kits/look.js) share it.
  const sessionEmoji = (key) => (key ? '⛺' : '');

  // WHAT AN ASK TURNED UP, ONE ROW PER THING (`hits`, which
  // skills/find-session/finds.py writes and prints as the block a reply
  // carries). Each hit is { kind, url, title, glyph? }, and a row is drawn by
  // kind exactly as finds.py's row() draws it, so the list and the reply
  // cannot disagree: a session takes its `glyph` (a standing session's seat
  // emoji) or ⛺, a chat 🏷️, an inquiry or task 🎫 with its kind word before
  // the title, a page (a Web Tools address) 🔷, a branch 🌿. A pull
  // request, a commit and a file take no glyph, because repo#n, a short hash
  // and a path already say what they are; the
  // hash and the path are set in code font (`code`), and any title follows
  // (`after`). The closed row shows HIT_CAP rows, then "+N more".
  const HIT_CAP = 5;
  const hitRow = (h) => {
    const kind = String((h && h.kind) || ''), url = String((h && h.url) || '');
    const title = String((h && h.title) || '').trim();
    const r = (glyph, label, code = false, after = '') => ({ kind, href: url, glyph, label, code, after });
    const tail = url.split('/').pop();
    if (kind === 'session') return r(String(h.glyph || '').trim() || '⛺', title || 'Session');
    if (kind === 'chat') return r('🏷️', title || 'Chat');
    if (kind === 'inquiry' || kind === 'task') return r('🎫', kind.charAt(0).toUpperCase() + kind.slice(1) + ': ' + (title || tail));
    if (kind === 'page') return r('🔷', title || 'Page');
    if (kind === 'branch') return r('🌿', title || url.slice(url.lastIndexOf('@') + 1));
    if (kind === 'pr') {
      const m = url.match(/github\.com\/[^/]+\/([^/]+)\/pull\/(\d+)/);
      return m ? r('', m[1] + '#' + m[2], false, title) : r('', title || url);
    }
    if (kind === 'commit') {
      const m = url.match(/\/commit\/([0-9a-f]{7,40})/);
      return m ? r('', m[1].slice(0, 9), true, title) : r('', title || url);
    }
    const m = url.match(/\/blob\/[^/]+\/(.+?)(?:#.*)?$/);
    return m ? r('', m[1], true, title) : r('', title || url);
  };
  // The rows an item draws, all of them when `all`, else the first HIT_CAP;
  // `more` counts the rows left out. An item with no hits draws none, and the
  // row keeps its trace and note.
  const hitRows = (it, all = false) => {
    const hits = (it && Array.isArray(it.hits) ? it.hits : []).filter(h => h && typeof h === 'object' && /^https:\/\//.test(String(h.url || '')));
    const shown = all ? hits : hits.slice(0, HIT_CAP);
    return { rows: shown.map(hitRow), more: hits.length - shown.length };
  };

  // WHAT A FIND TURNED UP: an item's `hits`, each { kind, url, title?,
  // glyph? }, drawn by kind. `icon` is the Phosphor icon a hit row shows
  // for that kind where it has no glyph. The emoji a hit row leads with is hitRow's
  // (above), the vocabulary skills/find-session/finds.py prints in chat, so
  // the Finds detail and the reply cannot disagree. `pane` is where a hit
  // reads: the session reader, the shared file viewer, or a link out.
  const HITS = {
    session: { icon: 'ph-chat-circle-text', label: 'Session', pane: 'session' },
    chat:    { icon: 'ph-chats-circle',     label: 'Chat',    pane: 'link' },
    inquiry: { icon: 'ph-seal-question',    label: 'Inquiry', pane: 'file' },
    task:    { icon: 'ph-ticket',           label: 'Task',    pane: 'file' },
    branch:  { icon: 'ph-git-branch',       label: 'Branch',  pane: 'link' },
    pr:      { icon: 'ph-git-merge',        label: 'PR',      pane: 'link' },
    commit:  { icon: 'ph-git-commit',       label: 'Commit',  pane: 'link' },
    file:    { icon: 'ph-file-text',        label: 'File',    pane: 'file' },
    page:    { icon: 'ph-app-window',       label: 'Page',    pane: 'link' },
  };
  // A github.com URL's parts, by pathname segment: owner/repo, then what the
  // URL is of. A ref holding a slash cannot be told from the path after it,
  // so the first segment is the ref, which is what every hit written so far
  // carries (main).
  const ghParts = (url) => {
    let u; try { u = new URL(String(url || '')); } catch { return null; }
    if (u.hostname !== 'github.com') return null;
    const seg = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    return seg.length >= 2 ? { repo: seg[0] + '/' + seg[1], kind: seg[2] || '', rest: seg.slice(3) } : null;
  };
  // A session hit's short id, as a session page's address names it: eight hex
  // characters for a Claude Code record, sixteen for a Codex or Antigravity one.
  const sessionId = (url) => (String(url || '').match(/[#&?]id=([0-9a-f]{8}(?:[0-9a-f]{8})?)\b/) || [])[1] || '';
  // One hit as a row draws it. `lead` is the id that names a PR or a commit
  // (`web-tools#1705`, a nine-character hash), `code` true where the lead or
  // the title is set in code font; `file` is { repo, ref, path } for a hit the
  // file viewer can read; `out` says where a link-out goes.
  function hitOf(h) {
    const kind = h && Object.hasOwn(HITS, h.kind) ? h.kind : '';
    if (!kind || typeof h.url !== 'string' || !/^https:\/\//.test(h.url)) return null;
    const def = HITS[kind], url = h.url, title = String(h.title || '').trim();
    const gh = ghParts(url);
    const row = { kind, url, title, icon: def.icon, label: def.label, glyph: hitRow(h).glyph, pane: def.pane,
                  lead: '', code: false, file: null, session: '', out: '' };
    if (kind === 'session') {
      row.session = sessionId(url);
      if (!row.session) row.pane = 'link';
      row.title = title || 'Session ' + row.session;
      row.out = 'the session page';
    } else if (kind === 'pr') {
      const n = gh && gh.kind === 'pull' ? gh.rest[0] : '';
      row.lead = n ? gh.repo.split('/')[1] + '#' + n : '';
      row.out = 'the pull request on GitHub';
    } else if (kind === 'commit') {
      const sha = gh && gh.kind === 'commit' ? gh.rest[0] || '' : '';
      row.lead = /^[0-9a-f]{7,40}$/.test(sha) ? sha.slice(0, 9) : '';
      row.code = !!row.lead;
      row.out = 'the commit on GitHub';
    } else if (def.pane === 'file') {
      if (gh && gh.kind === 'blob' && gh.rest.length >= 2) {
        row.file = { repo: gh.repo, ref: gh.rest[0], path: gh.rest.slice(1).join('/') };
      } else row.pane = 'link';
      if (kind === 'file') { row.lead = row.file ? row.file.path : ''; row.code = !!row.lead; }
      else if (!title) row.title = row.file ? row.file.path.split('/').pop().replace(/\.md$/, '') : url;
      row.out = 'the file on GitHub';
    } else if (kind === 'chat') {
      row.title = title || 'Chat';
      row.out = 'the chat on its provider\u2019s site';
    } else if (kind === 'branch') {
      row.title = title || url.slice(url.lastIndexOf('@') + 1);
      row.out = 'the branch page';
    } else if (kind === 'page') {
      row.title = title || 'Page';
      row.out = 'the page';
    }
    if (!row.lead && !row.title) row.title = url;
    return row;
  }
  const hitsOf = (it) => (it && Array.isArray(it.hits) ? it.hits.map(hitOf).filter(Boolean) : []);
  // One entry per kind of hit an item holds, in HITS
  // order, with how many.
  const hitKinds = (it) => {
    const n = {};
    for (const h of hitsOf(it)) n[h.kind] = (n[h.kind] || 0) + 1;
    return Object.keys(HITS).filter(k => n[k]).map(k => ({ kind: k, count: n[k], icon: HITS[k].icon, label: HITS[k].label }));
  };

  const split = (raw) => {
    const { items, ...header } = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    return { header, items: Array.isArray(items) ? items : [] };
  };
  const isList = (raw) => !!raw && typeof raw.title === 'string' && !!raw.title.trim() && Array.isArray(raw.items);

  // What the pane needs to draw a list's heading. A created list keeps only the
  // capabilities in OPEN, so a file naming one the pane cannot render for it
  // reads as a plain list rather than half of a feature.
  function describe(path, header = {}) {
    const b = builtIn(path);
    const caps = b ? b.capabilities
      : (Array.isArray(header.capabilities) ? header.capabilities.filter(c => OPEN.includes(c)) : []);
    return { path, title: String(header.title || (b && b.title) || path).trim(),
             icon: icon(header.icon || (b && b.icon)), capabilities: caps, builtIn: !!b };
  }

  // The write in flight to each file. Keyed by repo as well, since the pane can
  // switch registries without reloading.
  const inFlight = new Map();
  const key = (reg, path) => (reg.repo || '') + ':' + path;
  const last = async () => {
    if (!window.LastWrite && window.gh && window.gh.load) await window.gh.load('kits/last-write.js').catch(() => {});
    return window.LastWrite;
  };

  // The file as it stands, null for none, with this page's own copy in place
  // of an answer that lags behind it.
  async function fetchFile(reg, path) {
    let got = null;
    try { const r = await reg.get(path, FRESH()); got = { text: r.text, sha: r.sha }; }
    catch (e) { if (!e || e.status !== 404) throw e; }
    const mine = (await last())?.ours(reg.repo, path, got && got.sha, reg.ref);
    return !mine ? got : !mine.sha ? null : mine.text != null ? mine : got;
  }

  // `sha` is the file's blob sha, null when the file does not exist.
  async function read(reg, path) {
    const got = await fetchFile(reg, path);
    if (!got) return { header: {}, items: [], text: '', sha: null };
    return { ...split(JSON.parse(got.text)), text: got.text, sha: got.sha };
  }

  function serial(reg, path, run) {
    const k = key(reg, path);
    const next = (inFlight.get(k) || Promise.resolve()).catch(() => {}).then(run);
    inFlight.set(k, next);
    next.catch(() => {}).finally(() => { if (inFlight.get(k) === next) inFlight.delete(k); });
    return next;
  }

  const apply = (cur, change) => {
    const next = change(cur.items, cur.header);
    const items = Array.isArray(next) ? next : (next.items || cur.items);
    const header = Array.isArray(next) ? cur.header : (next.header || cur.header);
    return { header, items, value: { ...header, items } };
  };

  // `was` is the blob sha the write replaces at `path`, null for a new file.
  //
  // STRICT, UNDER THE SHA THE READ RETURNED. Without a sha, gh-store's save
  // answered a conflict by fetching the newer sha and putting again, so a
  // write that landed between this read and this save was replaced with no
  // sign. Strict, the conflict (409, or 422 for a file that appeared) comes
  // back to the caller; mutate() answers it by reading again.
  async function store(reg, path, was, value, message) {
    if (typeof reg.save !== 'function' && window.gh && window.gh.load) await window.gh.load('gh-store.js');
    const res = await reg.save(path, value, message, { sha: was || undefined, strict: true });
    const sha = res && res.content && res.content.sha;
    if (sha) (await last())?.wrote(reg.repo, path, { was, sha, text: JSON.stringify(value, null, 2) }, reg.ref);
  }

  // `change(items, header)` returns the new items, or { items, header } when
  // the list's own description changes too.
  // A conflict means another write landed after the read. The change is a
  // function of what it reads, so it is applied again to a fresh read, which
  // keeps both writes; after CONFLICT_TRIES the conflict goes to the caller.
  const CONFLICT_TRIES = 3;
  const conflict = (e) => e && (e.status === 409 || e.status === 422);
  function mutate(reg, path, change, message) {
    return serial(reg, path, async () => {
      for (let attempt = 1; ; attempt++) {
        const cur = await read(reg, path);
        const res = apply(cur, change);
        try { await store(reg, path, cur.sha, res.value, message); return res; }
        catch (e) { if (!conflict(e) || attempt >= CONFLICT_TRIES) throw e; }
      }
    });
  }
  const append = (reg, path, item, message) => mutate(reg, path, items => [...items, item], message);

  // The created lists, title order. A file that fails to read or parse is left
  // out rather than failing the folder: one hand-edited file with a stray comma
  // should not take every other list off the screen. The array then carries
  // `unread`, [{ path, error }], for a view to say so: left out in silence, a
  // list that could not be read looks like one somebody deleted.
  async function discover(reg) {
    let entries;
    try { entries = await reg.req('contents/' + DIR, FRESH()); }
    catch (e) { if (e && e.status === 404) return []; throw e; }
    const paths = (Array.isArray(entries) ? entries : [])
      .filter(e => e && e.type === 'file' && /\.json$/.test(e.name || ''))
      .map(e => DIR + '/' + e.name)
      .filter(p => !isBuiltIn(p) && !Object.hasOwn(ELSEWHERE, p));
    const unread = [];
    const found = await Promise.all(paths.map(async (path) => {
      try {
        const { header, items, text } = await read(reg, path);
        return isList({ ...header, items }) ? { ...describe(path, header), header, items, text } : null;
      } catch (e) {
        unread.push({ path, error: e?.message || String(e) });
        window.__note?.(e, { where: 'kits/lists.js', why: path + ' is left out of the lists' });
        return null;
      }
    }));
    const lists = found.filter(Boolean).sort((a, b) => a.title.localeCompare(b.title));
    return unread.length ? Object.assign(lists, { unread }) : lists;
  }

  // Every list the Lists view draws, for a search over them, each with its
  // `repo`: the built-in ones, then the created ones of the registry and the
  // hub in title order. `gh(repo)` makes a client. One that does not read is
  // left out and named in `unread`, as discover does; a folder that does not
  // read is there without a `path`.
  async function all(gh, reg, hub) {
    const unread = [];
    const missed = (e, repo, path) => {
      unread.push({ repo, path, error: e?.message || String(e) });
      window.__note?.(e, { where: 'kits/lists.js', why: (path || 'The lists in ' + repo) + (path ? ' is' : ' are') + ' left out of the search' });
    };
    const [own, made] = await Promise.all([
      Promise.all(BUILT_IN.map(async (b) => {
        try { const { header, items } = await read(gh(reg), b.path); return { ...describe(b.path, header), items, repo: reg }; }
        catch (e) { missed(e, reg, b.path); return null; }
      })),
      Promise.all([...new Set([reg, hub])].map(async (repo) => {
        try {
          const got = await discover(gh(repo));
          unread.push(...(got.unread || []).map(u => ({ ...u, repo })));
          return got.map(({ text, header, ...l }) => ({ ...l, repo }));
        } catch (e) { missed(e, repo); return []; }
      })),
    ]);
    const lists = [...own.filter(Boolean), ...made.flat().sort((a, b) => a.title.localeCompare(b.title))];
    return unread.length ? Object.assign(lists, { unread }) : lists;
  }
  // What to say of all()'s `unread`: { text, tip }, or null for none.
  function leftOut(unread) {
    if (!unread?.length) return null;
    const short = (u) => u.path ? u.path.split('/').pop() : u.repo.split('/').pop();
    const files = unread.filter(u => u.path), n = files.length;
    return {
      text: [...unread.filter(u => !u.path).map(u => 'The lists in ' + short(u) + ' could not be read'),
             ...(n ? [n + (n === 1 ? ' list' : ' lists') + ' could not be read: ' + files.slice(0, 3).map(short).join(', ') + (n > 3 ? ' and ' + (n - 3) + ' more' : '')] : [])].join(' · '),
      tip: unread.map(u => short(u) + ': ' + u.error).join('\n'),
    };
  }

  // A list's file is named from its title, here and on every rename (move).
  async function create(reg, { title, icon: ic, capabilities = [] } = {}, message) {
    title = String(title || '').trim();
    if (!title) throw new Error('a list needs a title');
    const path = pathFor(title);
    if (!path) throw new Error('a title needs a letter or a digit');
    if (isBuiltIn(path)) throw new Error(path + ' is a built-in list');
    if (await fetchFile(reg, path)) throw new Error('a list is already stored at ' + path);
    const caps = (capabilities || []).filter(c => OPEN.includes(c));
    const header = { title, icon: icon(ic), ...(caps.length ? { capabilities: caps } : {}) };
    await store(reg, path, null, { ...header, items: [] }, message || ('Create the list "' + title + '" via Web Tools'));
    return { ...describe(path, header), header, items: [] };
  }

  // A rename to a title with a different slug moves the file, so its name keeps
  // matching its list. The new file is written before the old one is deleted:
  // a failure between the two leaves the list twice, which shows and costs one
  // delete, rather than not at all. A note about one of its items keeps the
  // old address, since notes are never edited.
  function move(reg, path, to, change, message) {
    return serial(reg, path, async () => {
      if (isBuiltIn(path) || isBuiltIn(to)) throw new Error('a built-in list does not move');
      if (await fetchFile(reg, to)) throw new Error('a list is already stored at ' + to);
      const cur = await read(reg, path);
      const res = apply(cur, change);
      await store(reg, to, null, res.value, message);
      await reg.del(path, message);
      (await last())?.wrote(reg.repo, path, { was: cur.sha }, reg.ref);
      return { path: to, ...res };
    });
  }

  // Only an empty list, read fresh. Deleting a list's items is a gesture per
  // item, each with its undo, so the last step can never take content with it.
  async function remove(reg, path, message) {
    if (isBuiltIn(path)) throw new Error(path + ' is a built-in list');
    const cur = await read(reg, path);
    if (cur.items.length) throw new Error('only an empty list can be deleted');
    if (typeof reg.del !== 'function' && window.gh && window.gh.load) await window.gh.load('gh-store.js');
    const gone = await reg.del(path, message);
    (await last())?.wrote(reg.repo, path, { was: cur.sha }, reg.ref);
    return gone;
  }

  window.Lists = { DIR, DEFAULT_ICON, CAPABILITIES, OPEN, BUILT_IN, isBuiltIn, icon, slug, pathFor,
                   newId, itemName, FLAIR, flair, askedIn, sessionEmoji, ELSEWHERE, HITS, hitOf, hitsOf, hitKinds, HIT_CAP, hitRow, hitRows, NAMES_PATH, NAMES_REF, textKey, givenName, isList, describe, read, mutate, append, discover, all, leftOut, create, move, remove };
})();
