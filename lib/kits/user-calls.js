// kits/user-calls.js — what waits on the owner (window.UserCalls).
//
// Two queues, read together because the owner meets them together:
//
//   USER CALLS: one decision a session needs from the owner, one file each in
//   web-tools-private user-calls/ (user-call/1, written by user-call.py). A
//   call is open while its status is open and no answer line has come back in
//   its <id>.answers.jsonl. Calls are filed straight to main
//   (docs/direct-to-main.csv), so main is the ref read. Closing a call moves
//   its files to user-calls/closed/ (user-call.py close), so the live folder
//   holds the calls still in play and the list reads that folder alone; a
//   closed call is read one at a time, by `get` or `readAt`, when asked for.
//
//   PROPOSED EDITS: the Text collection's proposals in mehrlander/home
//   (projects/text/proposals.jsonl), each a passage pair put forward for one
//   file. The collection keeps a proposal after it is applied ("the file
//   either carries the new text or it does not"), so what counts is what
//   Dictate's &proposed would stage on the file as it stands: its own matcher,
//   mdVariants.plan, run over each named file at main, counting the blocks
//   whose picked variant is proposed for that file. Raw rows overcount badly
//   (582 rows, 2026-10-04), and so does any looser match: a passage spanning
//   two blocks, or one found only inside a longer block, is never staged, so a
//   marker promising it would open on nothing. Those are kept apart, each with
//   the reason Dictate cannot stage it, so a view can say they exist rather
//   than leave a file silently short. The plan needs the collection's
//   passages (4.5MB), so this is read when a view asks, never at boot.
//
//   UserCalls.list({ token, fresh, kept })    -> every live user call (the top of
//                                                user-calls/, never closed/), newest
//                                                first, each with `answers` and `open`.
//                                                A call whose file or answers did not
//                                                read is left out, and the array then
//                                                carries `unread`, [{ id, error }].
//                                                `kept(calls, at)`, where given, is
//                                                called first with the calls as this
//                                                device last read them, at `at`
//                                                (kits/kept-files.js). Two lists with
//                                                one `rev` are the same calls, and a
//                                                call that has not moved is the same
//                                                object in both
//   UserCalls.get(id, { token, fresh })       -> one call by id with its answers,
//                                                from the live folder, else closed/;
//                                                null when neither holds it
//   UserCalls.readAt(gh, path, how)           -> { text, path } of a call file read
//                                                through `gh`, falling back from
//                                                user-calls/<f> to user-calls/closed/<f>
//                                                on a 404
//   UserCalls.readCall(gh, path, how)         -> that file as a call with its answers, as list
//                                                shapes it
//   UserCalls.answersAt(gh, path, how)        -> the answer lines beside a call file; [] when
//                                                none is filed. Both throw when a read fails
//   UserCalls.closedPath(path)                -> user-calls/closed/<f> for user-calls/<f>
//   UserCalls.pendingEdits({ token, fresh })  -> Map 'owner/repo:path' ->
//                                                { file, staged, items, bases, unstaged, moot }
//                                                items: [{ from, to, author, purpose, kind, basis, gloss,
//                                                          fromId, toId, notes }]
//                                                gloss: the purpose's definition in purposes.csv
//                                                fromId, toId: the passage ids a review row names
//                                                notes: the comments reviews.jsonl holds on the pair
//                                                A proposal a reader voted down is not pending:
//                                                rejecting is what that vote records.
//                                                kind: mdVariants.kind(purpose), 'edit' | 'tighten'
//                                                unstaged: the file's other open proposals, which
//                                                Dictate cannot stage (mdVariants.unstaged) and a
//                                                person still could by hand: the items' fields,
//                                                less the ids and notes, plus `reason`
//                                                moot: the same for those whose text or file is
//                                                gone (reason 'gone' or 'file'), which no one
//                                                can act on; an applied one is left out
//   UserCalls.where(call)                     -> owner/repo[@ref]:path of a call
//   UserCalls.inquiryRecord(call)             -> { id, questions } the call's
//                                                `inquiry_record` names, or null
//   UserCalls.byInquiry(calls)                -> [{ id, calls }] by that record,
//                                                then id '' for the calls naming none
//   UserCalls.context(call, { inquiries, programs }) -> the inquiry and its
//                                                canonical program, or a direct
//                                                program call; issue names missing,
//                                                invalid or unreadable context
//   UserCalls.href(call)                      -> where a call is answered
//   UserCalls.sessionHref(call)               -> the session page that filed it
//   UserCalls.dictateHref({ file, proposed })
//                                             -> Dictate on a file, its
//                                                proposals staged;
//                                                `proposed` true stages all of
//                                                them, 'edit' or 'tighten' one kind
//
// Links are built at the version of web-tools the page runs at (the
// selection, GH.refFor), so a view opened from a branch hands the reader the
// branch's Dictate rather than main's. Both reads are cached for the page;
// `fresh` reads again. The calls' own files are also kept across loads in
// IndexedDB by blob sha (see list), so a fresh read costs the tree and the
// files that changed.
//
//   UserCalls.fromTree(entries, { text, store }) -> list's assembly from a tree
//   UserCalls.memStore()                          -> an in-memory sha store
//   UserCalls.atLeast(n, unread)                  -> a count for a badge when
//                                                some of it did not read: '3+',
//                                                or '?' where none did
(() => {
  const STORE = 'mehrlander/web-tools-private';
  const DIR = 'user-calls';
  const CLOSED = DIR + '/closed';
  const HUB = 'mehrlander/web-tools';
  const PAGES = 'https://mehrlander.github.io/web-tools/pages/';
  const cache = new Map();

  const client = (repo, token) => new window.GH({ token: token ?? window.TOKEN, repo, ref: 'main' });
  // A failed read is forgotten inside the read, not by a .catch on its
  // promise: a second reaction on a promise ends V8's async stack there, so a
  // job (gh-boot.js, the job ledger) awaiting the list lost every call it made.
  const memo = (key, fresh, make) => {
    if (!fresh && cache.has(key)) return cache.get(key);
    const p = (async () => {
      try { return await make(); } catch (e) { cache.delete(key); throw e; }
    })();
    cache.set(key, p);
    return p;
  };
  const jsonl = (text) => String(text || '').split('\n').filter((l) => l.trim())
    .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  // An answers file's lines. One with text and no line that parses did not
  // read: taken as no answer, it would show an answered call as open.
  const answersIn = (text) => {
    const got = jsonl(text);
    if (!got.length && String(text || '').trim()) throw new Error('the answers file is not JSON');
    return got;
  };
  const atLeast = (n, unread) => !unread ? n : n ? n + '+' : '?';
  // 'owner/repo@ref:path' and 'owner/repo:path' name the same document here:
  // a proposal names no ref, and a call's ref only says where to read it.
  // The reasons no one can act on: the text a proposal changes, or its file, is gone.
  const MOOT = new Set(['gone', 'file']);
  const fileKey = (f) => { const s = String(f || ''), i = s.indexOf(':'); return i < 0 ? s : s.slice(0, i).replace(/@.*$/, '') + s.slice(i); };

  // ONE TREE READ AND THE NEW BLOBS ONLY. The store holds hundreds of call
  // files and grows with every call filed, and reading each one through the
  // contents API on every app boot cost one request per file: about 660 a
  // load on 2026-11-30, the authenticated hour's 5,000 gone in seven loads.
  // The directory's git tree names every file's blob sha in one request, and
  // a blob under a sha never changes, so each file's text is kept in this
  // browser's IndexedDB under its sha and fetched (by sha, one request) only
  // when the sha is new. Nothing a writer does changes: no index file, no
  // second write, so concurrent sessions keep filing straight to main.
  //
  // The tree is always read fresh; `fresh` only forgets the page's memo, so a
  // refresh re-reads the tree and still downloads no unchanged blob. Storage
  // that cannot open (a private window, blocked site data) degrades to a
  // fetch per file, never to a failed list.
  const DB = 'web-tools-user-calls', BLOBS = 'blobs';
  // One sha -> text store per database name, so another store of immutable
  // blobs (the inquiry records, kits/inquiry-records.js readAll) keeps its own
  // database and its own keep() set.
  const idbStoreFor = (name) => {
    let dbp = null;
    const openDb = () => dbp || (dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(BLOBS);
      // A database being deleted waits for every open connection to close.
      r.onsuccess = () => { const db = r.result; db.onversionchange = () => { db.close(); dbp = null; }; resolve(db); };
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error(name + ' is blocked'));
    }));
    const tx = async (mode, fn) => {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const t = db.transaction(BLOBS, mode), out = fn(t.objectStore(BLOBS));
        t.oncomplete = () => resolve(out);
        t.onerror = t.onabort = () => reject(t.error);
      });
    };
    // The sha -> text store: getMany(shas) -> Map, putMany([[sha, text]]),
    // keep(shas) drops every other entry, so the store holds one tree's worth.
    // turn(key, fn) gives `fn` the text under one key and writes the
    // [[key, text]] it returns, a null text dropping its key, all in one
    // transaction, which no other tab's can come between.
    return {
      async getMany(shas) {
        const m = new Map();
        await tx('readonly', (s) => { for (const k of shas) { const r = s.get(k); r.onsuccess = () => { if (typeof r.result === 'string') m.set(k, r.result); }; } });
        return m;
      },
      putMany: (entries) => tx('readwrite', (s) => { for (const [k, v] of entries) s.put(v, k); }),
      keep: (shas) => tx('readwrite', (s) => {
        const r = s.getAllKeys();
        r.onsuccess = () => { for (const k of r.result) if (!shas.has(k)) s.delete(k); };
      }),
      turn: (key, fn) => tx('readwrite', (s) => {
        const r = s.get(key);
        r.onsuccess = () => { for (const [k, v] of fn(r.result)) if (v == null) s.delete(k); else s.put(v, k); };
      }),
    };
  };
  const memStore = (m = new Map()) => ({
    map: m,
    async getMany(shas) { return new Map(shas.filter((k) => m.has(k)).map((k) => [k, m.get(k)])); },
    async putMany(entries) { for (const [k, v] of entries) m.set(k, v); },
    async keep(shas) { for (const k of [...m.keys()]) if (!shas.has(k)) m.delete(k); },
    async turn(key, fn) { for (const [k, v] of fn(m.get(key))) if (v == null) m.delete(k); else m.set(k, v); },
  });
  const stores = new Map();
  const shaStore = (name = DB) => stores.get(name) || stores.set(name, (() => {
    try { return typeof indexedDB !== 'undefined' && indexedDB ? idbStoreFor(name) : memStore(); } catch { return memStore(); }
  })()).get(name);
  const defaultStore = () => shaStore(DB);

  // The calls a tree listing describes. `entries` are the tree's entries
  // ({ path, type, sha }), `text(sha)` fetches one blob's text, and `store` is
  // the sha cache. Pure but for those two, so a test drives it with plain
  // objects. A cache that throws is treated as empty and its writes as lost.
  // Without `text` the store's texts are all there are, and it is left as it
  // is. `made` holds the calls already built, by their files' shas.
  async function fromTree(entries, { text, store = defaultStore(), made = null }) {
    const blobs = new Map((entries || []).filter((e) => e.type === 'blob').map((e) => [e.path, e.sha]));
    const names = [...blobs.keys()];
    const answersOf = new Map(names.filter((n) => n.endsWith('.answers.jsonl'))
      .map((n) => [n.slice(0, -'.answers.jsonl'.length), blobs.get(n)]));
    const callNames = names.filter((n) => n.endsWith('.json'));
    const wanted = [...new Set([...callNames.map((n) => blobs.get(n)), ...answersOf.values()])];
    let have = new Map();
    try { have = await store.getMany(wanted); } catch {}
    const fetched = [];
    const read = (sha) => {
      if (have.has(sha)) return have.get(sha);
      // Forgotten on failure inside the read, as memo does, so the caller's
      // await is the one reaction and the read's calls keep their job.
      const p = (async () => {
        if (!text) throw new Error('not kept on this device');
        try { const t = await text(sha); fetched.push([sha, t]); return t; } catch (e) { have.delete(sha); throw e; }
      })();
      have.set(sha, p);
      return p;
    };
    const unread = [];
    const calls = await Promise.all(callNames.map(async (n) => {
      const id = n.slice(0, -'.json'.length), key = [n, blobs.get(n), answersOf.get(id)].join();
      if (made?.has(key)) return made.get(key);
      try {
        const c = JSON.parse(await read(blobs.get(n)));
        const answers = answersOf.has(id) ? answersIn(await read(answersOf.get(id))) : [];
        const call = { ...c, id: c.id || id, _repo: STORE, _ref: 'main', _path: DIR + '/' + n, answers,
                       open: c.status !== 'closed' && !answers.length };
        made?.set(key, call);
        return call;
      } catch (e) {   // one unreadable call is not the list failing
        unread.push({ id, error: e?.message || String(e) });
        if (text) window.__note?.(e, { where: 'kits/user-calls.js', why: 'The user call ' + id + ' is left out' });
        return null;
      }
    }));
    if (text) {
      try { if (fetched.length) await store.putMany(fetched); } catch {}
      try { await store.keep(new Set(wanted)); } catch {}
    }
    const list = calls.filter(Boolean).sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
    return unread.length ? Object.assign(list, { unread }) : list;
  }

  // The live folder only: the tree of user-calls/ is read without recursion,
  // so closed/ is one `tree` entry, which fromTree skips, and none of its
  // files is fetched. Closed calls are hundreds of files and only grow; a
  // cold browser fetched each one by sha on every boot before they moved.
  const made = new Map();
  const files = async () => {
    if (!window.KeptFiles) await window.gh.load('kits/kept-files.js');
    return window.KeptFiles;
  };
  const listed = async (entries, o) => {
    const list = await fromTree(entries, { ...o, made });
    return Object.defineProperty(list, 'rev', { value: [...entries.map((e) => e.path + e.sha), ...(list.unread || []).map((u) => u.id)].join() });
  };
  async function list({ token, fresh = false, kept } = {}) {
    const K = await files(), g = client(STORE, token);
    const now = memo('calls', fresh, () => K.whole(g, [DIR], async () => {
      const tree = await K.tree(g, DIR), calls = await listed(tree.entries || [], { text: (sha) => K.text(g, sha) });
      K.keepTree(g, DIR, tree);
      return calls;
    }));
    return kept ? K.first(now, async () => { const was = await K.lastTree(g, DIR); return was && [await listed(was.entries || []), was.at]; }, kept) : now;
  }

  // A call file's place once closed: user-calls/<f> -> user-calls/closed/<f>,
  // under any leading folders; any other path comes back unchanged.
  const closedPath = (p) => String(p || '').replace(/(^|\/)user-calls\/(?!closed\/)([^/]+)$/, '$1user-calls/closed/$2');
  // One call file through `gh`, at its live path, else, on a 404, at its
  // closed path: { text, path }, the path being where it was found. Any other
  // failure, or a 404 at both, is thrown as the live read's.
  async function readAt(gh, path, how) {
    try { return { text: (await gh.get(path, how)).text, path }; }
    catch (e) {
      const alt = closedPath(path);
      if (e?.status !== 404 || alt === path) throw e;
      try { return { text: (await gh.get(alt, how)).text, path: alt }; } catch { throw e; }
    }
  }
  // The answer lines beside the call file at `path`: [] where none is filed
  // yet (404). Any other failure is thrown, since a call whose answers did not
  // read is not known to be open.
  async function answersAt(gh, path, how) {
    try { return answersIn((await gh.get(String(path).replace(/\.json$/, '.answers.jsonl'), how)).text); }
    catch (e) { if (e?.status === 404) return []; throw e; }
  }
  // One call file through `gh` with its answers, as list shapes it.
  async function readCall(gh, path, how) {
    const found = await readAt(gh, path, how);
    const c = JSON.parse(found.text), answers = await answersAt(gh, found.path, how);
    return { ...c, id: c.id || found.path.split('/').pop().slice(0, -'.json'.length), _repo: gh.repo || STORE, _ref: gh.ref || 'main',
             _path: found.path, answers, open: c.status !== 'closed' && !answers.length };
  }
  // One call by id, as list shapes it: the live folder first, else closed/,
  // fetched on demand only. Null when neither holds it.
  function get(id, { token, fresh = false } = {}) {
    return memo('call:' + id, fresh, async () => {
      try { return await readCall(client(STORE, token), DIR + '/' + id + '.json', fresh ? window.GH.FRESH : undefined); }
      catch (e) { if (e?.status === 404) return null; throw e; }
    });
  }

  function pendingEdits({ token, fresh = false } = {}) {
    return memo('pending', fresh, async () => {
      const by = new Map();
      const at = (file) => {
        const k = fileKey(file);
        if (!by.has(k)) by.set(k, { file: k, staged: 0, items: [], bases: [], unstaged: [], moot: [] });
        return by.get(k);
      };
      if (!window.mdVariants) await window.gh?.load?.('kits/md-variants.js');
      if (!window.mdDiff) await window.gh?.load?.('kits/md-diff.js');
      const V = window.mdVariants;
      const index = V && window.mdDiff ? await V.index({ token, fresh }).catch(() => null) : null;
      const named = new Set((index?.proposals || []).map((p) => p.repo + ':' + p.path));
      await Promise.all([...named].map(async (k) => {
        const i = k.indexOf(':'), repo = k.slice(0, i), path = k.slice(i + 1);
        // A file main no longer holds is a reason, not a failure; any other
        // failed read is said nothing about, since it may be this reader's.
        let text;
        try { text = (await client(repo, token).get(path)).text; }
        catch (e) { if (e?.status !== 404) return; text = null; }
        const file = { repo, path };
        const mine = (v) => (v?.proposals || []).filter((p) => p.repo === repo && p.path === path);
        // A rejection is a down vote in reviews.jsonl (Text Lab's and the
        // Docs reader's), and it sticks: a proposal some reader voted down and
        // none voted up is no longer waiting on anyone.
        const T = window.TextCollection;
        const reviews = (from, to) => (T?.reviewsFor && from ? T.reviewsFor(index, from, to) : { up: [], down: [], notes: [] });
        const live = (from, to) => { const r = reviews(from, to); return !(r.down.length && !r.up.length); };
        // Each staged block as the detail draws it: the file's block as it
        // stands, the proposed text, and who proposed it on what basis.
        const planned = text == null ? null : V.plan(text, index, { file });
        const items = (planned?.blocks || [])
          .map((b) => ({ b, v: b.variants[b.pick] })).filter(({ v }) => mine(v).length && live(v.from?.passage_id, v.to?.passage_id))
          .map(({ b, v }) => ({ from: b.block.text, to: v.to?.text || '', author: v.author || '', purpose: v.purpose || '',
                                kind: V.kind(v.purpose), basis: mine(v)[0].basis || '', why: mine(v)[0].why || '',
                                gloss: index?.purposes?.[v.purpose]?.gloss || '',
                                fromId: v.from?.passage_id || '', toId: v.to?.passage_id || '',
                                notes: reviews(v.from?.passage_id, v.to?.passage_id).notes }));
        // What Dictate cannot stage, so a file is never silently short: an
        // applied pair and a rejected one have been answered, and are left out.
        // One whose text or file is gone is moot, apart from the rest.
        const missed = (V.unstaged?.(text, index, { file, planned }) || [])
          .filter((u) => u.reason !== 'applied' && live(u.from, u.to))
          .map((u) => ({ from: index.passages[u.from] || '', to: index.passages[u.to] || '', author: u.variant?.author || '',
                         purpose: u.variant?.purpose || '', kind: u.kind, basis: u.proposal.basis || '', why: u.proposal.why || '',
                         reason: u.reason }));
        if (items.length) Object.assign(at(k), { staged: items.length, items, bases: [...new Set(items.map((x) => x.basis).filter(Boolean))] });
        if (missed.length) Object.assign(at(k), { unstaged: missed.filter((u) => !MOOT.has(u.reason)),
                                                  moot: missed.filter((u) => MOOT.has(u.reason)) });
      }));
      return by;
    });
  }

  const where = (c) => c._repo + (c._ref && c._ref !== 'main' ? '@' + c._ref : '') + ':' + c._path;
  // A hub page at the version this page runs at: main's own address, or the
  // toss renderer at the selected ref, which carries the query and fragment
  // through to the page.
  function page(name, tail = '') {
    let ref = 'main';
    try { ref = window.GH?.refFor?.(HUB) || new URLSearchParams(location.search).get('use') || 'main'; } catch {}
    return ref === 'main' ? PAGES + name + tail : PAGES + 'toss-render.html#gh=' + HUB + '@' + ref + ':pages/' + name + tail;
  }
  const dictateHref = ({ file, proposed } = {}) =>
    page('dictate.html', '?file=' + fileKey(file)
      + (proposed ? '&proposed' + (typeof proposed === 'string' ? '=' + proposed : '') : ''));
  // A pick call is answered on its board: an idea board (board.ideas) in the
  // app, in a takeover over the content program, and any other on the image
  // board. Every other kind is answered on its call page.
  const boardHref = (c) => (c.board?.ideas
    ? PAGES.replace(/pages\/$/, 'app/') + '?view=program&program=content&pick=' + where(c)
    : page('image-board.html', '#user-call=' + where(c)));
  const href = (c) => (c.kind === 'pick' ? boardHref(c) : page('user-call.html', '#src=' + where(c)));
  const sessionHref = (c) => (c.session ? page('session.html', '#id=' + c.session) : '');

  // THE INQUIRY A CALL SERVES. A call may name the inquiry record it serves
  // in `inquiry_record` (docs/envelopes/user-call.md), as "<inquiry-id>" or
  // "<inquiry-id>#1,4", the numbers being questions under the record's
  // `## Questions`. A call without the key, or with a value that is not a
  // string naming an id, names none (null). Numbers come back sorted and
  // once each; a part of the fragment that is not a number is dropped.
  function inquiryRecord(c) {
    const v = c?.inquiry_record;
    if (typeof v !== 'string') return null;
    const i = v.indexOf('#'), id = (i < 0 ? v : v.slice(0, i)).trim();
    if (!id) return null;
    const nums = i < 0 ? [] : v.slice(i + 1).split(',').map((x) => x.trim()).filter((x) => /^\d+$/.test(x)).map(Number);
    return { id, questions: [...new Set(nums)].sort((a, b) => a - b) };
  }
  // Calls grouped by the record each names, the groups in the order of
  // their first call in `calls` (so a newest-first list puts the inquiry with
  // the latest call first), each group's calls in their given order. The
  // calls naming no record form one last group with id '', left out when
  // there are none.
  function byInquiry(calls) {
    const by = new Map(), none = [];
    for (const c of calls || []) {
      const r = inquiryRecord(c);
      if (!r) { none.push(c); continue; }
      if (!by.has(r.id)) by.set(r.id, { id: r.id, calls: [] });
      by.get(r.id).calls.push(c);
    }
    return [...by.values(), ...(none.length ? [{ id: '', calls: none }] : [])];
  }

  // Context is owned by the inquiry when one is named. Direct program calls
  // use a canonical program name instead. Neither the filing session nor a
  // repository is evidence of that assignment. Keep incomplete legacy calls
  // readable while their context is repaired. Undefined inquiry entries are
  // still loading; null entries were read unsuccessfully.
  function context(c, { inquiries = {}, programs = null } = {}) {
    const raw = c?.inquiry_record;
    const ref = inquiryRecord(c);
    const out = { scope: 'unassigned', program: null, inquiry: null, issue: '' };
    let name = '';
    if (raw != null && raw !== '') {
      if (!ref || !/^[a-z0-9-]+-[a-z0-9]{6}$/.test(ref.id) ||
          !/^[^#]+(?:#\s*\d+(?:\s*,\s*\d+)*\s*)?$/.test(String(raw))) {
        return { ...out, scope: 'invalid', issue: 'Invalid inquiry reference' };
      }
      const r = inquiries[ref.id];
      out.scope = 'inquiry';
      out.inquiry = { ...ref, title: r?.title || ref.id };
      if (r === undefined) return { ...out, issue: 'Loading inquiry context' };
      if (!r) return { ...out, scope: 'invalid', issue: 'Inquiry unavailable' };
      name = r.front?.program ?? r.program ?? '';
      const qs = Array.isArray(r.questions) ? r.questions.map((q) => q.n) : null;
      if (qs && ref.questions.some((n) => !qs.includes(n))) out.issue = 'Inquiry question unavailable';
      if (c.program && c.program !== name) out.issue = 'Program disagrees with inquiry';
    } else {
      name = c?.program;
      if (!name) return { ...out, issue: 'Program not assigned' };
      out.scope = 'program';
    }
    if (!name || typeof name !== 'string') return { ...out, scope: 'invalid', issue: 'Program not assigned' };
    if (!Array.isArray(programs)) return { ...out, issue: out.issue || 'Program context unavailable' };
    out.program = programs.find((p) => p?.name === name) || null;
    if (!out.program) return { ...out, scope: 'invalid', issue: 'Unknown program: ' + name };
    return out;
  }

  // Saving a recipient never contacts them. The reviewer can use the app
  // or the same canonical note subject from a session without a browser.
  function invitation(c, invitee) {
    const url = new URL(PAGES.replace(/pages\/$/, 'app/'));
    const preview = new URLSearchParams(window.location.search).get('use');
    if (preview) url.searchParams.set('use', preview);
    url.searchParams.set('view', 'calls');
    url.searchParams.set('tab', 'comment');
    url.searchParams.set('item', c.id);
    return [...new Set([invitee.to + ', please review ' + (c.name || c.question), c.question, c.brief,
      c.consultation.request, invitee.question, url.href,
      'Use the notes skill to leave a signed comment on ' + c._repo + ':' + c._path +
      '. Include your recommendation, reasons and any concerns. Please leave the call open and the proposal unchanged.'].filter(Boolean))].join('\n\n');
  }

  async function addInvite(c, to, question) {
    to = to.trim(); question = question.trim();
    if (!to || !question || !c.open || c._repo !== STORE || c._path !== DIR + '/' + c.id + '.json')
      throw new Error('Choose a live call and fill in both fields.');
    const gh = client(STORE, window.TOKEN);
    if (!gh.save) await window.gh.load('gh-store.js');
    const file = await gh.get(c._path, window.GH.FRESH);
    const record = JSON.parse(file.text);
    if (!file.sha || record.id !== c.id || record.status !== 'open')
      throw new Error('Refresh Calls to check the current record.');
    const discussion = record.consultation || { request: question, invitees: [] };
    if (discussion.invitees.some((i) => i.to === to && i.question === question))
      throw new Error('That invitation already exists. Refresh Calls to copy the invitation.');
    discussion.invitees.push({ to, question });
    record.consultation = discussion;
    record.updated = new Date().toISOString();
    await gh.save(c._path, JSON.stringify(record, null, 2) + '\n', 'Request comments on ' + c.id,
      { sha: file.sha, strict: true });
    cache.clear();
    return discussion;
  }

  window.UserCalls = { invitation, addInvite, STORE, DIR, CLOSED, list, get, readAt, readCall, answersAt, closedPath, inquiryRecord, byInquiry, context, fromTree, memStore, shaStore, atLeast, pendingEdits, where, href, boardHref, dictateHref, sessionHref, fileKey,
                       clear() { cache.clear(); made.clear(); } };
})();
